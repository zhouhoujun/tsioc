import type { AgentMessage } from '@tsdi/agent';
import type {
    GoalSummary,
    PendingQuestion,
    PlanActionKind,
    PlanTodoItem
} from './StateTypes';
import { SessionReviewHost } from './SessionReviewHost';
import type { AgentSessionState } from './AgentSessionState';
import {
    buildPlanMessage as buildPlanMessageInState,
    cancelRemainingPlanSteps as cancelRemainingPlanStepsInState,
    clearPlanTodos as clearPlanTodosInState,
    formatElapsed as formatElapsedInState,
    hasActivePlanTodos as hasActivePlanTodosInState,
    jumpToNextBlockedPlanTodo as jumpToNextBlockedPlanTodoInState,
    jumpToNextFailedPlanTodo as jumpToNextFailedPlanTodoInState,
    mergePlanCreated as mergePlanCreatedInState,
    mergePlanStepStatus as mergePlanStepStatusInState,
    movePlanTodoSelection as movePlanTodoSelectionInState,
    planTodoGlyph as planTodoGlyphInState,
    resolveFilteredPlanTodos,
    resolveGoalCriteriaProgress,
    resolvePlanTodoFilterLabel,
    resolveSelectedPlanTodo,
    resolveSelectedPlanTodoDetailLabel,
    setGoalSummary as setGoalSummaryInState,
    setPlanTodoFilter as setPlanTodoFilterInState,
    setPlanTodos as setPlanTodosInState,
    togglePlanTodoExpanded as togglePlanTodoExpandedInState
} from './PlanState';
import {
    applyPlanActionOptimistically as applyPlanActionOptimisticallyInState,
    confirmPlanAction as confirmPlanActionInState,
    dismissPlanAction as dismissPlanActionInState,
    isPlanActionApplicable as isPlanActionApplicableInState,
    planActionPromptLabel as planActionPromptLabelInState,
    requestPlanAction as requestPlanActionInState,
    retrySelectedPlanTodo as retrySelectedPlanTodoInState,
    rollbackPlanAction as rollbackPlanActionInState
} from './PlanActionState';
import {
    buildLegacyQuestionId as buildLegacyQuestionIdInState,
    choosePendingQuestion as choosePendingQuestionInState,
    dismissPendingQuestion as dismissPendingQuestionInState,
    finishPendingQuestion as finishPendingQuestionInState,
    markPendingQuestionExpired as markPendingQuestionExpiredInState,
    movePendingQuestionSelection as movePendingQuestionSelectionInState,
    movePendingQuestionSelectionPage as movePendingQuestionSelectionPageInState,
    movePendingQuestionSelectionToEdge as movePendingQuestionSelectionToEdgeInState,
    resolvePendingQuestionTotal,
    resumeAfterQuestionAnswer as resumeAfterQuestionAnswerInState,
    setPendingQuestion as setPendingQuestionInState,
    submitPendingQuestionInput as submitPendingQuestionInputInState
} from './QuestionState';

/** Plan, goal and pending-question projection facade split from the session state. */
export abstract class SessionPlanningHost extends SessionReviewHost {
    protected abstract self(): AgentSessionState;

    setPlanTodos(todos: PlanTodoItem[], sourceSessionId?: string, scope?: 'project' | 'thread', sequence?: number, revision?: number, planId?: string): void {
        setPlanTodosInState(this.self(), todos, sourceSessionId, scope, sequence, revision, planId);
    }

    get planThreadKey(): string {
        return this.planId ? `${this.planId}#r${this.planRevision}` : '';
    }

    mergePlanCreated(
        steps: Array<Partial<PlanTodoItem> & { id: string; content: string }>,
        planId?: string,
        revision?: number,
        sequence?: number,
        sourceSessionId?: string,
        scope?: 'project' | 'thread'
    ): void {
        mergePlanCreatedInState(this.self(), steps, planId, revision, sequence, sourceSessionId, scope);
    }

    mergePlanStepStatus(
        planId: string,
        stepId: string,
        status: 'pending' | 'in_progress' | 'completed' | 'cancelled' | 'failed',
        opts: { sequence?: number; owner?: string; reason?: string; error?: string; elapsedMs?: number } = {}
    ): boolean {
        return mergePlanStepStatusInState(this.self(), planId, stepId, status, opts);
    }

    cancelRemainingPlanSteps(planId?: string, sequence?: number): void {
        cancelRemainingPlanStepsInState(this.self(), planId, sequence);
    }

    setGoalSummary(goal: GoalSummary | null | undefined): void {
        setGoalSummaryInState(this.self(), goal);
    }

