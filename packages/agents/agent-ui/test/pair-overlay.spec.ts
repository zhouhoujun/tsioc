import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentConsoleSessionState } from '../src';
import { layoutAgentConsolePairOverlay } from '../src/AgentConsolePairOverlay';
import { reflowTextOverlay } from '../src/AgentConsoleOverlayState';
import { handlePair } from '../src/AgentConsoleSessionRenameCommands';

const LONG_LINK = 'http://192.168.31.200:45095/?pair=0d0df3a8a13140dd8c1301d4eca9671f';
const LOOPBACK_LINK = 'http://127.0.0.1:45095/?pair=0d0df3a8a13140dd8c1301d4eca9671f';
const QR_ROWS = Array.from({ length: 18 }, (_, index) => {
    const head = `QR-ROW-${index}-`;
    return `${head}${'█'.repeat(Math.max(1, 35 - head.length))}`;
});

@Suite('pairing overlay')
export class PairingOverlayTest {
    @Test('a tall overlay shows every line (the pairing QR must not be clipped)')
    showsAllLines() {
        const state = new AgentConsoleSessionState();
        const lines = Array.from({ length: 22 }, (_, index) => `line-${index}`);
        state.openTextOverlay('pairing', lines, lines.length);
        expect(state.textOverlayVisibleLines).toEqual(lines);
        state.scrollTextOverlay(1);
        expect(state.textOverlay!.scroll).toEqual(0);

        state.closeTextOverlay();
        state.openTextOverlay('notice', lines);
        expect(state.textOverlayVisibleLines.length).toEqual(8);
        state.scrollTextOverlayToEdge('end');
        expect(state.textOverlay!.scroll).toEqual(14);
    }

    @Test('/pair opens a full-height overlay with both links and the QR')
    async pairOpensFullOverlay() {
        const captured: any = {};
        const ctx: any = {
            translator: null,
            notify: () => { throw new Error('/pair must not use the clipped notice slot'); },
            state: {
                tabStripColumns: 100,
                maxOverlayVisibleLines: 30,
                pairAction: async () => ({
                    urls: ['http://127.0.0.1:3100/?pair=abc', 'http://192.168.1.5:3100/?pair=abc'],
                    qr: 'QR-BLOCK',
                    expiresAt: Date.now() + 5 * 60_000
                }),
                openTextOverlay: (title: string, lines: string[], visibleLines?: number) => {
                    captured.title = title;
                    captured.lines = lines;
                    captured.visibleLines = visibleLines;
                }
            }
        };
        expect(await handlePair(ctx, '', { command: '/pair', matches: [] })).toEqual(true);
        expect(captured.title.toLowerCase()).toContain('pair');
        expect(captured.lines.join('\n')).toContain('192.168.1.5');
        expect(captured.lines.join('\n')).toContain('QR-BLOCK');
        expect(captured.visibleLines).toEqual(captured.lines.length);
    }

    @Test('/pair prints the browser links into the timeline when the host has no QR')
    async pairAppendsToTimeline() {
        const appended: any[] = [];
        const ctx: any = {
            translator: null,
            notify: () => { throw new Error('browser /pair must print to the transcript'); },
            state: {
                pairAction: async () => ({
                    urls: ['http://127.0.0.1:3100/?pair=abc', 'http://192.168.1.5:3100/?pair=abc'],
                    expiresAt: Date.now() + 5 * 60_000
                }),
                appendMessage: (message: any) => appended.push(message),
                openTextOverlay: () => { throw new Error('browser /pair must not open a dialog'); }
            }
        };
        expect(await handlePair(ctx, '', { command: '/pair', matches: [] })).toEqual(true);
        expect(appended.length).toEqual(1);
        expect(appended[0].role).toEqual('system');
        expect(appended[0].content).toContain('192.168.1.5');
        expect(appended[0].content).toContain('One-time link');
        expect(appended[0].metadata?.uiKind).toEqual('pairing');
    }

    @Test('a short terminal keeps the link first and drops the unscanable QR')
    layoutHidesQrOnShortPage() {
        const layout = layoutAgentConsolePairOverlay({
            qr: QR_ROWS.join('\n'),
            links: [LONG_LINK, LOOPBACK_LINK],
            columns: 80,
            visibleLines: 11
        });
        expect(layout.qrHidden).toEqual(true);
        expect(layout.lines).toEqual([LONG_LINK, LOOPBACK_LINK]);
    }

    @Test('a narrow terminal drops the QR instead of wrapping it')
    layoutHidesQrOnNarrowColumns() {
        const layout = layoutAgentConsolePairOverlay({
            qr: QR_ROWS.join('\n'),
            links: [LONG_LINK],
            columns: 40,
            visibleLines: 40
        });
        expect(layout.qrHidden).toEqual(true);
        expect(layout.lines).toEqual([LONG_LINK]);
    }

