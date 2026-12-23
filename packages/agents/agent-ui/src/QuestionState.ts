import type {
    PendingQuestion,
    AgentSessionState
} from './AgentSessionState';
import { applyTabAttention } from './TabAttention';
import { consumePastedText } from './PastedText';
import { clearInputUndo } from './InputUndo';

/** Pending-question queue, selection and answer/dismiss lifecycle. */
export function setPendingQuestion(state: AgentSessionState, question: PendingQuestion | null): void {
    if (question && question.sessionId && question.sessionId !== state.sessionId) return;
    if (!question) {
        state.pendingQuestionQueue = [];
        state.pendingQuestion = null;
        state.pendingQuestionSelectedIndex = 0;
        state.syncDerivedInputFocus();
        return;
    }
    // A pending question is modal: a lower command dialog must not keep the
    // keyboard (or steal the custom-answer input) while the turn waits. The
    // select promise resolves undefined so its async opener can unwind.
    if (state.selectMenu) {
        void state.cancelSelectMenu();
    }
    state.closeTextOverlay();
    const existingIndex = state.pendingQuestionQueue.findIndex(item => item.questionId === question.questionId);
    if (existingIndex >= 0) {
        const existing = state.pendingQuestionQueue[existingIndex];
        if ((existing.updatedAt || 0) > (question.updatedAt || 0)) return;
        if (existing.status === 'answered' || existing.status === 'dismissed') return;
        state.pendingQuestionQueue[existingIndex] = { ...existing, ...question };
    } else {
        // Replace the queue: in-place push neither re-runs the bindings that
        // read the queue length nor refreshes `v-for` rows.
        state.pendingQuestionQueue = [...state.pendingQuestionQueue, question];
    }
    state.pendingQuestion = state.pendingQuestionQueue[0] ?? null;
    state.pendingQuestionSelectedIndex = 0;
    state.syncDerivedInputFocus();
}

export function finishPendingQuestion(state: AgentSessionState): PendingQuestion | null {
    const finished = state.pendingQuestionQueue[0] ?? null;
    state.pendingQuestionQueue = state.pendingQuestionQueue.slice(1);
    state.pendingQuestion = state.pendingQuestionQueue[0] ?? null;
    state.pendingQuestionSelectedIndex = 0;
    state.syncDerivedInputFocus();
    if (finished && !state.pendingQuestion) applyTabAttention(state, state.sessionId, { type: 'question_answered' }, true);
    return finished;
}

export function resolvePendingQuestionTotal(state: AgentSessionState): number {
    return state.pendingQuestionQueue.length;
}

export function markPendingQuestionExpired(state: AgentSessionState, questionId?: string): void {
    const target = questionId
        ? state.pendingQuestionQueue.find(item => item.questionId === questionId)
        : state.pendingQuestionQueue[0];
    if (!target) return;
    target.status = 'expired';
}

export function movePendingQuestionSelection(state: AgentSessionState, delta: number): void {
    const count = state.pendingQuestion?.options.length || 0;
    if (!count) return;
    state.pendingQuestionSelectedIndex = (state.pendingQuestionSelectedIndex + delta + count) % count;
}

export function movePendingQuestionSelectionToEdge(state: AgentSessionState, edge: 'start' | 'end'): void {
    const count = state.pendingQuestion?.options.length || 0;
    if (!count) return;
    state.pendingQuestionSelectedIndex = edge === 'start'
        ? state.overlayController.homeIndex(count)
        : state.overlayController.endIndex(count);
}

export function movePendingQuestionSelectionPage(state: AgentSessionState, direction: 1 | -1): void {
    const count = state.pendingQuestion?.options.length || 0;
    if (!count) return;
    state.pendingQuestionSelectedIndex = state.overlayController.pageIndex(
        state.pendingQuestionSelectedIndex,
        direction,
        count
    );
}

export async function choosePendingQuestion(state: AgentSessionState, index = state.pendingQuestionSelectedIndex): Promise<boolean> {
    const option = state.pendingQuestion?.options[index];
    if (!option) return false;
    state.pendingQuestionSelectedIndex = index;
    state.setInput(option, option.length);
    const question = state.pendingQuestion;
    if (!question) return false;
    // Standalone/legacy hosts retain the previous compose-only behavior.
    if (!state.questionAction) {
        return true;
    }
    if (question.expiresAt && Date.now() > question.expiresAt) {
        question.status = 'expired';
        question.error = undefined;
        finishPendingQuestion(state);
        return true;
    }
    question.status = 'submitting';
    question.error = undefined;
    try {
        await state.questionAction({
            questionId: question.questionId || buildLegacyQuestionId(question),
            sessionId: question.sessionId || state.sessionId,
            action: 'answer',
            answer: option
        });
        question.status = 'answered';
        question.answer = option;
        finishPendingQuestion(state);
        resumeAfterQuestionAnswer(state);
    } catch (error: any) {
        handleQuestionFailure(state, question, error);
    }
    return true;
}

export function buildLegacyQuestionId(question: PendingQuestion): string {
    return `legacy-question-${question.question}`;
}

export function resumeAfterQuestionAnswer(state: AgentSessionState): void {
    if (!state.submitAction || state.pendingQuestion) {
        return;
    }
    // Start the resumed turn without awaiting it: this runs on the terminal
    // input dispatch chain, and awaiting the turn made later approval keys queue.
    void Promise.resolve(state.submitAction()).catch(() => undefined);
}

export async function dismissPendingQuestion(state: AgentSessionState): Promise<boolean> {
    const question = state.pendingQuestion;
    if (!question) {
        return false;
    }
    const questionId = question.questionId || buildLegacyQuestionId(question);
    const sessionId = question.sessionId || state.sessionId;
    if (state.questionAction) {
        try {
            await state.questionAction({ questionId, sessionId, action: 'dismiss' });
        } catch {
            // Preserve the local dismissal when the server is unreachable.
        }
    }
    question.status = 'dismissed';
    finishPendingQuestion(state);
    return true;
}

export async function submitPendingQuestionInput(state: AgentSessionState): Promise<boolean> {
    const question = state.pendingQuestion;
    if (!question || !state.questionAction) {
        return false;
    }
    const raw = String(state.input || '').trim();
    if (!raw) {
        return false;
    }
    const answer = consumePastedText(state, raw);
    clearInputUndo(state);
    if (question.expiresAt && Date.now() > question.expiresAt) {
        question.status = 'expired';
        question.error = undefined;
        finishPendingQuestion(state);
        return true;
    }
    question.status = 'submitting';
    question.error = undefined;
    try {
        await state.questionAction({
            questionId: question.questionId || buildLegacyQuestionId(question),
            sessionId: question.sessionId || state.sessionId,
            action: 'answer',
            answer
        });
        question.status = 'answered';
        question.answer = answer;
        finishPendingQuestion(state);
        resumeAfterQuestionAnswer(state);
    } catch (error: any) {
        handleQuestionFailure(state, question, error);
    }
    return true;
}

function handleQuestionFailure(state: AgentSessionState, question: PendingQuestion, error: any): void {
    const message = error?.message
        || String(error || state.translateLabel('agent.notice.questionResponseFailed', undefined, 'Question response failed'));
    if (/expired/i.test(message)) {
        question.status = 'expired';
        question.error = undefined;
        finishPendingQuestion(state);
    } else {
        question.status = 'pending';
        question.error = message;
    }
}
