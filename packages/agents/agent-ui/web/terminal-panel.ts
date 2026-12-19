import { AfterViewInit, Attribute, Component, ElementRef, OnDestroy, ViewChild, noReact, unwrapReactive } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { AGENT_WEB_CONFIG, type AgentWebConfig } from '../web-console/web-config';
import { createAgentWebTranslator, type AgentWebTranslator } from './web-i18n';
import {
    buildAgentWebSshUrl,
    clampTerminalDimension,
    parseAgentWebTerminalControl,
    type AgentWebTerminalControlMessage
} from './terminal-protocol';

interface AgentWebTerminalRuntime {
    host?: HTMLElement;
    terminal?: any;
    fit?: any;
    socket?: WebSocket;
    observer?: any;
    windowResize?: () => void;
    disposables: Array<{ dispose?: () => void }>;
    pendingInput: string[];
    started: boolean;
    starting: boolean;
    destroyed: boolean;
    generation: number;
    cols: number;
    rows: number;
    readyWorkspace: string;
}

const TERMINAL_RUNTIMES = new WeakMap<object, AgentWebTerminalRuntime>();

function terminalRuntime(instance: object): AgentWebTerminalRuntime {
    const raw = unwrapReactive(instance) as object;
    let runtime = TERMINAL_RUNTIMES.get(raw);
    if (!runtime) {
        runtime = {
            disposables: [],
            pendingInput: [],
            started: false,
            starting: false,
            destroyed: false,
            generation: 0,
            cols: 80,
            rows: 24,
            readyWorkspace: ''
        };
        TERMINAL_RUNTIMES.set(raw, runtime);
    }
    return runtime;
}

/**
 * Integrated workbench terminal: a real Web SSH session rendered by xterm.js
 * over the gateway `/ws/ssh` WebSocket, rooted at the session's default project
 * workspace. The gateway owns authentication, workspace validation and the
 * interactive shell bridge.
 */
@Component({
    selector: 'agent-web-terminal',
    template: `
    <section class="agent-web-terminal" [attr.aria-label]="webText('terminal')" data-terminal="web-ssh" [attr.data-connection]="connectionState">
        <div class="agent-web-terminal-host" #terminalHost></div>
        <div class="agent-web-terminal-overlay" v-if="connectionError" role="alert">
            <p class="agent-web-terminal-overlay-title">{{webText('terminalConnectionFailed')}}</p>
            <p class="agent-web-terminal-overlay-detail">{{connectionError}}</p>
            <button type="button" @click="reconnect">{{webText('terminalReconnect')}}</button>
        </div>
        <div class="agent-web-terminal-toolbar">
            <span class="agent-web-terminal-cwd" [attr.title]="workspaceLabel">{{workspaceLabel}}</span>
            <span class="agent-web-terminal-connection {{connectionClass}}">{{connectionLabel}}</span>
            <button type="button" @click="reconnect" [disabled]="connectionState === 'connecting' || connectionState === 'connected'">{{webText('terminalReconnect')}}</button>
        </div>
    </section>
    `
})
export class AgentWebTerminalComponent implements AfterViewInit, OnDestroy {
    @Attribute() sessionId = '';
    @Attribute() workspacePath = '';
    @ViewChild('terminalHost', ElementRef) private terminalHost?: ElementRef;

    connectionState: 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error' = 'idle';
    connectionError = '';

    private readonly translator: AgentWebTranslator;

    constructor(
        @Inject(AGENT_WEB_CONFIG) private readonly config: AgentWebConfig,
        @Optional() private readonly elementRef?: ElementRef
    ) {
        this.translator = createAgentWebTranslator(config.localeState || config.locale);
    }

    webText(key: string, params?: Record<string, unknown>): string {
        return this.translator.text(key, params);
    }

    get connectionClass(): string {
        return `is-${this.connectionState}`;
    }

    get connectionLabel(): string {
        const runtime = terminalRuntime(this);
        switch (this.connectionState) {
            case 'connecting': return this.webText('terminalConnecting');
            case 'connected': return this.webText('terminalConnected');
            case 'disconnected': return this.webText('terminalDisconnected');
            case 'error': return this.webText('terminalConnectionFailed');
            default: return runtime.started ? this.webText('terminalDisconnected') : this.webText('terminalConnecting');
        }
    }

