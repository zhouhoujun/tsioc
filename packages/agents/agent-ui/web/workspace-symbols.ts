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

/** Best-effort scroll of the preview pane to a 1-based line. */
export function scrollWorkspacePreviewToLine(line: number): void {
    const target = Number(line);
    if (!Number.isFinite(target) || target <= 0) {
        return;
    }
    const pre = (globalThis as { document?: any }).document?.querySelector?.('.agent-web-workspace-content') as HTMLElement | null;
    if (!pre) return;
    const lineHeight = Number.parseFloat(globalThis.getComputedStyle?.(pre).lineHeight || '') || 17;
    pre.scrollTop = Math.max(0, (target - 3) * lineHeight);
}

/** Wait for the preview to render, then scroll to a 1-based line. */
export function scheduleWorkspacePreviewScroll(line: number): void {
    const scroll = (): void => scrollWorkspacePreviewToLine(line);
    Promise.resolve().then(scroll);
    const request = (globalThis as { requestAnimationFrame?: (cb: () => void) => number }).requestAnimationFrame;
    if (typeof request === 'function') {
        request(scroll);
    }
}