    @Test('the QR stays in front when the whole overlay fits one page')
    layoutKeepsQrFirstWhenItFits() {
        const layout = layoutAgentConsolePairOverlay({
            qr: QR_ROWS.join('\n'),
            links: [LONG_LINK, LOOPBACK_LINK],
            columns: 100,
            visibleLines: 30
        });
        expect(layout.qrHidden).toEqual(false);
        expect(layout.lines.slice(0, QR_ROWS.length)).toEqual(QR_ROWS);
        expect(layout.lines.slice(QR_ROWS.length)).toEqual([LONG_LINK, LOOPBACK_LINK]);
    }

    @Test('links come before a scannable QR when both cannot share one page')
    layoutPutsLinksFirstWhenPageIsSplit() {
        const layout = layoutAgentConsolePairOverlay({
            qr: QR_ROWS.join('\n'),
            links: [LONG_LINK, LOOPBACK_LINK],
            columns: 100,
            visibleLines: 19
        });
        expect(layout.qrHidden).toEqual(false);
        expect(layout.lines.slice(0, 2)).toEqual([LONG_LINK, LOOPBACK_LINK]);
        expect(layout.lines.slice(2)).toEqual(QR_ROWS);
    }

    @Test('a wrapped link claims its visual rows before a scannable QR')
    layoutCountsWrappedLinkRows() {
        const layout = layoutAgentConsolePairOverlay({
            qr: QR_ROWS.join('\n'),
            links: [LONG_LINK],
            columns: 60,
            visibleLines: 19
        });
        // 18 QR rows + 2 wrapped link rows exceed the 19-row page; the link
        // must lead so the compositor cannot clip it below the fold.
        expect(layout.qrHidden).toEqual(false);
        expect(layout.lines[0]).toEqual(LONG_LINK);
        expect(layout.lines.slice(1)).toEqual(QR_ROWS);
    }

    @Test('a resize reflows the pairing overlay so the link stays visible')
    reflowKeepsLinkAfterResize() {
        const state: any = {
            tabStripColumns: 100,
            maxOverlayVisibleLines: 27,
            textOverlay: {
                title: 'pairing', lines: [...QR_ROWS, LONG_LINK], scroll: 0, visibleLines: 19,
                pairing: { qr: QR_ROWS.join('\n'), links: [LONG_LINK], qrHiddenHint: 'QR hidden: use link' }
            }
        };
        reflowTextOverlay(state);
        // Roomy window: the full QR still fits before the link.
        expect(state.textOverlay.lines[0]).toContain('QR-ROW-0');
        state.tabStripColumns = 80;
        state.maxOverlayVisibleLines = 11;
        reflowTextOverlay(state);
        expect(state.textOverlay.lines[0]).toEqual(LONG_LINK);
        expect(state.textOverlay.lines).toContain('QR hidden: use link');
        expect(state.textOverlay.visibleLines).toEqual(2);
    }

    @Test('unmeasured viewports hide the QR instead of showing a QR-only dialog')
    layoutWithoutMeasuredViewportKeepsLink() {
        const layout = layoutAgentConsolePairOverlay({
            qr: QR_ROWS.join('\n'),
            links: [LONG_LINK],
            columns: 0,
            visibleLines: 0,
            qrHiddenHint: 'QR hidden: use link'
        });
        expect(layout.qrHidden).toEqual(true);
        expect(layout.lines[0]).toEqual(LONG_LINK);
        expect(layout.lines).toContain('QR hidden: use link');
    }

    @Test('a host without a QR only gets the links')
    layoutWithoutQr() {
        const layout = layoutAgentConsolePairOverlay({
            qr: '',
            links: [LONG_LINK],
            columns: 30,
            visibleLines: 4
        });
        expect(layout.qrHidden).toEqual(false);
        expect(layout.lines).toEqual([LONG_LINK]);
    }

    @Test('/pair keeps the link on the first page and explains the hidden QR')
    async pairHidesQrOnSmallWindow() {
        const captured: any = {};
        const ctx: any = {
            translator: null,
            notify: () => { throw new Error('/pair must not use the clipped notice slot'); },
            state: {
                tabStripColumns: 80,
                maxOverlayVisibleLines: 11,
                pairAction: async () => ({
                    urls: [LOOPBACK_LINK], qr: QR_ROWS.join('\n'),
                    expiresAt: Date.now() + 5 * 60_000
                }),
                openTextOverlay: (title: string, lines: string[], visibleLines?: number) => {
                    captured.title = title;
                    captured.lines = lines;
                    captured.visibleLines = visibleLines;
                }
            }
        };
        expect(await handlePair(ctx, '', { command: '/pair', matches: [] })).toEqual(true);
        expect(captured.lines[0]).toEqual(LOOPBACK_LINK);
        expect(captured.lines.join('\n')).toContain('QR hidden');
        expect(captured.lines.join('\n')).not.toContain('QR-ROW-0');
    }
}
