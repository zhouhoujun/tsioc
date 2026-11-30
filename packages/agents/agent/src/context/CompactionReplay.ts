import { AgentMessage, getAgentMessageImageParts, getAgentMessageText } from '../runtime/AgentMessage';

/** Extract the summary body from a `[Context Summary ...]` system message. */
export function extractCompactionSummary(messages: AgentMessage[]): string | undefined {
    const prefix = '[Context Summary';
    const message = messages.find(item => item.role === 'system' && String(item.content || '').startsWith(prefix));
    if (!message) {
        return undefined;
    }
    const separator = message.content.indexOf('\n');
    return (separator >= 0 ? message.content.slice(separator + 1) : message.content).trim() || undefined;
}

export function findLastUserMessage(messages: AgentMessage[]): AgentMessage | undefined {
    for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i].role === 'user') {
            return messages[i];
        }
    }
    return undefined;
}

/** Rebuild the in-flight user message with media parts as text placeholders. */
export function buildUserMessageReplay(message: AgentMessage): AgentMessage {
    const text = getAgentMessageText(message);
    const placeholders = getAgentMessageImageParts(message).map(part => {
        const name = part.name?.trim();
        return name ? `[Attached image: ${name}]` : '[Attached image]';
    });
    const content = [text, ...placeholders].filter(Boolean).join('\n');
    return {
        id: `replay-${message.id}`,
        role: 'user',
        content: content || '[Attached media]',
        createdAt: Date.now(),
        metadata: { ...(message.metadata ?? {}), replay: 'last-user-message' }
    };
}

export function createContinuePromptMessage(): AgentMessage {
    return {
        id: `replay-continue-${Date.now()}`,
        role: 'user',
        content: 'Continue if you have next steps.',
        createdAt: Date.now(),
        metadata: { replay: 'continue-prompt' }
    };
}
