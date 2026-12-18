import type { AgentMessage } from '@tsdi/agent';
import { formatAgentUiNotice, type AgentUiTranslator } from './agent-ui.i18n';
import { formatAgentUiDateTime } from './agent-ui.i18n.format';
import type { AgentConsoleSelectOption, AgentConsoleSessionState } from './AgentConsoleSessionState';

const PROMPT_SNIPPET_LIMIT = 88;

export interface AgentConsoleGotoHost {
    state: AgentConsoleSessionState;
    translator?: AgentUiTranslator | null;
    notify(message: string): void;
    select(title: string, options: AgentConsoleSelectOption[], selectedIndex?: number, hint?: string): Promise<string | undefined>;
}

interface JumpPrompt {
    id: string;
    text: string;
    createdAt: number;
    index: number;
}

function isPromptMessage(message: AgentMessage): boolean {
    if (String(message?.role || '').toLowerCase() !== 'user') {
        return false;
    }
    const id = String(message?.id || '').trim();
    if (!id || id.startsWith('__')) {
        return false;
    }
    const metadata: any = (message as any)?.metadata || {};
    return metadata.uiKind !== 'command-execution';
}

function promptText(message: AgentMessage): string {
    return String(message?.content || '').replace(/\s+/g, ' ').trim();
}

function promptTimestamp(message: AgentMessage): number {
    const metadata: any = (message as any)?.metadata || {};
    const value = Number((message as any)?.createdAt ?? metadata.createdAt ?? 0);
    return Number.isFinite(value) && value > 0 ? value : 0;
}

function snippet(text: string): string {
    return text.length > PROMPT_SNIPPET_LIMIT ? `${text.slice(0, PROMPT_SNIPPET_LIMIT - 1)}…` : text;
}

/**
 * `/goto [query]` — opencode's jump-to-message dialog.
 *
 * Lists the session's user prompts (newest first) in the shared select menu,
 * filters them by a query when provided, and reveals the chosen transcript
 * row through the platform reveal action. Both TUI and Web use the same
 * projection; TUI scrolls its viewport and Web scrolls the mounted row.
 */
export async function runGotoCommand(host: AgentConsoleGotoHost, args?: string): Promise<boolean> {
    const rawQuery = String(args || '').trim();
    const query = rawQuery.toLowerCase();
    const messages = host.state?.displayMessages || [];
    const prompts: JumpPrompt[] = [];
    for (let index = 0; index < messages.length; index += 1) {
        const message = messages[index];
        if (!isPromptMessage(message)) {
            continue;
        }
        const text = promptText(message);
        prompts.push({
            id: String(message.id).trim(),
            text: text || formatAgentUiNotice(host.translator, 'gotoPromptEmpty'),
            createdAt: promptTimestamp(message),
            index
        });
    }
    if (!prompts.length) {
        host.notify(formatAgentUiNotice(host.translator, 'gotoEmpty'));
        return true;
    }
    const matched = (query
        ? prompts.filter(prompt => prompt.text.toLowerCase().includes(query))
        : prompts).slice().sort((left, right) => right.index - left.index);
    if (!matched.length) {
        host.notify(formatAgentUiNotice(host.translator, 'gotoNoMatch', { query: rawQuery }));
        return true;
    }
    const options: AgentConsoleSelectOption[] = matched.map(prompt => ({
        label: snippet(prompt.text),
        value: prompt.id,
        description: prompt.createdAt ? formatAgentUiDateTime(prompt.createdAt, host.translator) : undefined
    }));
    const selected = await host.select(
        formatAgentUiNotice(host.translator, 'gotoTitle'),
        options,
        0,
        formatAgentUiNotice(host.translator, 'gotoHint')
    );
    if (!selected) {
        return true;
    }
    host.state.setMessagesFocused(true);
    host.state.setSelectedMessageId(selected);
    host.state.revealMessageAction?.(selected);
    return true;
}
