import { extractAgentWorkspaceSymbols, type AgentWorkspaceSymbol } from '@tsdi/agent';

export type WorkspaceSymbol = AgentWorkspaceSymbol;

/** Lightweight declaration outline; shared with the gateway symbol search. */
export function extractWorkspaceSymbols(content: string, path: string): WorkspaceSymbol[] {
    return extractAgentWorkspaceSymbols(content, path);
}

/** Best-effort scroll of the preview pane to a symbol's line. */
export function scrollToWorkspaceSymbol(symbol: WorkspaceSymbol): void {
    scrollWorkspacePreviewToLine(symbol.line);
}

function workspacePreviewScroller(): HTMLElement | null {
    const doc = (globalThis as { document?: any }).document;
    const root = doc?.querySelector?.('.agent-web-workspace-content') as HTMLElement | null;
    if (!root) return null;
    return (root.querySelector?.('.cm-scroller') as HTMLElement | null) || root;
}

/** Best-effort scroll of the preview pane to a 1-based line. */
export function scrollWorkspacePreviewToLine(line: number): void {
    const target = Number(line);
    if (!Number.isFinite(target) || target <= 0) {
        return;
    }
    const scroller = workspacePreviewScroller();
    if (!scroller) return;
    const lineHeight = Number.parseFloat(globalThis.getComputedStyle?.(scroller).lineHeight || '') || 17;
    scroller.scrollTop = Math.max(0, (target - 3) * lineHeight);
}

/** Wait for the preview to render, then scroll to a 1-based line. */
export function scheduleWorkspacePreviewScroll(line: number): void {
    const request = (globalThis as { requestAnimationFrame?: (cb: () => void) => number }).requestAnimationFrame;
    let attempts = 0;
    const scroll = (): void => {
        const scroller = workspacePreviewScroller();
        if (scroller && scroller.classList?.contains('cm-scroller')) {
            scrollWorkspacePreviewToLine(line);
            return;
        }
        if (typeof request === 'function' && attempts++ < 60) {
            request(scroll);
            return;
        }
        scrollWorkspacePreviewToLine(line);
    };
    Promise.resolve().then(scroll);
    if (typeof request === 'function') {
        request(scroll);
    }
}
