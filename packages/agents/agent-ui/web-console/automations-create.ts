import type { AgentWebAutomationInput } from './automations-data';

export type AgentWebAutomationKind = 'once' | 'interval' | 'cron';

/** Fields of the Automations create form (raw strings until validation). */
export interface AgentWebAutomationDraft {
    sessionId: string;
    prompt: string;
    kind: AgentWebAutomationKind;
    delayMinutes: string;
    intervalMinutes: string;
    cronExpr: string;
}

export type AgentWebAutomationDraftError =
    | 'automationCreateNoSession'
    | 'automationCreatePromptRequired'
    | 'automationCreateCronRequired'
    | 'automationCreateMinutesInvalid';

export type AgentWebAutomationDraftResult =
    | { ok: true; input: AgentWebAutomationInput }
    | { ok: false; errorKey: AgentWebAutomationDraftError };

/** Read the DOM field value behind an input/change event. */
export function readAgentWebFieldValue(event: Event): string {
    return String((event?.target as { value?: unknown } | null)?.value ?? '');
}

/**
 * Validate the create-form draft and map it onto the `schedule` tool input.
 *
 * Fast client checks only (the tool still owns cron/range/capacity policy);
 * returning a key lets the page localize the message.
 */
export function resolveAgentWebAutomationDraft(draft: AgentWebAutomationDraft): AgentWebAutomationDraftResult {
    const sessionId = String(draft.sessionId || '').trim();
    const prompt = String(draft.prompt || '').trim();
    if (!sessionId) {
        return { ok: false, errorKey: 'automationCreateNoSession' };
    }
    if (!prompt) {
        return { ok: false, errorKey: 'automationCreatePromptRequired' };
    }
    if (draft.kind === 'cron') {
        const cronExpr = String(draft.cronExpr || '').trim();
        if (!cronExpr) {
            return { ok: false, errorKey: 'automationCreateCronRequired' };
        }
        return { ok: true, input: { sessionId, prompt, cronExpr } };
    }
    const minutes = Number(draft.kind === 'once' ? draft.delayMinutes : draft.intervalMinutes);
    if (!Number.isFinite(minutes) || minutes <= 0) {
        return { ok: false, errorKey: 'automationCreateMinutesInvalid' };
    }
    return {
        ok: true,
        input: draft.kind === 'once'
            ? { sessionId, prompt, delayMinutes: minutes }
            : { sessionId, prompt, intervalMinutes: minutes }
    };
}
