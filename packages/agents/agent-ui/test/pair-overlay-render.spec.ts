import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { TuiRenderer, TuiTemplateModule, TuiTerminalSurface } from '@tsdi/components/console';
import { AgentModule } from '@tsdi/agent';
import { AgentConsoleComponent, AgentUiModule } from '../src';
import { handlePair } from '../src/AgentConsoleSessionRenameCommands';
import { syncMarkdownWidthFromSurface } from '../src/AgentConsoleTerminalInputController';

const LINK = 'http://127.0.0.1:45095/?pair=0d0df3a8a13140dd8c1301d4eca9671f';
const QR_ROWS = Array.from({ length: 18 }, (_, index) => `QR-${String(index).padStart(2, '0')}-${'█'.repeat(28)}`);

async function settleDynamicMessages(ref?: ComponentRef<unknown>): Promise<void> {
    void ref;
    for (let index = 0; index < 48; index++) {
        await Promise.resolve();
    }
}

function plainLines(surface: TuiTerminalSurface): string[] {
    return ((surface as unknown as { lastRenderedLines?: string[] }).lastRenderedLines || [])
        .map(line => line.replace(/\u001b\[[0-9;]*m/g, ''));
}

/**
 * The pairing overlay is the only terminal dialog whose primary payload is a
 * long URL, so a short/narrow window must keep that URL on the first visible
 * page. These run a real TUI surface instead of asserting the state alone.
 */
@Suite('pairing overlay rendering')
export class PairingOverlayRenderTest {
    @Test('a short terminal shows both the link and the QR')
    async shortTerminalKeepsLinkVisible() {
        const ctx: ApplicationContext = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = ctx.get(ComponentFactory).create(AgentConsoleComponent, { injector: ctx });
            await consoleRef.render();
            const state: any = consoleRef.instance.sessionState;
            state.maxOverlayVisibleLines = 11;
            state.tabStripColumns = 60;
            state.pairAction = async () => ({ urls: [LINK], qr: QR_ROWS.join('\n'), expiresAt: Date.now() + 5 * 60_000 });
            await handlePair({ translator: null, notify: () => { /* noop */ }, state } as any, '', { command: '/pair', matches: [] });
            await settleDynamicMessages(consoleRef);

            surface = new TuiTerminalSurface({
                renderer: ctx.get(TuiRenderer),
                root: consoleRef.elementRef.nativeElement,
                width: 60,
                height: 24,
                nativeScrollback: false,
                scrollViewport: true,
                output: { write() { /* noop */ } }
            });
            surface.render();
            const lines = plainLines(surface);
            expect(lines.some(line => line.includes('127.0.0.1:45095'))).toEqual(true);
            expect(lines.some(line => line.includes('QR-00'))).toEqual(true);
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('a roomy terminal keeps the full QR before the link')
    async roomyTerminalShowsQrFirst() {
        const ctx: ApplicationContext = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = ctx.get(ComponentFactory).create(AgentConsoleComponent, { injector: ctx });
            await consoleRef.render();
            const state: any = consoleRef.instance.sessionState;
            state.maxOverlayVisibleLines = 27;
            state.tabStripColumns = 100;
            state.pairAction = async () => ({ urls: [LINK], qr: QR_ROWS.join('\n'), expiresAt: Date.now() + 5 * 60_000 });
            await handlePair({ translator: null, notify: () => { /* noop */ }, state } as any, '', { command: '/pair', matches: [] });
            await settleDynamicMessages(consoleRef);

            surface = new TuiTerminalSurface({
                renderer: ctx.get(TuiRenderer),
                root: consoleRef.elementRef.nativeElement,
                width: 100,
                height: 40,
                nativeScrollback: false,
                scrollViewport: true,
                output: { write() { /* noop */ } }
            });
            surface.render();
            const lines = plainLines(surface);
            const firstQr = lines.findIndex(line => line.includes('QR-00'));
            const linkRow = lines.findIndex(line => line.includes('127.0.0.1:45095'));
            expect(firstQr >= 0).toEqual(true);
            expect(linkRow > firstQr).toEqual(true);
            expect(QR_ROWS.every((_, index) => lines.some(line => line.includes(`QR-${String(index).padStart(2, '0')}-`)))).toEqual(true);
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('a narrow and short terminal keeps the wrapped link fully visible')
    async narrowTerminalShowsWrappedLink() {
        const ctx: ApplicationContext = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = ctx.get(ComponentFactory).create(AgentConsoleComponent, { injector: ctx });
            await consoleRef.render();
            const state: any = consoleRef.instance.sessionState;
            state.tabStripColumns = 20;
            state.maxOverlayVisibleLines = 3;
            state.pairAction = async () => ({ urls: [LINK], qr: QR_ROWS.join('\n'), expiresAt: Date.now() + 5 * 60_000 });
            await handlePair({ translator: null, notify: () => { /* noop */ }, state } as any, '', { command: '/pair', matches: [] });
            await settleDynamicMessages(consoleRef);
            surface = new TuiTerminalSurface({
                renderer: ctx.get(TuiRenderer), root: consoleRef.elementRef.nativeElement,
                width: 20, height: 12, nativeScrollback: false, scrollViewport: true, output: { write() { /* noop */ } }
            });
            surface.render();
            const lines = plainLines(surface);
            const flat = lines.map(line => line.trim()).join('');
            expect(flat).toContain(LINK);
            expect(lines.some(line => line.includes('QR-0'))).toEqual(true);
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('a standard 24-row terminal shows both the QR and the link')
    async standardTerminalShowsBoth() {
        const ctx: ApplicationContext = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = ctx.get(ComponentFactory).create(AgentConsoleComponent, { injector: ctx });
            await consoleRef.render();
            const state: any = consoleRef.instance.sessionState;
            state.tabStripColumns = 80;
            state.terminalRows = 24;
            state.maxOverlayVisibleLines = 11;
            state.pairAction = async () => ({ urls: [LINK], qr: QR_ROWS.join('\n'), expiresAt: Date.now() + 5 * 60_000 });
            await handlePair({ translator: null, notify: () => { /* noop */ }, state } as any, '', { command: '/pair', matches: [] });
            await settleDynamicMessages(consoleRef);
            surface = new TuiTerminalSurface({
                renderer: ctx.get(TuiRenderer), root: consoleRef.elementRef.nativeElement,
                width: 80, height: 24, nativeScrollback: false, scrollViewport: true, output: { write() { /* noop */ } }
            });
            surface.render();
            const lines = plainLines(surface);
            expect(lines.some(line => line.includes(LINK))).toEqual(true);
            expect(lines.some(line => line.includes('QR-00'))).toEqual(true);
            expect(lines.filter(line => line.includes('QR-')).length).toEqual(QR_ROWS.length);
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('resizing the terminal reflows an open pairing overlay before painting')
    async resizeReflowsPairingOverlay() {
        const ctx: ApplicationContext = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = ctx.get(ComponentFactory).create(AgentConsoleComponent, { injector: ctx });
            await consoleRef.render();
            const state: any = consoleRef.instance.sessionState;
            state.tabStripColumns = 100;
            state.terminalRows = 40;
            state.maxOverlayVisibleLines = 27;
            state.pairAction = async () => ({ urls: [LINK], qr: QR_ROWS.join('\n'), expiresAt: Date.now() + 5 * 60_000 });
            await handlePair({ translator: null, notify: () => { /* noop */ }, state } as any, '', { command: '/pair', matches: [] });
            expect(state.textOverlay.lines[0]).toContain('QR-00');
            syncMarkdownWidthFromSurface(state, { getTerminalSize: () => ({ columns: 80, rows: 20 }) });
            await settleDynamicMessages(consoleRef);
            expect(state.textOverlay.lines[0]).toEqual(LINK);
            expect(state.textOverlay.lines).toContain(QR_ROWS[0]);
            surface = new TuiTerminalSurface({
                renderer: ctx.get(TuiRenderer), root: consoleRef.elementRef.nativeElement,
                width: 80, height: 20, nativeScrollback: false, scrollViewport: true, output: { write() { /* noop */ } }
            });
            surface.render();
            const lines = plainLines(surface);
            expect(lines.some(line => line.includes(LINK))).toEqual(true);
            expect(lines.some(line => line.includes('QR-00'))).toEqual(true);
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }


    @Test('an unmeasured TUI keeps both the link and the QR')
    async unmeasuredTerminalShowsLink() {
        const ctx: ApplicationContext = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = ctx.get(ComponentFactory).create(AgentConsoleComponent, { injector: ctx });
            await consoleRef.render();
            const state: any = consoleRef.instance.sessionState;
            state.tabStripColumns = 0;
            state.maxOverlayVisibleLines = 0;
            state.pairAction = async () => ({ urls: [LINK], qr: QR_ROWS.join('\n'), expiresAt: Date.now() + 5 * 60_000 });
            await handlePair({ translator: null, notify: () => { /* noop */ }, state } as any, '', { command: '/pair', matches: [] });
            await settleDynamicMessages(consoleRef);
            expect(state.textOverlay.lines[0]).toEqual(LINK);
            surface = new TuiTerminalSurface({
                renderer: ctx.get(TuiRenderer), root: consoleRef.elementRef.nativeElement,
                width: 80, height: 24, nativeScrollback: false, scrollViewport: true, output: { write() { /* noop */ } }
            });
            surface.render();
            const lines = plainLines(surface);
            expect(lines.some(line => line.includes(LINK))).toEqual(true);
            expect(lines.some(line => line.includes('QR-00'))).toEqual(true);
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

}
