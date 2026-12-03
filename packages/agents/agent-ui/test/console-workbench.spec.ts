import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentConsoleWorkbench } from '../src/AgentConsoleWorkbench';
import { AgentConsoleComponent, AgentConsoleEventBridge, AgentConsoleSessionService, AgentConsoleSessionState } from '../src';
import { InMemoryCommandExecutionControl } from '@tsdi/agent';
import { ConsoleTerminalInputController, ConsoleTerminalSurfaceLifecycle, ConsoleTerminalSurfaceLifecycleService } from '@tsdi/components/console';
import { ComponentsModule, Renderer } from '@tsdi/components';
import { Application, ApplicationRunners } from '@tsdi/core';
import { AgentModule } from '@tsdi/agent';
import { TuiRenderer, TuiTerminalSurface, TuiTemplateModule } from '@tsdi/components/console';
import { ansiScreenLines, createAnsiScreenBuffer, feedAnsiScreen } from './ansi-screen';
import { AgentUiModule } from '../src';

@Suite('console workbench host')
export class ConsoleWorkbenchTest {
    @Test('renders the mounted shared workbench and reactive search through the TUI renderer')
    async renderedWorkbench() {
        const ctx = await Application.run({ module: { imports: [AgentModule, AgentUiModule, TuiTemplateModule, ComponentsModule], bootstrap: [AgentConsoleComponent] } });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.get(ApplicationRunners).getRef(AgentConsoleComponent)!;
            const instance: any = ref.instance;
            instance.sessionService = { listSessions: async () => [{ id: 'one', title: 'Unique Workbench Session', workspace: '/work', lastActiveAt: Date.now() }] };
            instance.surfaceAccessor = null;
            instance.state.submitAction = instance.submitActionHandler;
            const renderer = ctx.get(TuiRenderer);
            const root = instance.getTerminalRoot();
            const buffer = createAnsiScreenBuffer(30, 120);
            surface = new TuiTerminalSurface({ renderer, root, width: 120, height: 30, nativeScrollback: false, scrollViewport: true, scrollRegionId: 'transcript', footerRegionId: 'footer', output: { write: value => feedAnsiScreen(buffer, value) } });
            surface.attach(root);
            for (let i = 0; i < 50; i++) await Promise.resolve();
            const paint = () => ansiScreenLines(buffer).join('\n');
            await instance.handleTerminalInput({ text: '/home', partial: false }, '/home');
            await instance.handleTerminalInput({ text: '\r', controlKey: 'return', partial: false }, '\r');
            for (let i = 0; i < 50; i++) await Promise.resolve();
            expect(paint()).toContain('Unique Workbench Session');
            await instance.handleTerminalInput({ text: 'unmatched-search', partial: false }, 'unmatched-search');
            for (let i = 0; i < 50; i++) await Promise.resolve();
            expect(paint()).not.toContain('Unique Workbench Session');
            expect(paint()).toContain('No sessions match');
            await instance.handleTerminalInput({ text: '\x1b', controlKey: 'escape', partial: false }, '\x1b');
            for (let i = 0; i < 50; i++) await Promise.resolve();
            expect(paint()).toContain('Unique Workbench Session');
            const opened: string[] = [];
            instance.openSession = async (id: string) => { opened.push(id); };
            await instance.handleTerminalInput({ text: '\r', controlKey: 'return', partial: false }, '\r');
            for (let i = 0; i < 50; i++) await Promise.resolve();
            expect(opened).toEqual(['one']);
            expect(paint()).not.toContain('Unique Workbench Session');
        } finally { surface?.destroy(); await ctx.close(); }
    }

    @Test('dispatches /home and routes terminal input while respecting modal priority')
    async integrated() {
        const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        state.configure({ sessionId: 'active' } as any);
        const rpc = { request: async (method: string) => method === 'session.list' ? [
            { id: 'one', title: 'First', lastActiveAt: Date.now() },
            { id: 'two', title: 'Second', lastActiveAt: Date.now() - 1000 }
        ] : {} };
        const runtime = { getMessages: async () => [] } as any;
        const service = new AgentConsoleSessionService(rpc as any, null);
        const bridge = new AgentConsoleEventBridge(state, runtime, null, rpc as any, null);
        const component = new AgentConsoleComponent(state, runtime, {} as any, bridge, { ui: {} } as any, null, rpc as any, service);
        const opened: string[] = [];
        (component as any).openSession = async (id: string) => { opened.push(id); };
        expect(await (component as any).handleCommand('/home')).toBe(true);
        expect(component.workbench.visible).toBe(true);
        const input = (raw: string) => component.handleTerminalInput({ text: '', partial: false } as any, raw);
        await input('\u001b[B');
        expect(component.workbench.selectedSessionId).toBe('two');
        await input('\r');
        expect(opened).toEqual(['two']);
        expect(component.workbench.visible).toBe(false);
        await (component as any).handleCommand('/home');
        state.openSelectMenu('modal', [{ label: 'Choice', value: 'choice' }], 0);
        await input('\u001b[B');
        expect(component.workbench.selectedSessionId).toBe('two');
    }

    @Test('decoder routes split text and multiline paste exclusively to workbench')
    async decoder() {
        const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        state.configure({ sessionId: 'active' } as any);
        const rpc = { request: async (method: string) => method === 'session.list' ? [{ id: 'one', title: 'First', lastActiveAt: 2 }, { id: 'two', title: 'Second', lastActiveAt: 1 }] : {} };
        const runtime = { getMessages: async () => [] } as any;
        const component = new AgentConsoleComponent(state, runtime, {} as any, new AgentConsoleEventBridge(state, runtime, null, rpc as any, null), { ui: {} } as any, null, rpc as any, new AgentConsoleSessionService(rpc as any, null));
        let listener!: (chunk: string) => void;
        const pending: Promise<void>[] = [];
        const controller = new ConsoleTerminalInputController({ input: { on: (_event: string, fn: any) => { listener = fn; }, off() {}, setRawMode() {}, resume() {}, pause() {} }, onChunk: (decoded, raw) => { const task = component.handleTerminalInput(decoded, raw); pending.push(task); return task; } });
        const send = async (chunk: string) => { listener(chunk); for (let i = 0; i < 50; i++) await Promise.resolve(); await Promise.all(pending.splice(0)); };
        controller.start();
        (component as any).openSession = async () => undefined;
        try {
            await (component as any).handleCommand('/home');
            await send('First\r');
            expect(component.workbench.query).toBe('First');
            expect(state.input).toBe('');
            await (component as any).handleCommand('/home');
            component.workbench.searchChanged('');
            await send('\x1b');
            await send('[B');
            expect(component.workbench.selectedSessionId).toBe('two');
            await send('\x1b[Z');
            expect(component.workbench.focus).toBe('projects');
            await send('\x1b[5~');
            await send('\x1b[1;5D');
            expect(state.input).toBe('');
            expect(state.inputCursor).toBe(0);
            await send('\x1b[200~one\ntwo\x1b[201~');
            expect(component.workbench.query).toBe('one two');
            expect(state.input).toBe('');
        } finally { controller.stop(); }
    }

    @Test('only a new normal frame after hiding restores frame eligibility')
    async frameLifecycle() {
        let revision = 4;
        const surface = { getRenderedFrameRevision: () => revision };
        const workbench = new AgentConsoleWorkbench({ service: () => null, currentSession: () => 'a', openSession: async () => {}, command: async () => {}, translator: () => undefined, surface: () => surface });
        expect(workbench.canCaptureFrame()).toBe(true);
        await workbench.show();
        expect(workbench.canCaptureFrame()).toBe(false);
        workbench.hide();
        expect(workbench.canCaptureFrame()).toBe(false);
        revision++;
        expect(workbench.canCaptureFrame()).toBe(true);
        await workbench.show();
        workbench.leaveSession('a');
        expect(workbench.canCaptureFrame()).toBe(false);
        revision++;
        expect(workbench.canCaptureFrame()).toBe(true);
    }

    @Test('stable lifecycle accessor recognizes a replacement surface after its first safe frame')
    async replacementSurface() {
        let mode: 'viewport' | 'scrollback' = 'viewport';
        const lifecycle = { getTerminalRoot: () => ({ addEventListener() {}, removeEventListener() {} }), resolveConsoleLayout: () => mode, shouldEnableTerminalMouseTracking: () => false };
        const renderer = { renderToTuiLayout: () => ({ lines: ['session'], regions: [] }) };
        const accessor = new ConsoleTerminalSurfaceLifecycleService({ get: (token: any) => token === ConsoleTerminalSurfaceLifecycle ? lifecycle : token === Renderer ? renderer : null } as any);
        Object.defineProperty(accessor, 'output', { value: { isTTY: true, columns: 80, rows: 24, write() {} }, configurable: true });
        accessor.startRendering();
        const first = accessor.getRenderedFrameSurface() as any;
        for (let i = 0; i < 8; i++) first.render();
        const workbench = new AgentConsoleWorkbench({ service: () => null, currentSession: () => 'a', openSession: async () => {}, command: async () => {}, translator: () => undefined, surface: () => accessor });
        await workbench.show();
        workbench.hide();
        expect(workbench.canCaptureFrame()).toBe(false);
        mode = 'scrollback';
        accessor.restartRendering();
        expect(accessor.getRenderedFrameSurface()).not.toBe(first);
        expect(accessor.getRenderedFrameRevision()).toBe(1);
        expect(workbench.canCaptureFrame()).toBe(true);
        accessor.stopRendering();
    }

    @Test('loads, filters and opens sessions through the host')
    async sessions() {
        const opened: (string | undefined)[] = [];
        const commands: string[] = [];
        const service = { listSessions: async () => [
            { id: 'one', title: 'First', workspace: '/a', lastActiveAt: Date.now() },
            { id: 'two', title: 'Second', projectId: 'other', lastActiveAt: Date.now() }
        ] };
        const workbench = new AgentConsoleWorkbench({ service: () => service as any, currentSession: () => 'one', openSession: async id => { opened.push(id); }, command: async value => { commands.push(value); }, translator: () => undefined });
        await workbench.show();
        expect(workbench.visible).toBe(true);
        expect(workbench.projects.length).toBe(2);
        workbench.selectProject('other');
        workbench.searchChanged('second');
        expect(workbench.groups[0].sessions[0].id).toBe('two');
        await workbench.open('two');
        expect(opened).toEqual(['two']);
        expect(workbench.visible).toBe(false);
        await workbench.show();
        await workbench.create();
        expect(commands).toEqual(['/new']);
    }
}
