/**
 * System-prompt and raw-message projections for the Context workbench view.
 *
 * The runtime persists system-role messages (hook notices, mode switches,
 * compaction summaries) in the transcript while the assembled provider prompt
 * is per-turn; the preview therefore shows the latest recorded system-role
 * message and the raw list shows the exact loaded messages as pretty JSON.
 */
export interface AgentWebContextSystemPrompt {
    id: string;
    text: string;
    createdAt: number | null;
}

export interface AgentWebContextRawMessageRow {
    key: string;
    kind: string;
    id: string;
    createdAt: number | null;
    message: any;
}

export interface AgentWebContextRawViewRow {
    key: string;
    kind: string;
    id: string;
    timeLabel: string;
    message: any;
}

function messageText(message: any): string {
    const content = String(message?.content || '');
    if (content) {
        return content;
    }
    const parts = Array.isArray(message?.parts) ? message.parts : [];
    return parts
        .filter((part: any) => part?.type === 'text')
        .map((part: any) => String(part?.text || ''))
        .join('\n');
}

function createdAtValue(value: any): number | null {
    const createdAt = Number(value);
    return Number.isFinite(createdAt) && createdAt > 0 ? createdAt : null;
}

export function buildAgentWebContextSystemPrompt(state: any): AgentWebContextSystemPrompt | null {
    const messages: any[] = Array.isArray(state?.messages) ? state.messages : [];
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        const message = messages[index];
        if (!message || String(message.role || '').toLowerCase() !== 'system') {
            continue;
        }
        const text = messageText(message).trim();
        if (!text) {
            continue;
        }
        return {
            id: String(message.id || ''),
            text,
            createdAt: createdAtValue(message.createdAt)
        };
    }
    return null;
}

export function buildAgentWebContextRawMessages(state: any): AgentWebContextRawMessageRow[] {
    const messages: any[] = Array.isArray(state?.messages) ? state.messages : [];
    const seen = new Map<string, number>();
    return messages.map((message, index) => {
        const kind = String(message?.role || 'message').toLowerCase();
        const id = String(message?.id || '');
        const baseKey = id ? `${kind}:${id}` : `${kind}:#${index}`;
        const count = (seen.get(baseKey) || 0) + 1;
        seen.set(baseKey, count);
        return {
            key: count > 1 ? `${baseKey}:${count}` : baseKey,
            kind,
            id,
            createdAt: createdAtValue(message?.createdAt),
            message
        };
    });
}

export function formatAgentWebRawMessageJson(message: any): string {
    try {
        return JSON.stringify(message, null, 2) ?? '';
    } catch {
        return String(message ?? '');
    }
}

export function findAgentWebContextRawRow(
    state: any,
    messageId: string | undefined
): AgentWebContextRawMessageRow | null {
    if (!messageId) {
        return null;
    }
    for (const row of buildAgentWebContextRawMessages(state)) {
        if (row.id === messageId) {
            return row;
        }
    }
    return null;
}