    get goalCriteriaProgress(): { met: number; total: number } | null {
        return resolveGoalCriteriaProgress(this.self());
    }

    buildPlanMessage(): AgentMessage | null {
        return buildPlanMessageInState(this.self());
    }

    formatElapsed(ms: number): string {
        return formatElapsedInState(ms);
    }

    togglePlanTodoExpanded(): boolean {
        return togglePlanTodoExpandedInState(this.self());
    }

    planTodoGlyph(status: PlanTodoItem['status']): string {
        return planTodoGlyphInState(status);
    }

    hasActivePlanTodos(): boolean {
        return hasActivePlanTodosInState(this.self());
    }

    clearPlanTodos(): void {
        clearPlanTodosInState(this.self());
    }

    get filteredPlanTodos(): PlanTodoItem[] {
        return resolveFilteredPlanTodos(this.self());
    }

    get selectedPlanTodo(): PlanTodoItem | null {
        return resolveSelectedPlanTodo(this.self());
    }

    get planTodoFilterLabel(): string {
        return resolvePlanTodoFilterLabel(this.self());
    }

    setPlanTodoFilter(filter: 'all' | 'active' | 'blocked' | 'failed'): void {
        setPlanTodoFilterInState(this.self(), filter);
    }

    movePlanTodoSelection(direction: -1 | 1): boolean {
        return movePlanTodoSelectionInState(this.self(), direction);
    }

    jumpToNextBlockedPlanTodo(): boolean {
        return jumpToNextBlockedPlanTodoInState(this.self());
    }

    jumpToNextFailedPlanTodo(): boolean {
        return jumpToNextFailedPlanTodoInState(this.self());
    }

    get selectedPlanTodoDetailLabel(): string {
        return resolveSelectedPlanTodoDetailLabel(this.self());
    }

    setPendingQuestion(question: PendingQuestion | null): void {
        setPendingQuestionInState(this.self(), question);
    }

    finishPendingQuestion(): PendingQuestion | null {
        return finishPendingQuestionInState(this.self());
    }

    /** Queue count exposed for `current/total` UI projection. */
    get pendingQuestionTotal(): number {
        return resolvePendingQuestionTotal(this.self());
    }

    markPendingQuestionExpired(questionId?: string): void {
        markPendingQuestionExpiredInState(this.self(), questionId);
    }

    movePendingQuestionSelection(delta: number): void {
        movePendingQuestionSelectionInState(this.self(), delta);
    }

    movePendingQuestionSelectionToEdge(edge: 'start' | 'end'): void {
        movePendingQuestionSelectionToEdgeInState(this.self(), edge);
    }

    movePendingQuestionSelectionPage(direction: 1 | -1): void {
        movePendingQuestionSelectionPageInState(this.self(), direction);
    }

    async choosePendingQuestion(index = this.pendingQuestionSelectedIndex): Promise<boolean> {
        return choosePendingQuestionInState(this.self(), index);
    }

    buildLegacyQuestionId(question: PendingQuestion): string {
        return buildLegacyQuestionIdInState(question);
    }

    resumeAfterQuestionAnswer(): void {
        resumeAfterQuestionAnswerInState(this.self());
    }

    async dismissPendingQuestion(): Promise<boolean> {
        return dismissPendingQuestionInState(this.self());
    }

    async submitPendingQuestionInput(): Promise<boolean> {
        return submitPendingQuestionInputInState(this.self());
    }

    async retrySelectedPlanTodo(): Promise<boolean> {
        return retrySelectedPlanTodoInState(this.self());
    }

    isPlanActionApplicable(action: PlanActionKind, item: PlanTodoItem): boolean {
        return isPlanActionApplicableInState(action, item);
    }

    requestPlanAction(action: PlanActionKind, stepId: string, payload?: Record<string, unknown>): boolean {
        return requestPlanActionInState(this.self(), action, stepId, payload);
    }

    planActionPromptLabel(action: PlanActionKind, item: PlanTodoItem): string {
        return planActionPromptLabelInState(action, item);
    }

    dismissPlanAction(): void {
        dismissPlanActionInState(this.self());
    }

    confirmPlanAction(): boolean {
        return confirmPlanActionInState(this.self());
    }

    applyPlanActionOptimistically(
        action: PlanActionKind,
        item: PlanTodoItem,
        payload?: Record<string, unknown>
    ): PlanTodoItem {
        return applyPlanActionOptimisticallyInState(this.self(), action, item, payload);
    }

    rollbackPlanAction(stepId: string, previous: PlanTodoItem | null): void {
        rollbackPlanActionInState(this.self(), stepId, previous);
    }
}