    get workspaceLabel(): string {
        return terminalRuntime(this).readyWorkspace || this.workspacePath || '';
    }

    onAfterViewInit(): void {
        const runtime = terminalRuntime(this);
        runtime.destroyed = false;
        const host = this.resolveHost();
        if (!host) return;
        runtime.host = host;
        (host as any)[noReact] = true;
        this.observeHost(host, runtime);
        this.maybeStart(runtime);
    }

    onDestroy(): void {
        const runtime = terminalRuntime(this);
        runtime.destroyed = true;
        runtime.generation += 1;
        this.closeSocket(runtime);
        try { runtime.observer?.disconnect?.(); } catch { /* host already torn down */ }
        runtime.observer = undefined;
        if (runtime.windowResize) {
            try { runtime.host?.ownerDocument?.defaultView?.removeEventListener('resize', runtime.windowResize); } catch { /* ignore */ }
            runtime.windowResize = undefined;
        }
        for (const disposable of runtime.disposables.splice(0)) {
            try { disposable?.dispose?.(); } catch { /* ignore */ }
        }
        try { runtime.terminal?.dispose?.(); } catch { /* ignore */ }
        runtime.terminal = undefined;
        runtime.fit = undefined;
        terminalRuntime(this);
        TERMINAL_RUNTIMES.delete(unwrapReactive(this) as object);
    }

    reconnect(): void {
        const runtime = terminalRuntime(this);
        if (runtime.starting) return;
        this.connectionError = '';
        if (!runtime.terminal) {
            runtime.started = false;
            runtime.destroyed = false;
            const host = runtime.host || this.resolveHost();
            if (host) {
                runtime.host = host;
                this.observeHost(host, runtime);
            }
            runtime.started = true;
            void this.initialize(runtime);
            return;
        }
        try { runtime.terminal.reset(); } catch { /* ignore */ }
        runtime.readyWorkspace = '';
        this.connect(runtime);
    }

    protected resolveHost(): HTMLElement | undefined {
        const ref = unwrapReactive(this.terminalHost) as { nativeElement?: HTMLElement } | undefined;
        const element = ref?.nativeElement;
        if (element) {
            return unwrapReactive(element) as HTMLElement;
        }
        const direct = unwrapReactive(this.elementRef) as { nativeElement?: HTMLElement } | undefined;
        const root = direct?.nativeElement ? unwrapReactive(direct.nativeElement) as HTMLElement : undefined;
        return root?.querySelector?.('.agent-web-terminal-host') as HTMLElement | null || undefined;
    }

    protected observeHost(host: HTMLElement, runtime: AgentWebTerminalRuntime): void {
        const view = host.ownerDocument?.defaultView as (Window & typeof globalThis) | null | undefined;
        const Observer = (view as { ResizeObserver?: typeof ResizeObserver } | null | undefined)?.ResizeObserver;
        if (Observer && !runtime.observer) {
            const observer = new Observer(() => {
                this.maybeStart(runtime);
                this.fitAndResize(runtime);
            });
            observer.observe(host);
            runtime.observer = observer;
        }
        if (view && !runtime.windowResize) {
            runtime.windowResize = () => {
                this.maybeStart(runtime);
                this.fitAndResize(runtime);
            };
            view.addEventListener('resize', runtime.windowResize);
        }
    }

    protected maybeStart(runtime: AgentWebTerminalRuntime): void {
        if (runtime.destroyed || runtime.started || runtime.starting) return;
        const host = runtime.host;
        if (!host) return;
        const hasObserver = !!runtime.observer;
        if (hasObserver && !this.hasVisibleSize(host)) {
            return;
        }
        runtime.started = true;
        void this.initialize(runtime);
    }

    protected hasVisibleSize(host: HTMLElement): boolean {
        const rect = host.getBoundingClientRect?.();
        if (rect && rect.width > 8 && rect.height > 8) return true;
        return host.clientWidth > 8 && host.clientHeight > 8;
    }

