import type { AgentMessage } from '@tsdi/agent';
import type { UiTranslator } from './agent-ui.i18n';
import { formatUiNotice } from './agent-ui.i18n';
import { presentSessionContent } from './SessionContentPresenter';
import type { AgentSessionState } from './AgentSessionState';

export type ActivityCategory = 'tools' | 'reasoning' | 'plan' | 'diff' | 'errors' | 'answer';

export const CONSOLE_ACTIVITY_CATEGORIES: ActivityCategory[] = [
    'tools', 'reasoning', 'plan', 'diff', 'errors', 'answer'
];

export interface ActivityJumpHost {
    state: AgentSessionState;
    translator?: UiTranslator | null;
    notify(message: string): void;
    select(title: string, options: Array<{ label: string; value: string; description?: string }>, selectedIndex?: number, hint?: string): Promise<string | undefined>;
}

const CATEGORY_KEYS: Record<ActivityCategory, string> = {
    tools: 'activityJumpTools',
    reasoning: 'activityJumpReasoning',
    plan: 'activityJumpPlan',
    diff: 'activityJumpDiff',
    errors: 'activityJumpErrors',
    answer: 'activityJumpAnswer'
};

function categoryLabel(translator: UiTranslator | null | undefined, category: ActivityCategory): string {
    return formatUiNotice(translator, CATEGORY_KEYS[category]);
}

function isCategoryMessage(message: AgentMessage, category: ActivityCategory): boolean {
    const metadata: any = message?.metadata || {};
    const status = String(metadata.status || '').toLowerCase();
    if (category === 'errors') {
        return !!metadata.error || status === 'failed' || status === 'error'
            || presentSessionContent(message).kind === 'error';
    }
    if (category === 'plan') {
        return message?.id === '__plan_todo_inline__' || metadata.uiKind === 'plan-todo';
    }
    if (category === 'diff') {
        return message?.id === '__file_change_inline__' || metadata.uiKind === 'file-change';
    }
    const kind = presentSessionContent(message).kind;
    if (category === 'tools') {
        if (metadata.uiKind === 'command-execution') {
            // The /activity echo itself is a command row appended after the
            // handler runs; it must not become the "latest tool".
            const command = String(metadata.command || '').trim().toLowerCase();
            if (command === '/activity' || command === '/jump'
                || command.startsWith('/activity ') || command.startsWith('/jump ')) {
                return false;
            }
        }
        return kind === 'tool' || kind === 'command';
    }
    if (category === 'reasoning') {
        return kind === 'thought';
    }
    // While the turn streams there is no final row yet; jump to the live
    // partial answer instead of reporting "no answer".
    return kind === 'assistant-final' || kind === 'assistant-partial';
}

/**
 * `/activity [tools|reasoning|plan|diff|errors|answer]`
 *
 * Selects the latest transcript row of the requested category and reveals it.
 * With no argument it opens the category tabs as a select menu.
 */
export async function runActivityJumpCommand(host: ActivityJumpHost, args?: string): Promise<boolean> {
    const raw = String(args || '').trim();
    const requested = raw.toLowerCase() as ActivityCategory;
    if (raw && !CONSOLE_ACTIVITY_CATEGORIES.includes(requested)) {
        // A typo must not silently open the category menu.
        host.notify(formatUiNotice(host.translator, 'activityJumpUsage'));
        return true;
    }
    let category = raw ? requested : undefined;
    const messages = host.state.displayMessages || [];
    const countFor = (value: ActivityCategory): number => {
        let count = 0;
        for (const message of messages) {
            if (isCategoryMessage(message, value)) {
                count += 1;
            }
        }
        return count;
    };
    if (!category) {
        const selected = await host.select(
            formatUiNotice(host.translator, 'activityJumpTitle'),
            CONSOLE_ACTIVITY_CATEGORIES.map(value => ({
                label: `${categoryLabel(host.translator, value)} (${countFor(value)})`,
                value
            })),
            0,
            formatUiNotice(host.translator, 'activityJumpHint')
        ) as ActivityCategory | undefined;
        if (!selected) {
            return true;
        }
        category = selected;
    }
    let target: AgentMessage | undefined;
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        if (isCategoryMessage(messages[index], category)) {
            target = messages[index];
            break;
        }
    }
    if (!target?.id) {
        host.notify(formatUiNotice(host.translator, 'activityJumpNone', { category: categoryLabel(host.translator, category) }));
        return true;
    }
    // Focusing the transcript expands the viewport window so the target row is
    // laid out; the reveal action retries after the next frame.
    host.state.setMessagesFocused(true);
    host.state.setSelectedMessageId(target.id);
    host.state.revealMessageAction?.(target.id);
    host.notify(formatUiNotice(host.translator, 'activityJumped', { category: categoryLabel(host.translator, category) }));
    return true;
}
