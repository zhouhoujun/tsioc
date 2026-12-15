import type { AgentWebAutomation, AgentWebAutomationInput } from './automations-data';

export type AgentWebAutomationKind = 'once' | 'interval' | 'cron';

/** Fields of the Automations form (raw strings until validation). */
export interface AgentWebAutomationDraft {
    sessionId: string;
    name: string;
    prompt: string;
    kind: AgentWebAutomationKind;
    delayMinutes: string;
    intervalMinutes: string;
    cronExpr: string;
}

export type AgentWebAutomationDraftField = 'sessionId' | 'name' | 'prompt' | 'delayMinutes' | 'intervalMinutes' | 'cronExpr';

/** Row title: explicit name, else the first prompt line (never an id); capped for rows. */
export function automationDisplayTitle(job?: { name?: string; prompt?: string }): string {
    const first = String(job?.name || '').trim()
        || String(job?.prompt || '').split(/\r?\n/).map(line => line.trim()).find(line => !!line)
        || '';
    return first.length > 90 ? `${first.slice(0, 89)}…` : first;
}

/** Initial draft: repeating every 30 minutes in the most recent session. */
export function emptyAgentWebAutomationDraft(): AgentWebAutomationDraft {
    return { sessionId: '', name: '', prompt: '', kind: 'interval', delayMinutes: '5', intervalMinutes: '30', cronExpr: '' };
}

/** Prefill the form from an existing job (its session is fixed while editing). */
export function agentWebAutomationDraftFromTask(job: AgentWebAutomation): AgentWebAutomationDraft {
    const intervalMs = Number(job.intervalMs);
    const runAt = Number(job.runAt);
    const kind: AgentWebAutomationKind = job.cronExpr
        ? 'cron'
        : Number.isFinite(intervalMs) && intervalMs > 0 ? 'interval' : 'once';
    const minutes = (ms: number) => String(Math.max(1, Math.round(ms / 60_000)));
    return {
        sessionId: job.sessionId,
        name: job.name || '',
        prompt: job.prompt,
        kind,
        delayMinutes: Number.isFinite(runAt) && runAt > 0 ? minutes(runAt - Date.now()) : '5',
        intervalMinutes: Number.isFinite(intervalMs) && intervalMs > 0 ? minutes(intervalMs) : '30',
        cronExpr: job.cronExpr || ''
    };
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
    const name = String(draft.name || '').trim();
    if (draft.kind === 'cron') {
        const cronExpr = String(draft.cronExpr || '').trim();
        if (!cronExpr) {
            return { ok: false, errorKey: 'automationCreateCronRequired' };
        }
        return { ok: true, input: { sessionId, name, prompt, cronExpr } };
    }
    const minutes = Number(draft.kind === 'once' ? draft.delayMinutes : draft.intervalMinutes);
    if (!Number.isFinite(minutes) || minutes <= 0) {
        return { ok: false, errorKey: 'automationCreateMinutesInvalid' };
    }
    return {
        ok: true,
        input: draft.kind === 'once'
            ? { sessionId, name, prompt, delayMinutes: minutes }
            : { sessionId, name, prompt, intervalMinutes: minutes }
    };
}