    protected async initialize(runtime: AgentWebTerminalRuntime): Promise<void> {
        if (runtime.destroyed || runtime.terminal) return;
        const host = runtime.host;
        if (!host) return;
        runtime.starting = true;
        try {
            const [{ Terminal }, { FitAddon }] = await Promise.all([
                import('@xterm/xterm'),
                import('@xterm/addon-fit')
            ]);
            if (runtime.destroyed) return;
            const terminal = new Terminal({
                cursorBlink: true,
                convertEol: false,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
                fontSize: 13,
                scrollback: 5000,
                theme: this.resolveTerminalTheme(host)
            });
            const fit = new FitAddon();
            terminal.loadAddon(fit);
            terminal.open(host);
            runtime.terminal = terminal;
            runtime.fit = fit;
            runtime.cols = clampTerminalDimension(terminal.cols, 80, 20, 400);
            runtime.rows = clampTerminalDimension(terminal.rows, 24, 5, 200);
            runtime.disposables.push(terminal.onData((data: string) => this.handleInput(runtime, data)));
            terminal.attachCustomKeyEventHandler((event: KeyboardEvent) => {
                if (event.type !== 'keydown' || event.key !== 'Tab') return true;
                if (event.ctrlKey || event.metaKey || event.altKey) return true;
                event.preventDefault?.();
                this.handleInput(runtime, event.shiftKey ? '\x1b[Z' : '\t');
                return false;
            });
            this.fitAndResize(runtime);
            this.connect(runtime);
        } catch (error) {
            runtime.started = false;
            this.connectionState = 'error';
            this.connectionError = error instanceof Error ? error.message : String(error);
        } finally {
            runtime.starting = false;
        }
    }

    protected resolveTerminalTheme(host: HTMLElement): Record<string, string> {
        const view = host.ownerDocument?.defaultView as (Window & typeof globalThis) | null | undefined;
        let background = '#0b0f14';
        let foreground = '#c9d1d9';
        try {
            const style = view?.getComputedStyle ? view.getComputedStyle(host) : undefined;
            background = String(style?.backgroundColor || '').trim() || background;
            foreground = String(style?.color || '').trim() || foreground;
            if (/rgba?\(0,\s*0,\s*0,\s*0?\)/.test(background)) {
                background = '#0b0f14';
            }
        } catch {
            // Keep the neutral fallback in detached documents.
        }
        return {
            background,
            foreground,
            cursor: foreground,
            cursorAccent: background,
            selectionBackground: 'rgba(96, 165, 250, 0.35)'
        };
    }

    protected connect(runtime: AgentWebTerminalRuntime): void {
        if (runtime.destroyed || !runtime.terminal) return;
        this.closeSocket(runtime);
        if (typeof WebSocket === 'undefined') {
            this.connectionState = 'error';
            this.connectionError = this.webText('terminalSshUnavailable');
            return;
        }
        const url = buildAgentWebSshUrl(this.config, {
            sessionId: this.sessionId,
            workspace: this.workspacePath,
            cols: runtime.cols,
            rows: runtime.rows
        });
        let socket: WebSocket;
        try {
            socket = new WebSocket(url);
        } catch (error) {
            this.connectionState = 'error';
            this.connectionError = error instanceof Error ? error.message : String(error);
            return;
        }
        const generation = ++runtime.generation;
        const current = () => runtime.generation === generation && !runtime.destroyed && runtime.socket === socket;
        runtime.socket = socket;
        socket.binaryType = 'arraybuffer';
        this.connectionState = 'connecting';
        this.connectionError = '';
        socket.onopen = () => {
            if (!current()) return;
            this.connectionState = 'connected';
            this.connectionError = '';
            this.flushPendingInput(runtime, socket);
            this.sendResize(runtime, socket);
            try { runtime.terminal?.focus?.(); } catch { /* ignore */ }
        };
        socket.onmessage = (event: MessageEvent) => {
            if (!current()) return;
            this.handleMessage(runtime, event.data);
        };
        socket.onerror = () => {
            if (!current()) return;
            this.connectionState = 'error';
            this.connectionError = this.webText('terminalConnectionFailed');
        };
        socket.onclose = () => {
            if (!current()) return;
            runtime.socket = undefined;
            if (this.connectionState === 'connected') {
                this.connectionState = 'disconnected';
            } else if (this.connectionState === 'connecting') {
                this.connectionState = 'error';
                this.connectionError = this.webText('terminalConnectionFailed');
            }
        };
    }

