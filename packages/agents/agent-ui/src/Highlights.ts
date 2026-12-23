import type { CommandHandlerContext } from './CommandHandlerContext';
import { formatUiNotice, type UiTranslator } from './agent-ui.i18n';

/**
 * `/highlights` — release notes overlay.
 *
 * The list is bundled (no network/fs in agent-ui). `highlightsSeenVersion`
 * lets the console show the panel once after an upgrade when the user has not
 * turned it off; `/highlights` always opens it on demand.
 */

export const AGENT_CONSOLE_HIGHLIGHTS_VERSION = '6.0.31';

export interface HighlightItem {
    key: string;
    fallback: string;
}

export const AGENT_CONSOLE_HIGHLIGHTS: HighlightItem[] = [
    { key: 'highlightsItemLsp', fallback: 'LSP diagnostics and formatting: `/check` and `/format`' },
    { key: 'highlightsItemScanner', fallback: 'Opt-in read-only shell commands skip approval prompts' },
    { key: 'highlightsItemUndo', fallback: 'Turn-level `/undo` and `/redo` with ordered approval rules' },
    { key: 'highlightsItemWeb', fallback: 'Web/PWA notifications, pairing and attach workflows' }
];

export interface HighlightsHost {
    translator?: UiTranslator | null;
    state: { openTextOverlay(kind: string, lines: string[], visibleLines?: number): void };
    persistSettings?(patch: Record<string, any>): Promise<void>;
}

function describe(translator: UiTranslator | null | undefined, key: string, fallback: string): string {
    const value = translator?.translate(key);
    return value && value !== key ? value : fallback;
}

export function buildHighlightLines(translator?: UiTranslator | null): string[] {
    return AGENT_CONSOLE_HIGHLIGHTS.map(item => `· ${describe(translator, item.key, item.fallback)}`);
}

/** Open the release-highlights panel without touching persisted state. */
export function showHighlights(host: HighlightsHost): void {
    const title = formatUiNotice(host.translator, 'highlightsTitle', { version: AGENT_CONSOLE_HIGHLIGHTS_VERSION });
    const lines = [
        formatUiNotice(host.translator, 'highlightsVersion', { version: AGENT_CONSOLE_HIGHLIGHTS_VERSION }),
        ...buildHighlightLines(host.translator)
    ];
    host.state.openTextOverlay(title, lines, Math.min(24, Math.max(6, lines.length + 2)));
}

export async function runHighlightsCommand(ctx: CommandHandlerContext, _args?: string): Promise<boolean> {
    showHighlights(ctx);
    // Remember the acknowledgement so the next release can auto-show once.
    await ctx.persistSettings?.({ highlightsSeenVersion: AGENT_CONSOLE_HIGHLIGHTS_VERSION }).catch(() => undefined);
    return true;
}

/**
 * Auto-show once per version. Users upgrading from a build that never had the
 * feature have no `highlightsSeenVersion`; they are not interrupted and can
 * still run `/highlights` (which records the version).
 */
export async function maybeShowHighlights(
    host: HighlightsHost,
    persisted: { highlights?: boolean; highlightsSeenVersion?: string } | null | undefined
): Promise<void> {
    if (!persisted || persisted.highlights === false) {
        return;
    }
    const seen = String(persisted.highlightsSeenVersion || '').trim();
    if (!seen || seen === AGENT_CONSOLE_HIGHLIGHTS_VERSION) {
        return;
    }
    showHighlights(host);
    await host.persistSettings?.({ highlightsSeenVersion: AGENT_CONSOLE_HIGHLIGHTS_VERSION }).catch(() => undefined);
}
