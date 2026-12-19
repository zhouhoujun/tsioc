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

    @Test('a short terminal keeps both the link and the QR, with the link first')
    layoutKeepsBothOnShortPage() {
        const layout = layoutAgentConsolePairOverlay({
            qr: QR_ROWS.join('\n'),
            links: [LONG_LINK, LOOPBACK_LINK],
            columns: 80,
            visibleLines: 11
        });
        expect(layout.qrHidden).toEqual(false);
        expect(layout.lines.slice(0, 2)).toEqual([LONG_LINK, LOOPBACK_LINK]);
        expect(layout.lines.slice(2)).toEqual(QR_ROWS);
    }

    @Test('a narrow terminal keeps both the link and the QR')
    layoutKeepsBothOnNarrowColumns() {
        const layout = layoutAgentConsolePairOverlay({
            qr: QR_ROWS.join('\n'),
            links: [LONG_LINK],
            columns: 40,
            visibleLines: 40
        });
        expect(layout.qrHidden).toEqual(false);
        expect(layout.lines).toContain(LONG_LINK);
        expect(layout.lines).toContain(QR_ROWS[0]);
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

    @Test('links come before the QR when both cannot share one page')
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

    @Test('a wrapped link claims its visual rows before the QR')
    layoutCountsWrappedLinkRows() {
        const layout = layoutAgentConsolePairOverlay({
            qr: QR_ROWS.join('\n'),
            links: [LONG_LINK],
            columns: 60,
            visibleLines: 19
        });
        // 18 QR rows + 2 wrapped link rows exceed the 19-row page; the link
        // leads while the QR still follows.
        expect(layout.qrHidden).toEqual(false);
        expect(layout.lines[0]).toEqual(LONG_LINK);
        expect(layout.lines.slice(1)).toEqual(QR_ROWS);
    }

    @Test('a resize reflows the pairing overlay while keeping both visible')
    reflowKeepsBothAfterResize() {
        const state: any = {
            tabStripColumns: 100,
            terminalRows: 40,
            maxOverlayVisibleLines: 27,
            textOverlay: {
                title: 'pairing', lines: [...QR_ROWS, LONG_LINK], scroll: 0, visibleLines: 19,
                pairing: { qr: QR_ROWS.join('\n'), links: [LONG_LINK] }
            }
        };
        reflowTextOverlay(state);
        expect(state.textOverlay.lines[0]).toContain('QR-ROW-0');
        expect(state.textOverlay.lines[state.textOverlay.lines.length - 1]).toEqual(LONG_LINK);
        state.tabStripColumns = 80;
        state.terminalRows = 20;
        state.maxOverlayVisibleLines = 11;
        reflowTextOverlay(state);
        expect(state.textOverlay.lines[0]).toEqual(LONG_LINK);
        expect(state.textOverlay.lines).toContain(QR_ROWS[0]);
        expect(state.textOverlay.visibleLines).toEqual(18);
    }

    @Test('unmeasured viewports still keep both the link and the QR')
    layoutWithoutMeasuredViewportKeepsBoth() {
        const layout = layoutAgentConsolePairOverlay({
            qr: QR_ROWS.join('\n'),
            links: [LONG_LINK],
            columns: 0,
            visibleLines: 0
        });
        expect(layout.qrHidden).toEqual(false);
        expect(layout.lines[0]).toEqual(LONG_LINK);
        expect(layout.lines).toContain(QR_ROWS[0]);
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

    @Test('/pair keeps both the link and the QR on a small window')
    async pairKeepsBothOnSmallWindow() {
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
        expect(captured.lines.join('\n')).toContain('QR-ROW-0');
    }

}