    protected handleMessage(runtime: AgentWebTerminalRuntime, data: any): void {
        const terminal = runtime.terminal;
        if (!terminal) return;
        if (typeof data === 'string') {
            const control: AgentWebTerminalControlMessage | undefined = parseAgentWebTerminalControl(data);
            if (control) {
                this.applyControl(runtime, control);
                return;
            }
            terminal.write(data);
            return;
        }
        if (data instanceof ArrayBuffer) {
            terminal.write(new Uint8Array(data));
            return;
        }
        if (ArrayBuffer.isView(data)) {
            terminal.write(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
            return;
        }
        if (typeof Blob !== 'undefined' && data instanceof Blob) {
            void data.arrayBuffer().then(buffer => {
                if (!runtime.destroyed && runtime.terminal) runtime.terminal.write(new Uint8Array(buffer));
            }).catch(() => undefined);
        }
    }

    protected applyControl(runtime: AgentWebTerminalRuntime, control: AgentWebTerminalControlMessage): void {
        if (control.type === 'ready') {
            runtime.readyWorkspace = String(control.workspace || '');
            if (Number.isFinite(Number(control.cols))) runtime.cols = clampTerminalDimension(control.cols, runtime.cols, 20, 400);
            if (Number.isFinite(Number(control.rows))) runtime.rows = clampTerminalDimension(control.rows, runtime.rows, 5, 200);
            return;
        }
        if (control.type === 'exit') {
            runtime.socket = undefined;
            this.connectionState = 'disconnected';
            if (Number(control.code) && Number(control.code) !== 0) {
                this.connectionError = this.webText('terminalExit', { code: Number(control.code) });
            }
            return;
        }
        if (control.type === 'error') {
            runtime.socket = undefined;
            this.connectionState = 'error';
            this.connectionError = String(control.error || this.webText('terminalConnectionFailed'));
        }
    }

    protected handleInput(runtime: AgentWebTerminalRuntime, data: string): void {
        if (!data) return;
        if (this.sendControl(runtime, { type: 'input', data })) return;
        runtime.pendingInput.push(data);
        if (runtime.pendingInput.length > 100) {
            runtime.pendingInput = runtime.pendingInput.slice(-100);
        }
    }

    protected flushPendingInput(runtime: AgentWebTerminalRuntime, socket: WebSocket): void {
        if (!runtime.pendingInput.length) return;
        const data = runtime.pendingInput.join('');
        runtime.pendingInput = [];
        try { socket.send(JSON.stringify({ type: 'input', data })); } catch { /* socket closed */ }
    }

    protected sendControl(runtime: AgentWebTerminalRuntime, payload: Record<string, unknown>): boolean {
        const socket = runtime.socket;
        if (!socket || socket.readyState !== 1) return false;
        try {
            socket.send(JSON.stringify(payload));
            return true;
        } catch {
            return false;
        }
    }

    protected sendResize(runtime: AgentWebTerminalRuntime, socket: WebSocket): void {
        try {
            socket.send(JSON.stringify({ type: 'resize', cols: runtime.cols, rows: runtime.rows }));
        } catch {
            // Socket closed while resizing.
        }
    }

    protected fitAndResize(runtime: AgentWebTerminalRuntime): void {
        if (runtime.destroyed || !runtime.terminal || !runtime.fit || !runtime.host) return;
        if (runtime.observer && !this.hasVisibleSize(runtime.host)) return;
        try {
            runtime.fit.fit();
        } catch {
            return;
        }
        const cols = clampTerminalDimension(runtime.terminal.cols, runtime.cols, 20, 400);
        const rows = clampTerminalDimension(runtime.terminal.rows, runtime.rows, 5, 200);
        if (cols === runtime.cols && rows === runtime.rows) return;
        runtime.cols = cols;
        runtime.rows = rows;
        if (runtime.socket && runtime.socket.readyState === 1) {
            this.sendResize(runtime, runtime.socket);
        }
    }

    protected closeSocket(runtime: AgentWebTerminalRuntime): void {
        runtime.generation += 1;
        const socket = runtime.socket;
        runtime.socket = undefined;
        if (!socket) return;
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        try { socket.close(); } catch { /* ignore */ }
    }
}
