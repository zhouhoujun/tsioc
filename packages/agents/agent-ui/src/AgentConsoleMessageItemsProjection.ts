import type { AgentMessage } from '@tsdi/agent';
import type { AgentConsoleMessageItemsCacheEntry } from './AgentConsoleMessageCache';
import {
    AgentConsoleMessageRenderContext,
    AgentConsoleRenderedMessageItem,
    renderAgentConsoleMessageItem,
    renderAgentConsoleMessageItems
} from './AgentConsoleMessageRenderers';
import { presentAgentConsoleSessionContent } from './AgentConsoleSessionContentPresenter';
import { resolveMessageDurationMs } from './AgentConsoleTimelineMeta';

/**
 * Project visible messages, reusing already parsed items.
 *
 * When older history is prepended the row indices all shift. Aligning the cache
 * by message id keeps the tail items stable, so a keyed row list only parses
 * and mounts the new page (and the one old row whose predecessor changed).
 * This is a projection cache, not a layout skip: the complete visible
 * transcript is still returned and painted.
 */
export function renderAgentConsoleMessageItemsWithReuse(
    source: AgentMessage[],
    slotKeys: string[],
    sourceIds: string[],
    cached: AgentConsoleMessageItemsCacheEntry | undefined,
    sameContextFields: boolean,
    context: AgentConsoleMessageRenderContext
): AgentConsoleRenderedMessageItem[] {
    if (!cached || !sameContextFields || !cached.slotKeys) {
        return renderAgentConsoleMessageItems(source as any, context);
    }
    let prependOffset = -1;
    if (cached.sourceIds
        && !context.timelineMode && !context.messageDetailOpen
        && sourceIds.length > cached.sourceIds.length) {
        const offset = sourceIds.length - cached.sourceIds.length;
        if (cached.sourceIds.every((id, index) => id === sourceIds[offset + index])) {
            prependOffset = offset;
        }
    }
    // Turn grouping metadata depends on the surrounding sequence (a prepend
    // shifts every tail turn index), so apply it to reused items as well as
    // newly parsed ones instead of relying on a prior full re-render.
    let turnIndex = 0;
    return source.map((message, index) => {
        const cachedIndex = prependOffset >= 0 ? index - prependOffset : index;
        const cachedItem = cached.items[cachedIndex];
        let item: AgentConsoleRenderedMessageItem;
        if (cached.slotKeys[cachedIndex] === slotKeys[index] && cachedItem) {
            item = cachedItem;
        } else {
            item = renderAgentConsoleMessageItem(message as any, context);
        }
        const presentation = presentAgentConsoleSessionContent(message as any);
        if (presentation.kind === 'user') {
            turnIndex += 1;
        }
        item.turnIndex = turnIndex;
        item.turnStart = presentation.kind === 'user';
        if (presentation.kind === 'assistant-final') {
            const durationMs = resolveMessageDurationMs(message as any);
            if (Number.isFinite(durationMs) && durationMs >= 0) {
                item.turnDurationMs = durationMs;
            }
        }
        const previous = index > 0 ? source[index - 1] : undefined;
        const previousPresentation = previous ? presentAgentConsoleSessionContent(previous as any) : undefined;
        if (previousPresentation?.kind === 'user' && item.semanticKind !== 'user') {
            item.spacerBefore = true;
            item.blockPadding = true;
        }
        return item;
    });
}
