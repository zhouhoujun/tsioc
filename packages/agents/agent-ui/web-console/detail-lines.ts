/**
 * Size the browser's detail/inspector window from the viewport.
 *
 * The terminal measures its grid and updates `messageDetailVisibleLines`; the
 * browser otherwise keeps the shared 6-line default, which clips tool payloads
 * into a tiny window. Hosts that pin the option keep their value.
 */
export function bindWebDetailLines(
    view: (Window & typeof globalThis) | null | undefined,
    state: { setMessageDetailVisibleLines(value: number): void },
    pinned?: number | null
): () => void {
    if (pinned != null) {
        return () => undefined;
    }
    const sync = (): void => {
        const height = view?.innerHeight || 900;
        state.setMessageDetailVisibleLines(Math.max(8, Math.min(24, Math.floor((height - 280) / 22))));
    };
    sync();
    view?.addEventListener?.('resize', sync);
    return () => view?.removeEventListener?.('resize', sync);
}
