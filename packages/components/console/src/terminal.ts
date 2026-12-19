import {
    applyConsoleTextInputChunk,
    ConsoleTextChunk,
    decodeConsoleTextChunk,
    encodeConsoleBase64Utf8,
    formatConsoleIndexedOptionLabel,
    formatConsoleSelectOptionTableRow,
    resolveConsoleOptionLabelColumnWidth,
    shouldSkipConsoleHistoryEntry
} from './input';
import { Runner, Shutdown } from '@tsdi/core';
import { highlightTerminalCodeLine as highlightCodeLine, TerminalCodeTheme, TerminalCodeHighlightState } from './syntax-highlight';
import { Abstract, Inject, Injectable, Injector, Optional, Provider, token } from '@tsdi/ioc';
import { getDisplayWidth, sliceByDisplayWidth } from './display-width';
import { noReact, RNode, Renderer, AnimationClock, hasPendingDeferredRenderWork, whenDeferredRenderIdle } from '@tsdi/components';
import { ConsoleElement, ConsoleNode } from './console';
import { dispatchDrag, findDragTarget } from './terminal-drag';
import { composePagerViewLines, PagerBox, PagerStatusCopy, ScrollBox } from '@tsdi/components/ui/pager';

const CHAT_COMMANDS = ['/help', '/tools', '/model', '/clear', '/multiline', '/send', '/cancel', '/sessions', '/messages', '/session', '/new', '/approvals', '/approve', '/deny', '/copy', '/quit', '/exit'];

function resolveConsoleHostProcess(): ConsoleProcessGlobal['process'] {
    return (globalThis as ConsoleProcessGlobal).process;
}

function resolveConsoleHostEnv(): Record<string, string | undefined> {
    return resolveConsoleHostProcess()?.env ?? {};
}

const TERMINAL_RENDER_ANSI = {
    reset: '\x1b[0m',
    dim: '\x1b[38;2;110;118;129m',
    bold: '\x1b[1m',
    italic: '\x1b[3m',
    underline: '\x1b[4m',
    strike: '\x1b[9m',
    blue: '\x1b[38;2;121;192;255m',
    blueStrong: '\x1b[1m\x1b[38;2;143;208;255m',
    green: '\x1b[1m\x1b[38;2;126;231;135m',
    amber: '\x1b[38;2;255;184;107m',
    bgSelected: '\x1b[48;2;19;32;43m'
} as const;

const TERMINAL_CODE_THEME: TerminalCodeTheme = {
    keyword: TERMINAL_RENDER_ANSI.blueStrong,
    string: TERMINAL_RENDER_ANSI.green,
    number: TERMINAL_RENDER_ANSI.amber,
    comment: TERMINAL_RENDER_ANSI.dim,
    property: TERMINAL_RENDER_ANSI.blue,
    type: TERMINAL_RENDER_ANSI.blueStrong,
    constant: TERMINAL_RENDER_ANSI.amber,
    variable: TERMINAL_RENDER_ANSI.amber,
    tag: TERMINAL_RENDER_ANSI.blueStrong,
    attribute: TERMINAL_RENDER_ANSI.blue,
    function: TERMINAL_RENDER_ANSI.blueStrong
};

export const DEFAULT_TERMINAL_APP_TITLE = 'TSDI Agent';
export const DEFAULT_TERMINAL_COLUMNS = 100;
export const DEFAULT_TERMINAL_ROWS = 24;
export const MIN_TERMINAL_COLUMNS = 24;
export const MIN_TERMINAL_ROWS = 16;
export const MIN_TERMINAL_CONTENT_WIDTH = 8;
export const DEFAULT_CONSOLE_SELECT_VISIBLE_OPTIONS = 12;
export const DEFAULT_CONSOLE_SELECT_DETAIL_VISIBLE_LINES = 6;
export const DEFAULT_CONSOLE_SELECT_HINT = '1-9 select   up/down move   enter confirm   q cancel';
export const DEFAULT_CONSOLE_SELECT_CLOSE_HINT = 'up/down move   enter close   q close';
/**
 * Host-declared blank rows under the composer footer (the agent console keeps
 * one so the meta line is not glued to the terminal's bottom edge, matching the
 * web console's page margin). Generic surfaces default to none.
 */
const DEFAULT_FOOTER_BOTTOM_MARGIN_ROWS = 0;

export interface SelectMenuOption {
    label: string;
    value: string;
    description?: string;
    detail?: string;
}

export interface SelectMenuMouseEvent {
    button: number;
    x: number;
    y: number;
    release: boolean;
}

export interface TerminalClickTarget {
    node: ConsoleNode;
    x: number;
    y: number;
    width: number;
    height: number;
    /**
     * Why the node is hit-testable. A `pointer` target owns an explicit click
     * handler and must win over a `focus` target, so a focusable container cannot
     * shadow the clickable children rendered inside it.
     */
    interactive?: 'pointer' | 'focus';
    /**
     * Whether the pointer may highlight this target on hover. Plain focusable
     * containers (composer inputs) and rows without an expand/collapse action
     * opt out so hovering them stays silent; defaults to true for pointer
     * targets.
     */
    hoverable?: boolean;
    /**
     * Zero-based option index for a rendered `<select>` row. A click on that
     * row dispatches `select-option` (with this index) instead of the generic
     * `click`, so the menu can select the clicked row in terminals where the
     * native dropdown does not exist.
     */
    optionIndex?: number;
}

export interface TerminalToolRunItem {
    name: string;
    status: 'running' | 'success' | 'error';
    durationMs?: number;
    message: string;
    updatedAt?: number;
}

export interface TerminalActivityItem {
    kind: 'turn' | 'tool' | 'model' | 'error';
    message: string;
    createdAt?: number;
}

export interface MentionContextOptions {
    workspace: string;
    sessionId: string;
    provider: string;
    model: string;
    tools?: Array<{ name: string; toolset?: string; active?: boolean }>;
}

export interface SuggestionItem {
    group: 'Commands' | 'Mentions' | 'Hints';
    label: string;
    value: string;
}

export interface SuggestionState {
    items: SuggestionItem[];
    selectedIndex: number;
}

export interface TerminalDraftState {
    value: string;
    cursor: number;
}

export interface TerminalChatScreenOptions {
    appTitle?: string;
    headerLine: string;
    subHeaderLine: string;
    conversationLines: string[];
    promptQuestion?: string;
    notice?: string;
    latestActivity?: string;
    latestToolRun?: string;
    focusedTool?: string;
    toolsSummary?: string;
    workingTitle?: string;
    workingLines: string[];
    inputLines: string[];
    selectLines: string[];
    statusTitle?: string;
    statusLines: string[];
}

export interface TerminalChatScreenLayout {
    lines: string[];
    contextLines: string[];
    selectMenuScreenRow: number;
}

export interface TerminalPrimaryScreenOptions {
    state?: TerminalPrimaryRenderState;
    topLines?: string[];
    topSections?: TerminalPrimaryScreenSection[];
    transcriptBlocks: string[][];
    footerSections?: TerminalPrimaryScreenSection[];
    height?: number;
    scrollOffset?: number;
    anchorBlockIndex?: number;
    minContextRows?: number;
    overflowLine?: string;
}

export interface TerminalPrimaryScreenSection {
    id?: string;
    lines: string[];
    regions?: TerminalRenderRegion[];
    cursorTargets?: TerminalCursorTarget[];
}

export interface TerminalPrimaryScreenSectionSource {
    id?: string;
    lines?: string[];
    regions?: TerminalRenderRegion[];
    cursorTargets?: TerminalCursorTarget[];
    cursorTarget?: TerminalCursorTarget;
}

export interface TerminalPrimaryScreenLayout {
    lines: string[];
    regions: TerminalRenderRegion[];
    cursorTargets: TerminalCursorTarget[];
    visibleTranscriptLines: string[];
    visibleBottomLines: string[];
    inputStartRow: number;
    transcriptStartRow: number;
    transcriptVisibleRows: number;
    transcriptTotalRows: number;
    transcriptMaxScrollOffset: number;
}

export interface TerminalRenderRegion {
    id: string;
    startRow: number;
    endRow: number;
}

export interface TerminalPrimaryRenderOptions {
    state?: TerminalPrimaryRenderState;
    lines: string[];
    regions?: TerminalRenderRegion[];
    width: number;
    stablePrefixRows?: number;
    cursorRow?: number;
    cursorTarget?: TerminalCursorTarget;
    cursorMode?: 'prompt' | 'bottom';
    placeCursor?: boolean;
    /** Rows whose painted content is an overlay band; rewrite only these columns. */
    rowBands?: Map<number, { start: number; end: number }>;
}

export interface TerminalPrimaryRenderState {
    renderKey: string;
    paintedLines: string[];
    paintedWidth: number;
    stablePrefixRows: number;
    cursorRow: number;
    cursorTarget?: TerminalCursorTarget;
    terminalRow: number;
    cursorMode: 'prompt' | 'bottom';
    regions: TerminalRenderRegion[];
}

export interface TerminalPrimaryRenderResult {
    output: string;
    fittedLines: string[];
    cursorRow: number;
    terminalRow: number;
    changed: boolean;
    state: TerminalPrimaryRenderState;
}

export interface TuiTerminalSurfaceRenderer {
    renderToTuiLayout(node: RNode | RNode[], options?: { width?: number; dirty?: ConsoleNode }): {
        sidePanel?: { width: number; lines: string[] };
        lines: string[];
        cursorTargets?: TerminalCursorTarget[];
        regions?: TerminalRenderRegion[];
        clickTargets?: TerminalClickTarget[];
    };
    /** CSS-resolved hover styles for the element under the pointer. */
    resolveHoverStyle?(element: ConsoleElement): Record<string, string>;
    /** Colour declared only by the element's `:hover` rules (empty if none). */
    resolveHoverColor?(element: ConsoleElement): string;
    /** Whether CSS animations still need clock ticks. */
    hasRunningAnimations?(): boolean;
}

export interface TuiTerminalSurfaceOptions {
    renderer: TuiTerminalSurfaceRenderer;
    output?: ConsoleTerminalOutputLike;
    root?: RNode | RNode[];
    width?: number | (() => number);
    height?: number | (() => number);
    scrollRegionId?: string;
    footerRegionId?: string;
    /** Blank rows kept under the footer so a composer meta line is not glued to the terminal edge. Defaults to 0. */
    footerBottomMargin?: number | (() => number);
    placeCursor?: boolean | (() => boolean);
    cursorMode?: 'prompt' | 'bottom' | (() => 'prompt' | 'bottom');
    nativeScrollback?: boolean | (() => boolean);
    /** Whether the surface may keep its own transcript scroll region. Defaults to true; set false when the app owns history scrolling. */
    scrollViewport?: boolean | (() => boolean);
    stickyScroll?: boolean;
    stickyStart?: 'top' | 'bottom';
    stablePrefixRows?: number | ((lines: string[]) => number);
    stableRegionId?: string | string[];
    scheduler?: (task: () => void) => void;
    /** How long (ms) after a mouse-selection handoff before the surface reclaims mouse tracking automatically. Defaults to `TUI_MOUSE_HANDOFF_RECLAIM_MS`. */
    mouseHandoffReclaimMs?: number;
    /** Whether mouse tracking sequences may be written at all. Defaults to true; the runtime passes the lifecycle's `shouldEnableTerminalMouseTracking` value down. */
    mouseTrackingEnabled?: boolean;
    /** Touch-friendly pointer mode: vertical drags scroll the transcript; taps still click. */
    touchMode?: boolean | (() => boolean);
    /** Shared lifecycle clock for hover fades; without it hover highlight is applied instantly. */
    animationClock?: AnimationClock;
    /** Called after a text selection is copied, so hosts can show a toast. */
    onTextCopied?: (text: string) => void;
    /** The user reached the oldest rendered transcript row (load an older page). */
    onViewportTop?: () => void;
    /**
     * Localized label for the floating "back to latest" affordance shown while
     * the user has scrolled the viewport up. Return `undefined` to hide it.
     */
    viewportNotice?: () => string | undefined;
    /** The user activated the floating affordance; following resumed. */
    onViewportResume?: () => void;
    /** A primary click landed outside the open overlay (menu/dialog). */
    onBackgroundClick?: () => void;
}

export interface ConsoleTerminalInputLike {
    isTTY?: boolean;
    readable?: boolean;
    on(event: 'data', listener: (chunk: ConsoleTextChunk) => void): void;
    off?(event: 'data', listener: (chunk: ConsoleTextChunk) => void): void;
    removeListener?(event: 'data', listener: (chunk: ConsoleTextChunk) => void): void;
    read?(): ConsoleTextChunk | null;
    resume?(): void;
    pause?(): void;
    setRawMode?(enabled: boolean): void;
}

export interface ConsoleTerminalInputControllerOptions {
    input?: ConsoleTerminalInputLike;
    decoder?: TerminalInputSequenceDecoder;
    onChunk: (
        decoded: TerminalInputSequenceResult,
        chunk: ConsoleTextChunk
    ) => void | Promise<void>;
}

interface ConsoleProcessGlobal {
    process?: {
        env?: Record<string, string | undefined>;
        stdin?: ConsoleTerminalInputLike;
        stdout?: ConsoleTerminalOutputLike;
    };
}

export interface ConsoleTerminalOutputLike extends TerminalSizeLike {
    isTTY?: boolean;
    write(value: string): void;
    on?(event: string, listener: () => void): void;
    off?(event: string, listener: () => void): void;
}

const EMPTY_TERMINAL_INPUT: ConsoleTerminalInputLike = {
    on: () => undefined
};

@Abstract()
export abstract class ConsoleTerminalInputLifecycle {
    abstract start(): void;
    abstract stop(): void;
}

@Abstract()
export abstract class ConsoleTerminalInputHandler {
    abstract handleTerminalInput(
        decoded: TerminalInputSequenceResult,
        chunk: ConsoleTextChunk
    ): void | Promise<void>;
}

@Abstract()
export abstract class ConsoleTerminalSurfaceLifecycle {
    abstract getTerminalRoot(): RNode | RNode[] | undefined;
    shouldEnableTerminalMouseTracking?(): boolean;
    shouldUseTouchMode?(): boolean;
    shouldPlaceTerminalCursor?(): boolean;
    resolveTerminalCursorMode?(): 'prompt' | 'bottom';
    resolveTerminalCursorStyle?(): 'block' | 'underline' | 'bar';
    shouldBlinkTerminalCursor?(): boolean;
    shouldUseNativeScrollback?(): boolean;
    shouldUseAlternateScreen?(): boolean;
    shouldScrollViewport?(): boolean;
    resolveConsoleLayout?(): ConsoleTranscriptLayoutMode | undefined;
    /** Blank rows kept under the composer footer (web console page margin). */
    resolveTerminalFooterBottomMargin?(): number;
    /** Host toast hook after the user copies an app-managed text selection. */
    onTerminalTextCopied?(text: string): void;
    /** The viewport reached its oldest row; hosts may load an older transcript page. */
    onTerminalViewportTop?(): void;
    /** Localized label for the floating "back to latest" affordance (TUI viewport). */
    resolveViewportNotice?(): string | undefined;
    /** The user resumed following the latest row via the floating affordance. */
    onTerminalViewportResume?(): void;
    /** A primary click landed outside the open overlay; dismiss non-blocking chrome. */
    onTerminalBackgroundClick?(): void;
    /**
     * Show a desktop notification through the terminal (OSC 9). Terminals that
     * do not implement OSC 9 simply ignore the sequence; hosts never need to
     * know which emulator is running.
     */
    notifyTerminal?(title: string, body: string): void;
    /** Ring the terminal bell for hosts that enable attention sounds. */
    ringTerminalBell?(): void;
}

/**
 * Build an OSC 9 terminal notification. Control bytes are stripped so a model
 * or tool name can never inject extra escape sequences into the terminal.
 */
export function formatConsoleTerminalNotification(title: string, body: string): string {
    const clean = (value: unknown): string => String(value ?? '')
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const titleText = clean(title).slice(0, 80);
    const bodyText = clean(body).slice(0, 240);
    const text = bodyText ? `${titleText}: ${bodyText}` : titleText;
    return `\u001b]9;${text || 'TSDI Agent'}\u0007`;
}

export type ConsoleTranscriptLayoutMode = 'scrollback' | 'viewport';

export interface ConsoleTranscriptLayoutFlags {
    nativeScrollback: boolean;
    scrollViewport: boolean;
    alternateScreen: boolean;
}

export function resolveConsoleTranscriptLayoutFlags(
    mode: ConsoleTranscriptLayoutMode | undefined,
    lifecycle: ConsoleTerminalSurfaceLifecycle
): ConsoleTranscriptLayoutFlags {
    if (!mode) {
        return {
            nativeScrollback: lifecycle.shouldUseNativeScrollback?.() === true,
            scrollViewport: lifecycle.shouldScrollViewport?.() !== false,
            alternateScreen: lifecycle.shouldUseAlternateScreen?.() === true
        };
    }
    const scrollback = mode === 'scrollback' || (mode as string) === 'stream';
    return { nativeScrollback: scrollback, scrollViewport: !scrollback, alternateScreen: !scrollback };
}

@Abstract()
export abstract class ConsoleTerminalSurfaceAccessor {
    [noReact] = true;
    stopTerminal?(): void;
    /** Re-evaluate the transcript layout (fullscreen vs native scrollback) and repaint. */
    restartRendering?(): void;
    /** Drop cached panel layouts and repaint (tab restore changed state outside a dirty origin). */
    invalidateRenderCache?(): void;
    abstract getLastRenderedLines(): string[];
    /** Identity of the current surface; changes when rendering is restarted. */
    getRenderedFrameSurface?(): object | undefined;
    /** Monotonic revision of normal frames rendered by this surface. */
    getRenderedFrameRevision?(): number;
    abstract getLastRenderedText(stripAnsi: (value: string) => string): string;
    abstract getClickTargets(): TerminalClickTarget[];
    abstract getTerminalRootStartRow(): number;
    abstract dispatchClickAt(node?: ConsoleNode, optionIndex?: number): boolean;
    abstract dispatchMouse?(mouse: SelectMenuMouseEvent): boolean;
    dispatchKey?(_event: { key: string; [name: string]: unknown }): boolean { return false; }
    scrollViewport?(_deltaRows: number): boolean { return false; }
    /** Scroll so that `row` (0-based rendered row) becomes the viewport top. */
    scrollViewportToRow?(_row: number): boolean { return false; }
    scrollViewportToEdge?(_edge: 'start' | 'end'): boolean { return false; }
    queueViewportOffset?(_offsetRows: number): void { return undefined; }
    /** Mark the next frame as a prepend so the visible history row is preserved. */
    notifyViewportPrepend?(): void { return undefined; }
    /** Paint a previously rendered session frame immediately (tab hide/show). */
    paintCachedFrame?(_lines: string[]): boolean { return false; }
    isViewportFollowing?(): boolean | undefined { return undefined; }
    abstract notifyNonMouseInput?(options?: { keepSelection?: boolean }): boolean;
    abstract writeTerminalClipboardText(text: string): boolean;
    abstract writeRawTerminalData?(text: string): boolean;
    abstract resetTerminalRenderState?(): boolean;
    abstract getTerminalSize?(): { cols: number; rows: number };
    getTerminalViewportRows?(): number { return 0; }
    /** Coalesce intermediate renders (e.g. a session switch) into one final frame. */
    beginRenderBatch?(): void;
    endRenderBatch?(): void;
    subscribeToSurfaceResize?(_listener: () => void): () => void { return () => undefined; }
}

export class ConsoleTerminalInputController {
    protected readonly input: ConsoleTerminalInputLike;
    protected readonly decoder: TerminalInputSequenceDecoder;
    protected started = false;
    protected resumed = false;
    protected dataHandler?: (chunk: ConsoleTextChunk) => void;
    protected escapeTimer?: ReturnType<typeof setTimeout>;
    protected inputDispatchTail: Promise<void> = Promise.resolve();
    protected inputDispatchPending = false;

    /** Bare Escape must wait briefly in case it starts an ANSI control sequence. */
    protected static readonly ESCAPE_SEQUENCE_WAIT_MS = 25;

    constructor(protected options: ConsoleTerminalInputControllerOptions) {
        this.input = options.input
            || resolveConsoleHostProcess()?.stdin
            || EMPTY_TERMINAL_INPUT;
        this.decoder = options.decoder || new TerminalInputSequenceDecoder();
    }

    start(): void {
        if (this.started || !this.input?.on) {
            return;
        }
        this.started = true;
        this.dataHandler = (chunk: ConsoleTextChunk) => {
            this.clearPendingEscapeTimer();
            const text = decodeConsoleTextChunk(chunk);
            if (this.decoder.hasPendingEscape() && !/^[\[O]/.test(text)) {
                this.dispatch(this.decoder.flushPendingEscape(), '\u001b');
            }
            for (const decoded of this.decoder.decodeAll(chunk)) {
                this.dispatch(decoded, chunk);
            }
            if (this.decoder.hasPendingEscape()) {
                this.escapeTimer = setTimeout(() => {
                    this.escapeTimer = undefined;
                    this.dispatch(this.decoder.flushPendingEscape(), '\u001b');
                }, ConsoleTerminalInputController.ESCAPE_SEQUENCE_WAIT_MS);
            }
        };
        this.input.on('data', this.dataHandler);
        this.input.setRawMode?.(true);
        this.input.resume?.();
        this.resumed = true;
    }

    stop(): void {
        if (!this.started) {
            return;
        }
        this.started = false;
        this.clearPendingEscapeTimer();
        if (this.dataHandler) {
            if (this.input.off) {
                this.input.off('data', this.dataHandler);
            } else {
                this.input.removeListener?.('data', this.dataHandler);
            }
            this.dataHandler = undefined;
        }
        this.input.setRawMode?.(false);
        if (this.resumed) {
            this.input.pause?.();
            this.resumed = false;
        }
        this.decoder.reset();
    }

    protected dispatch(decoded: TerminalInputSequenceResult | undefined, chunk: ConsoleTextChunk): void {
        if (!decoded) {
            return;
        }
        if (this.inputDispatchPending) {
            this.setInputDispatchTail(this.inputDispatchTail.then(() => this.dispatchNow(decoded, chunk)));
            return;
        }
        const result = this.options.onChunk(decoded, chunk);
        if (result && typeof (result as Promise<void>).catch === 'function') {
            this.setInputDispatchTail(Promise.resolve(result));
        }
    }

    protected async dispatchNow(decoded: TerminalInputSequenceResult, chunk: ConsoleTextChunk): Promise<void> {
        if (decoded.controlKey === 'pageup' || decoded.controlKey === 'pagedown') {
            const delta = decoded.controlKey === 'pageup' ? -1 : 1;
            const surface = (this as any).surface;
            if (surface?.scrollViewport?.(delta)) {
                return;
            }
        }
        const result = this.options.onChunk(decoded, chunk);
        if (result && typeof (result as Promise<void>).catch === 'function') {
            await Promise.resolve(result).catch(() => undefined);
        }
    }

    protected clearPendingEscapeTimer(): void {
        if (this.escapeTimer) {
            clearTimeout(this.escapeTimer);
            this.escapeTimer = undefined;
        }
    }

    protected setInputDispatchTail(task: Promise<void>): void {
        this.inputDispatchPending = true;
        const tail = task.catch(() => undefined);
        this.inputDispatchTail = tail;
        void tail.then(() => {
            if (this.inputDispatchTail === tail) {
                this.inputDispatchPending = false;
            }
        });
    }
}

@Injectable()
export class ConsoleTerminalInputLifecycleService extends ConsoleTerminalInputLifecycle {
    protected readonly controller: ConsoleTerminalInputController;

    constructor(
        private injector: Injector
    ) {
        super();
        this.controller = new ConsoleTerminalInputController({
            onChunk: (decoded, chunk) => {
                if (this.injector.destroyed) {
                    return;
                }
                return this.injector.get(ConsoleTerminalInputHandler, null)?.handleTerminalInput?.(decoded, chunk);
            }
        });
    }

    start(): void {
        if (!this.injector.get(ConsoleTerminalInputHandler, null)) {
            return;
        }
        this.controller.start();
    }

    stop(): void {
        this.controller.stop();
    }
}

@Injectable()
export class ConsoleTerminalSurfaceLifecycleService extends ConsoleTerminalSurfaceAccessor {
    protected surface: TuiTerminalSurface | null = null;
    protected root?: RNode | RNode[];
    protected mouseTrackingEnabled = true;
    protected readonly output = resolveConsoleHostProcess()?.stdout;
    protected useAlternateScreen = false;
    protected surfaceLayout?: ConsoleTranscriptLayoutFlags;
    protected rendering = false;
    protected attachTimer?: ReturnType<typeof setTimeout>;
    protected readonly surfaceResizeListeners = new Set<() => void>();
    protected surfaceResizeBound = false;
    protected readonly handleSurfaceResize = (): void => {
        this.surface?.requestRender();
        Promise.resolve().then(() => {
            if (this.surfaceResizeListeners.size === 0) {
                return;
            }
            Array.from(this.surfaceResizeListeners).forEach(listener => listener());
        });
    };

    constructor(
        private injector: Injector,
        @Optional() private inputLifecycle?: ConsoleTerminalInputLifecycleService
    ) {
        super();
    }

    stopTerminal(): void {
        this.stopRendering();
        this.inputLifecycle?.stop();
    }

    invalidateRenderCache(): void {
        this.surface?.invalidateRenderCache();
    }

    startRendering(): void {
        const lifecycle = this.injector.get(ConsoleTerminalSurfaceLifecycle, null);
        if (!lifecycle) {
            return;
        }
        this.mouseTrackingEnabled = lifecycle.shouldEnableTerminalMouseTracking?.() !== false;
        const layout = resolveConsoleTranscriptLayoutFlags(lifecycle.resolveConsoleLayout?.(), lifecycle);
        this.surfaceLayout = layout;
        this.useAlternateScreen = shouldUseAlternateScreen(
            resolveConsoleHostEnv(),
            layout.alternateScreen
        );
        this.prepare();
        this.attach();
        this.rendering = true;
    }

    stopRendering(): void {
        if (!this.rendering) {
            return;
        }
        this.rendering = false;
        this.cleanup({
            preserveScreen: true,
            retainedLines: this.useAlternateScreen ? [] : (this.surface?.lastRenderedLines || [])
        });
    }

    /**
     * Re-evaluate the transcript layout after a runtime mode switch: leaves or
     * enters the alternate screen and repaints the transcript from scratch.
     * Surface resize listeners survive the restart (the app subscribes once).
     */
    restartRendering(): void {
        if (!this.rendering) {
            return;
        }
        const listeners = Array.from(this.surfaceResizeListeners);
        this.stopRendering();
        this.startRendering();
        if (listeners.length === 0) {
            return;
        }
        listeners.forEach(listener => this.surfaceResizeListeners.add(listener));
        if (!this.surfaceResizeBound && this.output?.on) {
            this.output.on('resize', this.handleSurfaceResize);
            this.surfaceResizeBound = true;
        }
    }

    getLastRenderedLines(): string[] {
        return this.surface?.lastRenderedLines || [];
    }

    getRenderedFrameSurface(): object | undefined { return this.surface ?? undefined; }

    getRenderedFrameRevision(): number { return this.surface?.renderedFrameRevision ?? 0; }

    getLastRenderedText(stripAnsiValue: (value: string) => string): string {
        return this.getLastRenderedLines().map(line => stripAnsiValue(line).trimEnd()).join('\n');
    }

    getClickTargets(): TerminalClickTarget[] {
        return this.surface?.clickTargets || [];
    }

    getTerminalRootStartRow(): number {
        return this.surface?.getTerminalRootStartRow() ?? 0;
    }

    dispatchClickAt(node?: ConsoleNode, optionIndex?: number): boolean {
        return this.surface?.dispatchClickAt(node, optionIndex) ?? false;
    }

    dispatchMouse?(mouse: SelectMenuMouseEvent): boolean {
        return this.surface?.dispatchMouse(mouse) ?? false;
    }

    dispatchKey?(event: { key: string; [name: string]: unknown }): boolean {
        return this.surface?.dispatchKey(event) ?? false;
    }

    /**
     * Emit an OSC 9 desktop notification. Only real terminals get the sequence:
     * piped stdout / CI logs would otherwise collect escape noise.
     */
    notifyTerminal(title: string, body: string): void {
        const output = this.output;
        if (!output?.isTTY || typeof output.write !== 'function') {
            return;
        }
        try {
            output.write(formatConsoleTerminalNotification(title, body));
        } catch {
            // A closed pty must never break the render/attention path.
        }
    }

    ringTerminalBell(): void {
        const output = this.output;
        if (!output?.isTTY || typeof output.write !== 'function') {
            return;
        }
        try {
            output.write('\u0007');
        } catch {
            // Ignore closed terminals.
        }
    }

    scrollViewport?(deltaRows: number): boolean {
        return this.surface?.scrollViewport(deltaRows) ?? false;
    }

    scrollViewportToRow?(row: number): boolean {
        return this.surface?.scrollViewportToRow(row) ?? false;
    }

    scrollViewportToEdge?(edge: 'start' | 'end'): boolean {
        return this.surface?.scrollViewportToEdge(edge) ?? false;
    }

    /** Restore a transcript scroll offset measured from the latest row. */
    scrollViewportToOffset?(offsetRows: number): boolean {
        return this.surface?.scrollViewportToOffset(offsetRows) ?? false;
    }

    /** Queue a transcript offset for the next layout (tab switch transaction). */
    queueViewportOffset?(offsetRows: number): void {
        this.surface?.queueViewportOffset(offsetRows);
    }

    /** Queue an absolute transcript row for the next layout (virtual window reveal). */
    queueViewportRow?(row: number): void {
        this.surface?.queueViewportRow(row);
    }

    notifyViewportPrepend?(): void {
        this.surface?.notifyViewportPrepend();
    }

    paintCachedFrame?(lines: string[]): boolean {
        return this.surface?.paintCachedFrame(lines) ?? false;
    }

    getViewportScrollOffset?(): number {
        return this.surface?.viewportScrollOffset ?? 0;
    }

    isViewportFollowing?(): boolean | undefined {
        return this.surface?.viewportFollowing;
    }


    openPagerFromLastRender?(query?: string, statusCopy?: PagerStatusCopy): boolean {
        return this.surface?.openPagerFromLastRender(query, statusCopy) ?? false;
    }

    closePager?(): boolean {
        if (!this.surface?.pagerOpen) {
            return false;
        }
        this.surface.closePager();
        return true;
    }

    isPagerOpen?(): boolean {
        return this.surface?.pagerOpen === true;
    }

    pagerHandleKey?(key: 'up' | 'down' | 'pageup' | 'pagedown' | 'home' | 'end'): boolean {
        return this.surface?.pagerHandleKey(key) ?? false;
    }

    pagerSearch?(query: string, options?: { caseSensitive?: boolean }): number {
        return this.surface?.pagerSearch(query, options) ?? 0;
    }

    pagerScroll?(deltaRows: number): boolean {
        return this.surface?.pagerScroll(deltaRows) ?? false;
    }

    pagerWheel?(direction: 'up' | 'down'): boolean {
        return this.surface?.pagerWheel(direction) ?? false;
    }

    pagerTypeChar?(char: string): number {
        return this.surface?.pagerTypeChar(char) ?? 0;
    }

    pagerBackspace?(): number {
        return this.surface?.pagerBackspace() ?? 0;
    }

    notifyNonMouseInput?(options?: { keepSelection?: boolean }): boolean {
        return this.surface?.notifyNonMouseInput(options) ?? false;
    }

    writeTerminalClipboardText(text: string): boolean {
        if (!text || !this.output?.isTTY || typeof this.output.write !== 'function') {
            return false;
        }
        this.output.write(buildOsc52ClipboardSequence(text));
        return true;
    }

    writeRawTerminalData(text: string): boolean {
        if (!text || !this.output?.isTTY || typeof this.output.write !== 'function') {
            return false;
        }
        this.output.write(text);
        return true;
    }

    resetTerminalRenderState(): boolean {
        if (!this.surface) {
            return false;
        }
        this.surface.destroy();
        this.surface = null;
        this.attach();
        return true;
    }

    getTerminalSize(): { cols: number; rows: number } {
        const size = resolveTerminalSize(this.output || {});
        return { cols: size.columns, rows: size.rows };
    }

    getTerminalViewportRows?(): number {
        return this.surface?.viewportAvailableRows ?? 0;
    }

    beginRenderBatch(): void {
        this.surface?.beginRenderBatch();
    }

    endRenderBatch(): void {
        this.surface?.endRenderBatch();
    }

    subscribeToSurfaceResize?(listener: () => void): () => void {
        this.surfaceResizeListeners.add(listener);
        if (!this.surfaceResizeBound && this.output?.on) {
            this.output.on('resize', this.handleSurfaceResize);
            this.surfaceResizeBound = true;
        }
        return () => {
            this.surfaceResizeListeners.delete(listener);
            if (this.surfaceResizeBound && this.surfaceResizeListeners.size === 0 && this.output?.off) {
                this.output.off('resize', this.handleSurfaceResize);
                this.surfaceResizeBound = false;
            }
        };
    }

    protected prepare(): void {
        if (!this.output?.isTTY) {
            return;
        }
        if (this.useAlternateScreen) {
            this.output.write('\x1b[?1049h');
        }
        if (this.mouseTrackingEnabled) {
            this.output.write(TERMINAL_ENABLE_MOUSE_TRACKING_SEQUENCE);
        }
        // Clear the viewport for the TUI without deleting the user's terminal
        // scrollback. ESC[3J would erase shell output from before startup.
        this.output.write(buildClearScreenSequence(false));
        // Enable bracketed paste so multi-line pastes arrive wrapped and are
        // inserted verbatim rather than treated as submit key presses.
        this.output.write(TERMINAL_ENABLE_BRACKETED_PASTE_SEQUENCE);
    }

    protected attach(): void {
        const lifecycle = this.injector.get(ConsoleTerminalSurfaceLifecycle, null);
        if (!lifecycle) {
            return;
        }
        const root = lifecycle?.getTerminalRoot?.();
        if (!root) {
            this.scheduleAttachRetry();
            return;
        }
        const renderer = this.injector.get(Renderer, null) as TuiTerminalSurfaceRenderer | null;
        if (!renderer || typeof renderer.renderToTuiLayout !== 'function') {
            return;
        }
        this.root = root;
        if (this.output?.isTTY) {
            this.output.write(buildTerminalCursorStyleSequence(
                lifecycle.resolveTerminalCursorStyle?.() || 'block',
                lifecycle.shouldBlinkTerminalCursor?.() !== false
            ));
        }
        this.surface?.destroy();
        this.surface = new TuiTerminalSurface({
            renderer,
            root,
            width: () => resolveTerminalSize(this.output || {}).columns,
            height: () => resolveTerminalSize(this.output || {}).rows,
            output: this.output,
            placeCursor: () => lifecycle?.shouldPlaceTerminalCursor?.() ?? false,
            cursorMode: () => lifecycle?.resolveTerminalCursorMode?.() ?? 'prompt',
            nativeScrollback: () => this.surfaceLayout ? this.surfaceLayout.nativeScrollback : lifecycle?.shouldUseNativeScrollback?.() === true,
            scrollViewport: () => this.surfaceLayout ? this.surfaceLayout.scrollViewport : lifecycle?.shouldScrollViewport?.() !== false,
            mouseTrackingEnabled: this.mouseTrackingEnabled,
            touchMode: () => lifecycle.shouldUseTouchMode?.() === true,
            footerBottomMargin: () => lifecycle?.resolveTerminalFooterBottomMargin?.() ?? 0,
            animationClock: this.injector.get(AnimationClock, null) || undefined,
            onTextCopied: text => lifecycle.onTerminalTextCopied?.(text),
            onViewportTop: () => lifecycle.onTerminalViewportTop?.(),
            viewportNotice: () => lifecycle.resolveViewportNotice?.(),
            onViewportResume: () => lifecycle.onTerminalViewportResume?.(),
            onBackgroundClick: () => lifecycle.onTerminalBackgroundClick?.()
        });
        this.surface.render();
    }

    protected cleanup(options: { preserveScreen?: boolean; clearScrollback?: boolean; retainedLines?: string[] } = {}): void {
        if (this.attachTimer) {
            clearTimeout(this.attachTimer);
            this.attachTimer = undefined;
        }
        if (this.surfaceResizeBound && this.output?.off) {
            this.output.off('resize', this.handleSurfaceResize);
        }
        this.surfaceResizeBound = false;
        this.surfaceResizeListeners.clear();
        if (this.output?.isTTY) {
            this.output.write('\x1b[0 q');
            this.output.write(TERMINAL_DISABLE_MOUSE_TRACKING_SEQUENCE);
            this.output.write(TERMINAL_DISABLE_BRACKETED_PASTE_SEQUENCE);
            this.output.write(buildTerminalCleanupSequence({
                reset: '\x1b[0m',
                alternateScreen: this.useAlternateScreen,
                preserveScreen: options.preserveScreen,
                clearScrollback: options.clearScrollback,
                retainedLines: options.retainedLines,
                paintedLineCount: this.surface?.lastRenderedLines.length || 0,
                terminalRows: this.output.rows || 0,
                currentRow: !this.useAlternateScreen && options.preserveScreen
                    ? this.surface?.lastTerminalRow || 0
                    : undefined
            }));
        }
        this.surface?.destroy();
        this.surface = null;
        this.root = undefined;
    }

    protected scheduleAttachRetry(): void {
        if (this.attachTimer) {
            return;
        }
        this.attachTimer = setTimeout(() => {
            this.attachTimer = undefined;
            this.attach();
        }, 10);
        this.attachTimer.unref?.();
    }
}

@Injectable()
export class ConsoleTerminalApplicationLifecycleService {
    constructor(
        private input: ConsoleTerminalInputLifecycleService,
        private surface: ConsoleTerminalSurfaceLifecycleService
    ) {
    }

    @Runner()
    start(): void {
        this.input.start();
        this.surface.startRendering();
    }

    @Shutdown()
    stop(): void {
        this.surface.stopRendering();
        this.input.stop();
    }

    onDestroy(): void {
        this.stop();
    }
}

export function provideConsoleTerminalLifecycle(): Provider[] {
    return [
        ConsoleTerminalInputLifecycleService,
        ConsoleTerminalSurfaceLifecycleService,
        ConsoleTerminalApplicationLifecycleService,
        { provide: ConsoleTerminalSurfaceAccessor, useExisting: ConsoleTerminalSurfaceLifecycleService }
    ];
}

/** Strip ANSI escape sequences so pager find/highlight operate on visible text. */
function stripTerminalAnsi(value: string): string {
    return String(value ?? '').replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '');
}

const ANSI_SGR = /^\x1b\[[0-9;]*m/;

/** Nth display-column range occupied by non-space glyphs across styled lines. */
function resolveStyledColumnBounds(lines: string[]): { start: number; end: number } | undefined {
    let start = Number.POSITIVE_INFINITY;
    let end = 0;
    for (const line of lines) {
        let column = 0;
        let background = false;
        for (let index = 0; index < line.length;) {
            const ansi = line.slice(index).match(ANSI_SGR)?.[0];
            if (ansi) {
                const params = ansi.slice(2, -1).split(';').map(value => Number(value));
                for (const code of params) {
                    if (code === 0 || code === 49) {
                        background = false;
                    } else if (code === 48) {
                        background = true;
                    }
                }
                index += ansi.length;
                continue;
            }
            const codePoint = line.codePointAt(index);
            if (codePoint == null) {
                break;
            }
            const char = String.fromCodePoint(codePoint);
            const width = getDisplayWidth(char);
            // A filled background is painted even on blank cells, so a
            // borderless card occupies those columns too.
            if (char.trim() || background) {
                start = Math.min(start, column);
                end = Math.max(end, column + width);
            }
            column += width;
            index += char.length;
        }
    }
    return Number.isFinite(start) && end > start ? { start, end } : undefined;
}

/** Slice a styled line by display columns, preserving SGR state at the edges. */
function sliceStyledColumns(value: string, startColumn: number, endColumn: number): string {
    let column = 0;
    let prefix = '';
    let output = '';
    let started = false;
    for (let index = 0; index < value.length;) {
        const ansi = value.slice(index).match(ANSI_SGR)?.[0];
        if (ansi) {
            if (started) {
                output += ansi;
            } else {
                prefix += ansi;
            }
            index += ansi.length;
            continue;
        }
        const codePoint = value.codePointAt(index);
        if (codePoint == null) {
            break;
        }
        const char = String.fromCodePoint(codePoint);
        const width = getDisplayWidth(char);
        const charStart = column;
        const charEnd = column + width;
        column = charEnd;
        index += char.length;
        if (charEnd <= startColumn) {
            continue;
        }
        if (charStart >= endColumn) {
            break;
        }
        if (!started) {
            started = true;
            output += prefix;
        }
        if (charStart >= startColumn && charEnd <= endColumn) {
            output += char;
        }
    }
    return output ? `${output}\x1b[0m` : '';
}

/**
 * Snap a display column to a glyph edge. Slices must never cut a wide glyph:
 * dropping it from both the prefix and the band shifts every following cell to
 * the left, which looked like text "jitter" while selecting CJK rows.
 */
function snapColumnToGlyph(value: string, column: number, edge: 'start' | 'end'): number {
    const target = Math.max(0, Math.floor(Number.isFinite(column) ? column : 0));
    let current = 0;
    for (const char of stripTerminalAnsi(value)) {
        const width = getDisplayWidth(char);
        if (width <= 0) {
            continue;
        }
        const next = current + width;
        if (target > current && target < next) {
            return edge === 'start' ? current : next;
        }
        current = next;
        if (current >= target) {
            break;
        }
    }
    return target;
}

/** Display-column span of the whitespace-delimited token containing a column. */
function resolveWordColumnBounds(value: string, column: number): { start: number; end: number } | undefined {
    const glyphs: Array<{ char: string; start: number; end: number }> = [];
    let cursor = 0;
    for (const char of value) {
        const width = getDisplayWidth(char);
        glyphs.push({ char, start: cursor, end: cursor + width });
        cursor += width;
    }
    if (!glyphs.length) {
        return undefined;
    }
    let index = glyphs.findIndex(glyph => column < glyph.end);
    if (index < 0) {
        index = glyphs.length - 1;
    }
    if (!/\S/.test(glyphs[index].char)) {
        return { start: glyphs[index].start, end: glyphs[index].end };
    }
    let start = index;
    while (start > 0 && /\S/.test(glyphs[start - 1].char)) {
        start -= 1;
    }
    let end = index;
    while (end + 1 < glyphs.length && /\S/.test(glyphs[end + 1].char)) {
        end += 1;
    }
    return { start: glyphs[start].start, end: glyphs[end].end };
}

/** Wrap a display-column band in reverse video without resetting inner SGR. */
function applyColumnReverse(value: string, startColumn: number, endColumn: number): string {
    const start = snapColumnToGlyph(value, startColumn, 'start');
    const end = snapColumnToGlyph(value, endColumn, 'end');
    const segment = sliceStyledColumns(value, start, end);
    if (!segment) {
        return value;
    }
    const reversed = segment
        .replace(/\x1b\[0m/g, '\x1b[0m\x1b[7m')
        .replace(/^/, '\x1b[7m');
    return `${sliceStyledColumns(value, 0, start)}${reversed}\x1b[27m${sliceStyledColumns(value, end, Number.MAX_SAFE_INTEGER)}`;
}

/** Replace one column band of a base line with the dialog's styled band. */
function overlayStyledLine(base: string, overlay: string, startColumn: number, endColumn: number): string {
    let prefix = sliceStyledColumns(base, 0, startColumn);
    // A blank base line has no glyphs to slice: keep the dialog's left gutter
    // instead of collapsing the modal back to column 0.
    const prefixWidth = getDisplayWidth(stripTerminalAnsi(prefix));
    if (prefixWidth < startColumn) {
        prefix += ' '.repeat(startColumn - prefixWidth);
    }
    const middle = sliceStyledColumns(overlay, startColumn, endColumn);
    const suffix = sliceStyledColumns(base, endColumn, Number.MAX_SAFE_INTEGER);
    return `${prefix}${middle}${suffix}`;
}

const DIALOG_SCRIM_BG = [8, 8, 8] as const;
const DIALOG_SCRIM_DEFAULT_FG = [108, 108, 108] as const;
const DIALOG_SCRIM_DIM = 0.42;
const ANSI_16_COLORS: ReadonlyArray<readonly [number, number, number]> = [
    [0, 0, 0], [170, 0, 0], [0, 170, 0], [170, 85, 0],
    [0, 0, 170], [170, 0, 170], [0, 170, 170], [170, 170, 170],
    [85, 85, 85], [255, 85, 85], [85, 255, 85], [255, 255, 85],
    [85, 85, 255], [255, 85, 255], [85, 255, 255], [255, 255, 255]
];

function scrimRgb(rgb: readonly [number, number, number]): string {
    const channel = (value: number) => Math.max(0, Math.min(255, Math.round(value * DIALOG_SCRIM_DIM)));
    return `${channel(rgb[0])};${channel(rgb[1])};${channel(rgb[2])}`;
}

function ansi256Rgb(index: number): readonly [number, number, number] {
    if (index < 16) {
        return ANSI_16_COLORS[Math.max(0, index)];
    }
    if (index < 232) {
        const value = index - 16;
        const level = (slot: number) => slot === 0 ? 0 : 55 + slot * 40;
        return [level(Math.floor(value / 36)), level(Math.floor((value % 36) / 6)), level(value % 6)];
    }
    const gray = 8 + Math.max(0, Math.min(23, index - 232)) * 10;
    return [gray, gray, gray];
}

/**
 * Paint one visible session row behind a modal scrim. ANSI truecolor values are
 * blended toward black (matching opencode's translucent dialog backdrop), text
 * keeps its styling, and the row is filled edge-to-edge with the scrim colour so
 * a tall popup never blends into the conversation behind it.
 */
function applyDialogScrim(value: string, width: number): string {
    const bg = `\x1b[48;2;${DIALOG_SCRIM_BG[0]};${DIALOG_SCRIM_BG[1]};${DIALOG_SCRIM_BG[2]}m`;
    const fg = `\x1b[38;2;${DIALOG_SCRIM_DEFAULT_FG[0]};${DIALOG_SCRIM_DEFAULT_FG[1]};${DIALOG_SCRIM_DEFAULT_FG[2]}m`;
    let output = `${bg}${fg}`;
    let index = 0;
    while (index < value.length) {
        if (value.charCodeAt(index) === 0x1b) {
            const match = value.slice(index).match(ANSI_SGR)?.[0];
            if (match) {
                const paramsText = match.slice(2, -1);
                const params = paramsText ? paramsText.split(';').map(Number) : [0];
                for (let position = 0; position < params.length; position += 1) {
                    const code = params[position];
                    if (!Number.isFinite(code)) {
                        continue;
                    }
                    if (code === 0) {
                        output += `\x1b[0m${bg}${fg}`;
                        continue;
                    }
                    if (code === 38 || code === 48) {
                        const mode = params[position + 1];
                        if (mode === 2 && position + 4 < params.length) {
                            const rgb = [params[position + 2], params[position + 3], params[position + 4]] as const;
                            output += code === 38 ? `\x1b[38;2;${scrimRgb(rgb)}m` : bg;
                            position += 4;
                            continue;
                        }
                        if (mode === 5 && position + 2 < params.length) {
                            output += code === 38 ? `\x1b[38;2;${scrimRgb(ansi256Rgb(params[position + 2]))}m` : bg;
                            position += 2;
                            continue;
                        }
                        position += 1;
                        continue;
                    }
                    if ((code >= 30 && code <= 37) || (code >= 90 && code <= 97)) {
                        const slot = code >= 90 ? code - 90 + 8 : code - 30;
                        output += `\x1b[38;2;${scrimRgb(ANSI_16_COLORS[slot])}m`;
                        continue;
                    }
                    if ((code >= 40 && code <= 47) || (code >= 100 && code <= 107)) {
                        output += bg;
                        continue;
                    }
                    if (code === 39) {
                        output += fg;
                        continue;
                    }
                    if (code === 49) {
                        output += bg;
                        continue;
                    }
                    output += `\x1b[${code}m`;
                }
                index += match.length;
                continue;
            }
        }
        const codePoint = value.codePointAt(index);
        if (codePoint == null) {
            break;
        }
        const char = String.fromCodePoint(codePoint);
        output += char;
        index += char.length;
    }
    const plainWidth = getDisplayWidth(stripTerminalAnsi(value));
    if (width > plainWidth) {
        output += `${bg}${' '.repeat(width - plainWidth)}`;
    }
    return `${output}\x1b[0m`;
}

export class TuiTerminalSurface {
    protected root?: RNode | RNode[];
    protected renderState?: TerminalPrimaryRenderState;
    protected scheduled = false;
    protected destroyed = false;
    protected listeners: Array<{ node: ConsoleNode; listener: EventListener }> = [];
    protected outputResizeListener?: () => void;
    protected renderedLines: string[] = [];
    protected terminalRow = 0;
    protected clickTargetsCache: TerminalClickTarget[] = [];
    protected mousePress?: { x: number; y: number };
    protected dragSource?: ConsoleElement;
    protected dragTarget?: ConsoleElement;
    protected dragStarted = false;
    /** Last touch-drag point; vertical touch drags scroll instead of selecting. */
    protected mouseDragPoint?: { x: number; y: number };
    /** Touch press timestamp, used to turn a long press into text selection. */
    protected touchPressAt?: number;
    protected lastPointerClick?: { x: number; y: number; at: number; count: number };
    protected suppressClickAfterMultiClick = false;
    /** Selecting text freezes sticky follow so streaming rows do not move under the pointer. */
    protected selectionFollowPaused = false;
    protected selectionPausedTop = 0;
    protected selectionScrollTimer?: ReturnType<typeof setTimeout>;
    protected selectionScrollDirection = 0;
    protected viewportSourceRows: Array<number | undefined> = [];
    /** Screen row range occupied by the scrollable transcript (viewport mode). */
    protected viewportTranscriptRange?: { start: number; end: number };
    protected textSelection?: { anchorRow: number; anchorCol: number; focusRow: number; focusCol: number };
    /**
     * Source row/column under the initial mouse press. Selection must stay
     * anchored to this transcript row: viewport auto-scroll replaces
     * `viewportSourceRows`, so re-deriving the anchor from the fixed screen
     * row made the start drift and capped how much text a drag could select.
     */
    protected selectionPressAnchor?: { row: number; col: number };
    protected mouseHandedOff = false;
    /** A native terminal selection may still exist after a handoff. */
    protected terminalSelectionMayExist = false;
    protected renderBatchDepth = 0;
    protected renderBatchPending = false;
    protected deferredRenderPending = false;
    protected hoverTarget?: TerminalClickTarget;
    /** Background hover unit (a tab paints its label and close as one band). */
    protected hoverPaintTarget?: TerminalClickTarget;
    /** Nested band that takes a `:hover` foreground (the close glyph turning red). */
    protected hoverTextTarget?: TerminalClickTarget;
    /** Toast card area: text selection must not repaint its background. */
    protected toastOverlayBands?: Map<number, { start: number; end: number }>;
    protected hoverAlpha = 0;
    protected hoverClock?: AnimationClock;
    protected hoverFromAlpha = 0;
    protected hoverToAlpha = 0;
    protected hoverStartedAt = 0;
    protected hoverDurationMs = 160;
    protected hoverTiming = 'ease';
    protected hoverBackgroundFrom: [number, number, number] = [16, 22, 29];
    protected hoverBackgroundTo?: [number, number, number];
    /** Hovered glyph colour (from the stylesheet's `:hover` color). */
    protected hoverTextColor?: [number, number, number];
    protected readonly handleHoverAnimation = (): void => {
        const duration = Math.max(1, this.hoverDurationMs);
        const progress = Math.min(1, Math.max(0, (Date.now() - this.hoverStartedAt) / duration));
        const eased = easeHoverProgress(progress, this.hoverTiming);
        this.hoverAlpha = this.hoverFromAlpha + (this.hoverToAlpha - this.hoverFromAlpha) * eased;
        this.requestRender();
        if (progress >= 1) {
            this.hoverAlpha = this.hoverToAlpha;
            if (!this.hoverTarget && this.hoverToAlpha <= 0) {
                this.hoverPaintTarget = undefined;
            }
        }
        this.syncAnimationClock();
    };
    protected pendingRenderDuringHandoff = false;
    protected reclaimTimer?: ReturnType<typeof setTimeout>;
    protected scrollOffsetRows = 0;
    protected maxScrollOffsetRows = 0;
    /** A tab switch supplies the reading distance before the new transcript metrics exist. */
    protected pendingViewportOffset?: number;
    protected pendingViewportRow?: number;
    /** The next layout prepends an older transcript page above the current rows. */
    protected viewportPrependPending = false;
    /** Painted column bounds of the floating "back to latest" affordance. */
    protected viewportNoticeBounds?: { row: number; start: number; end: number };
    protected viewportNoticeHover = false;
    /** An overlay (menu/dialog) owned the previous frame; keep the reading row. */
    protected viewportChromeActive = false;
    protected lastAvailableRows = 0;
    protected readonly scrollBox = new ScrollBox();
    protected pagerBox?: PagerBox;
    protected lastFullLines: string[] = [];
    protected lastOverlayBands?: Map<number, { start: number; end: number }>;
    protected pagerQueryBuffer = '';
    protected pagerStatusCopy?: PagerStatusCopy;

    constructor(protected options: TuiTerminalSurfaceOptions) {
        this.bindOutputResize();
        this.scrollBox.setSticky(options.stickyScroll !== false, options.stickyStart ?? 'bottom');
        if (options.root) {
            this.attach(options.root);
        }
    }

    private normalFrameRevision = 0;

    get renderedFrameRevision(): number { return this.normalFrameRevision; }

    get lastRenderedLines(): string[] {
        return this.renderedLines.slice();
    }

    /** Drop cached layouts and repaint (used after a tab restore changes state). */
    invalidateRenderCache(): void {
        const renderer = this.options.renderer as { clearLayoutCache?: () => void };
        renderer.clearLayoutCache?.();
        this.requestRender();
    }

    get clickTargets(): TerminalClickTarget[] {
        return this.clickTargetsCache.slice();
    }

    /**
     * Row (0-based, terminal-absolute) where the rendered content root starts.
     *
     * Every render branch in `renderPrimaryTerminalScreen` aligns the content
     * root to terminal row 0 (it clears via `\x1b[H`/`\x1b[J` and rewrites from
     * the top), and the incremental update model assumes the content never
     * scrolls (it rewinds with `\x1b[A` to the content root). Deriving this from
     * `terminalRow` is wrong because `placeCursor` (prompt mode) overwrites
     * `terminalRow` with the content-relative cursor row, which would yield a
     * negative offset and shift every click hit-test downward.
     */
    getTerminalRootStartRow(): number {
        return 0;
    }

    get lastTerminalRow(): number {
        return this.terminalRow;
    }

    get viewportScrollOffset(): number {
        return this.scrollOffsetRows;
    }


    get viewportMaxScrollOffset(): number {
        return this.maxScrollOffsetRows;
    }

    get viewportFollowing(): boolean {
        return this.scrollBox.following;
    }

    /** Terminal rows available for scrollable content after rendered chrome rows are subtracted. */
    get viewportAvailableRows(): number {
        return this.lastAvailableRows;
    }

    acknowledgeViewportFollow(): boolean {
        const moved = this.scrollBox.resumeFollow();
        if (moved) {
            this.scrollOffsetRows = this.scrollBox.maxTop - this.scrollBox.top;
            this.requestRender();
        }
        return moved;
    }

    attach(root: RNode | RNode[]): this {
        this.detach();
        this.root = root;
        const nodes = Array.isArray(root) ? root : [root];
        nodes.forEach(node => {
            const consoleNode = node as ConsoleNode;
            if (!consoleNode?.addEventListener) {
                return;
            }
            const listener = ((event: Event) => this.requestRender((event as unknown as { target?: ConsoleNode }).target)) as EventListener;
            consoleNode.addEventListener(ConsoleNode.CHANGE_EVENT, listener);
            this.listeners.push({ node: consoleNode, listener });
        });
        this.requestRender();
        return this;
    }

    detach(): void {
        this.listeners.forEach(({ node, listener }) => node.removeEventListener(ConsoleNode.CHANGE_EVENT, listener));
        this.listeners = [];
        this.root = undefined;
        this.renderState = undefined;
        this.renderedLines = [];
        this.lastOverlayBands = undefined;
        this.terminalRow = 0;
        this.clickTargetsCache = [];
        this.mousePress = undefined;
        this.finishPointerDrag();
        this.stopSelectionAutoScroll();
        if (this.selectionFollowPaused) {
            this.selectionFollowPaused = false;
            this.scrollBox.setSticky(true, 'bottom');
        }
        this.scrollOffsetRows = 0;
        this.maxScrollOffsetRows = 0;
        this.scrollBox.reset();
        this.pagerBox?.close();
        this.stopHoverAnimation();
        this.hoverTarget = undefined;
        this.hoverPaintTarget = undefined;
        this.hoverAlpha = 0;
        this.scheduled = false;
        this.pendingRenderDuringHandoff = false;
        this.pendingRenderOrigin = undefined;
        this.selectionFrame = undefined;
        this.selectionRenderPending = false;
        this.renderBatchDepth = 0;
        this.renderBatchPending = false;
        this.deferredRenderPending = false;
        this.pendingViewportRow = undefined;
        this.pendingViewportOffset = undefined;
    }

    protected pendingRenderOrigin?: ConsoleNode;
    protected selectionRenderPending = false;
    protected selectionFrame?: {
        baseLines: string[];
        regions: TerminalRenderRegion[];
        width: number;
        rowBands?: Map<number, { start: number; end: number }>;
        stablePrefixRows: number;
        cursorRow: number;
        cursorTarget?: TerminalCursorTarget;
        cursorMode: 'prompt' | 'bottom';
    };

    beginRenderBatch(): void {
        this.renderBatchDepth += 1;
    }

    endRenderBatch(): void {
        if (this.renderBatchDepth > 0) {
            this.renderBatchDepth -= 1;
        }
        if (this.renderBatchDepth === 0 && this.renderBatchPending) {
            this.renderBatchPending = false;
            this.requestRender();
        }
    }

    requestRender(origin?: ConsoleNode): void {
        if (this.destroyed) {
            return;
        }
        if (this.renderBatchDepth > 0) {
            this.renderBatchPending = true;
            return;
        }
        // Deferred template bindings apply in microtasks (one task per new
        // view). Painting between them re-lays out the whole transcript once
        // per wave, so wait for the queued bindings to settle and paint one
        // complete frame. No dirty-panel reuse is involved: the eventual pass
        // is a normal full render.
        if (this.hasDeferredRenderWork()) {
            return;
        }
        this.selectionRenderPending = false;
        if (this.scheduled) {
            // A second, different origin before the frame flushes makes the
            // single dirty-subtree hint unreliable; fall back to a full pass.
            if (origin !== this.pendingRenderOrigin) {
                this.pendingRenderOrigin = undefined;
            }
            return;
        }
        this.scheduled = true;
        this.pendingRenderOrigin = origin;
        const run = () => {
            this.scheduled = false;
            if (this.hasDeferredRenderWork()) {
                return;
            }
            if (this.selectionRenderPending) {
                this.selectionRenderPending = false;
                this.renderSelectionFrame();
                return;
            }
            this.render();
        };
        if (this.options.scheduler) {
            this.options.scheduler(run);
            return;
        }
        Promise.resolve().then(run);
    }

    /**
     * If template bindings are still queued, arm one render for when they
     * settle. The check also runs when the scheduled frame flushes: a frame can
     * be scheduled before an expansion binding queues its child views.
     */
    protected hasDeferredRenderWork(): boolean {
        if (!hasPendingDeferredRenderWork()) {
            return false;
        }
        if (!this.deferredRenderPending) {
            this.deferredRenderPending = true;
            whenDeferredRenderIdle(() => {
                this.deferredRenderPending = false;
                if (!this.destroyed) {
                    this.requestRender();
                }
            });
        }
        return true;
    }

    protected resolveDirtyTopLevel(origin?: ConsoleNode): ConsoleNode | undefined {
        if (!origin) {
            return undefined;
        }
        const nodes = Array.isArray(this.root) ? this.root : (this.root ? [this.root] : []);
        // Keep the deepest origin: the renderer re-renders only the panel that
        // contains it. A detached node walks off the tree and disables caching.
        let node: ConsoleNode | null | undefined = origin;
        while (node && !nodes.includes(node as any)) {
            node = node.parentNode;
        }
        return node ? origin : undefined;
    }

    render(): TerminalPrimaryRenderResult | undefined {
        if (this.destroyed) {
            return undefined;
        }
        if (this.mouseHandedOff) {
            // A redraw rewrites the screen and would clear an in-progress native
            // terminal selection; defer until tracking is reclaimed.
            this.pendingRenderDuringHandoff = true;
            return undefined;
        }
        const width = this.resolveWidth();
        if (this.pagerBox?.isOpen) {
            return this.renderPagerScreen(width);
        }
        if (!this.root) {
            return undefined;
        }
        const dirty = this.resolveDirtyTopLevel(this.pendingRenderOrigin);
        this.pendingRenderOrigin = undefined;
        const layout = this.options.renderer.renderToTuiLayout(this.root, { width, dirty });
        this.lastFullLines = (layout.lines || []).slice();
        // Toast rows float over the transcript instead of consuming footer rows;
        // in native scrollback the appends are already written, so they stay in flow.
        const toast = this.extractToastOverlay(layout);
        const mainWidth = width - (layout.sidePanel?.width || 0);
        const viewport = this.resolveViewportLayout(toast.layout, mainWidth);
        this.applyToastOverlay(viewport, toast.overlay, mainWidth);
        if (layout.sidePanel) {
            const start = viewport.regions.find(region => region.id === 'header')?.endRow ?? 0;
            for (let row = start; row < viewport.lines.length; row++) {
                const left = sliceStyledColumns(viewport.lines[row], 0, mainWidth);
                const padding = ' '.repeat(Math.max(0, mainWidth - getDisplayWidth(stripTerminalAnsi(left))));
                const right = layout.sidePanel.lines[row - start] || '';
                viewport.lines[row] = `${left}${padding} │ ${sliceStyledColumns(right, 0, layout.sidePanel.width - 3)}`;
            }
        }
        const lines = viewport.lines;
        const baseLines = lines.slice();
        this.viewportSourceRows = viewport.sourceRows || [];
        this.applyTextSelection(lines);
        this.applyHoverReveal(lines, viewport.clickTargets);
        this.applyHoverHighlight(lines);
        this.syncAnimationClock();
        const rowBands = mergeTerminalRowBands(this.lastOverlayBands, viewport.overlayBands);
        this.clickTargetsCache = viewport.clickTargets;
        const cursorTarget = viewport.cursorTargets[0];
        const cursorMode = this.resolveCursorMode();
        const cursorRow = cursorMode === 'prompt' && cursorTarget
            ? cursorTarget.row
            : Math.max(0, lines.length - 1);
        const stablePrefixRows = this.resolveStablePrefixRows(lines, layout.regions || []);
        this.selectionFrame = { baseLines, regions: viewport.regions, width, rowBands, stablePrefixRows, cursorRow, cursorTarget, cursorMode };
        const result = renderPrimaryTerminalScreen({
            state: this.renderState,
            lines,
            regions: viewport.regions,
            width,
            rowBands,
            stablePrefixRows,
            cursorRow,
            cursorTarget: this.resolvePlaceCursor() ? cursorTarget : undefined,
            cursorMode,
            placeCursor: this.resolvePlaceCursor()
        });
        this.renderState = result.state;
        this.renderedLines = result.fittedLines.slice();
        this.normalFrameRevision++;
        this.terminalRow = result.terminalRow;
        this.lastOverlayBands = viewport.overlayBands
            ? new Map(viewport.overlayBands)
            : undefined;
        if (result.output) {
            this.resolveOutput()?.write(result.output);
        }
        return result;
    }

    /**
     * Paint already-rendered lines immediately (session tab hide/show) while
     * the reactive tree catches up. The next normal render diffs against it.
     */
    paintCachedFrame(lines: string[]): boolean {
        if (this.destroyed || !Array.isArray(lines) || !lines.length) {
            return false;
        }
        const width = this.resolveWidth();
        const height = this.resolveHeight();
        if (!height) {
            return false;
        }
        const result = renderPrimaryTerminalScreen({
            state: this.renderState,
            lines: lines.slice(-height),
            width,
            cursorMode: 'bottom',
            placeCursor: false
        });
        this.renderState = result.state;
        this.renderedLines = result.fittedLines.slice();
        this.terminalRow = result.terminalRow;
        this.selectionFrame = undefined;
        if (result.output) {
            this.resolveOutput()?.write(result.output);
        }
        return true;
    }

    /** Repaint only the selection overlay, reusing the last layout frame. */
    requestSelectionRender(): void {
        if (this.destroyed) {
            return;
        }
        if (this.renderBatchDepth > 0) {
            // Never bypass an active render transaction: a selection repaint
            // based on the previous layout would flash before the new dialog or
            // session frame lands.
            this.renderBatchPending = true;
            this.selectionRenderPending = false;
            return;
        }
        if (!this.selectionFrame) {
            this.requestRender();
            return;
        }
        if (this.scheduled) {
            return;
        }
        this.scheduled = true;
        this.selectionRenderPending = true;
        this.pendingRenderOrigin = undefined;
        const run = () => {
            this.scheduled = false;
            if (this.selectionRenderPending) {
                this.selectionRenderPending = false;
                this.renderSelectionFrame();
                return;
            }
            this.render();
        };
        if (this.options.scheduler) {
            this.options.scheduler(run);
            return;
        }
        Promise.resolve().then(run);
    }

    protected renderSelectionFrame(): void {
        const frame = this.selectionFrame;
        if (!frame) {
            this.render();
            return;
        }
        if (this.mouseHandedOff) {
            this.pendingRenderDuringHandoff = true;
            return;
        }
        const lines = frame.baseLines.slice();
        this.applyTextSelection(lines);
        this.applyHoverReveal(lines);
        this.applyHoverHighlight(lines);
        const result = renderPrimaryTerminalScreen({
            state: this.renderState,
            lines,
            regions: frame.regions,
            width: frame.width,
            rowBands: frame.rowBands,
            stablePrefixRows: frame.stablePrefixRows,
            cursorRow: frame.cursorRow,
            cursorTarget: this.resolvePlaceCursor() ? frame.cursorTarget : undefined,
            cursorMode: frame.cursorMode,
            placeCursor: this.resolvePlaceCursor()
        });
        this.renderState = result.state;
        this.renderedLines = result.fittedLines.slice();
        this.terminalRow = result.terminalRow;
        if (result.output) {
            this.resolveOutput()?.write(result.output);
        }
    }

    scrollViewport(deltaRows: number): boolean {
        const delta = Number.isFinite(deltaRows) ? Math.trunc(deltaRows) : 0;
        if (!this.isScrollViewportEnabled()) {
            // Native scrollback owns history; wheel-up still asks the host for
            // an older page instead of leaving the app unable to page history.
            if (delta > 0) {
                this.options.onViewportTop?.();
            }
            return false;
        }
        if (!delta) {
            return false;
        }
        const moved = !!this.maxScrollOffsetRows && this.scrollBox.scrollBy(-delta);
        this.scrollOffsetRows = this.scrollBox.maxTop - this.scrollBox.top;
        if (moved) {
            this.requestRender();
        }
        // At the oldest row, ask the host for a previous page. Positive deltas
        // scroll toward older rows, so wheel-down at a fitting transcript must
        // not trigger a page load. The host guards hasMore/loading.
        if (delta > 0 && this.scrollBox.atTop) {
            this.options.onViewportTop?.();
        }
        return moved;
    }

    scrollViewportToRow(row: number): boolean {
        if (!this.isScrollViewportEnabled()) {
            return false;
        }
        if (!this.maxScrollOffsetRows) {
            return false;
        }
        const target = Number.isFinite(row) ? Math.max(0, Math.trunc(row)) : 0;
        if (!this.scrollBox.scrollBy(target - this.scrollBox.top)) {
            return false;
        }
        this.scrollOffsetRows = this.scrollBox.maxTop - this.scrollBox.top;
        this.requestRender();
        return true;
    }

    scrollViewportToEdge(edge: 'start' | 'end'): boolean {
        if (!this.isScrollViewportEnabled()) {
            return false;
        }
        if (!this.scrollBox.scrollToEdge(edge)) {
            return false;
        }
        this.scrollOffsetRows = this.scrollBox.maxTop - this.scrollBox.top;
        this.requestRender();
        return true;
    }

    /** Restore a scroll offset measured from the latest row (per-session tabs). */
    scrollViewportToOffset(offsetRows: number): boolean {
        if (!this.isScrollViewportEnabled()) {
            return false;
        }
        if (!this.maxScrollOffsetRows) {
            this.scrollOffsetRows = 0;
            return false;
        }
        const offset = Math.max(0, Math.min(
            this.maxScrollOffsetRows,
            Math.trunc(Number.isFinite(offsetRows) ? offsetRows : 0)
        ));
        this.scrollBox.scrollTo(this.maxScrollOffsetRows - offset);
        this.scrollOffsetRows = this.scrollBox.maxTop - this.scrollBox.top;
        this.requestRender();
        return true;
    }

    /**
     * Queue a reading distance for the next layout. Tab switches must apply the
     * saved offset after the target session's transcript metrics exist; applying
     * it immediately renders the bottom of the target first and then jumps,
     * which is the visible tab-switch jitter.
     */
    queueViewportOffset(offsetRows: number): void {
        if (!this.isScrollViewportEnabled()) {
            return;
        }
        this.pendingViewportOffset = Math.max(0, Math.floor(Number.isFinite(offsetRows) ? offsetRows : 0));
        this.requestRender();
    }

    /** Place the viewport on an absolute rendered row once the next layout exists. */
    queueViewportRow(row: number): void {
        if (!this.isScrollViewportEnabled()) {
            return;
        }
        this.pendingViewportRow = Math.max(0, Math.floor(Number.isFinite(row) ? row : 0));
        this.pendingViewportOffset = undefined;
        this.requestRender();
    }

    /** Keep the visible row stable when an older page is prepended. */
    notifyViewportPrepend(): void {
        this.viewportPrependPending = true;
    }

    /** Open a read-only full-history pager over already-rendered lines. The surface owns the pager state. */
    openPager(options: { lines: readonly string[]; statusCopy?: PagerStatusCopy }): void {
        this.pagerStatusCopy = options.statusCopy;
        if (!this.pagerBox) {
            this.pagerBox = new PagerBox();
        }
        this.pagerQueryBuffer = '';
        this.pagerBox.setContent((options?.lines ?? []).map(line => stripTerminalAnsi(String(line))));
        this.pagerBox.clearQuery();
        this.pagerBox.open();
        this.requestRender();
    }

    closePager(): void {
        if (!this.pagerBox?.isOpen) {
            return;
        }
        this.pagerBox.close();
        this.requestRender();
    }

    /** Open the pager over the last full (unwindowed) render; an optional query is applied as a find. */
    openPagerFromLastRender(query?: string, statusCopy?: PagerStatusCopy): boolean {
        if (!this.lastFullLines.length) {
            return false;
        }
        this.openPager({ lines: this.lastFullLines, statusCopy });
        const trimmed = String(query || '').trim();
        if (trimmed) {
            this.pagerSearch(trimmed);
        }
        return true;
    }

    get pagerOpen(): boolean {
        return this.pagerBox?.isOpen === true;
    }

    get pagerState(): PagerBox | undefined {
        return this.pagerBox;
    }

    pagerScroll(deltaRows: number): boolean {
        const moved = this.pagerBox?.scrollBy(deltaRows) === true;
        if (moved) {
            this.requestRender();
        }
        return moved;
    }

    pagerScrollToEdge(edge: 'start' | 'end'): boolean {
        const moved = this.pagerBox?.scrollToEdge(edge) === true;
        if (moved) {
            this.requestRender();
        }
        return moved;
    }

    pagerHandleKey(key: 'up' | 'down' | 'pageup' | 'pagedown' | 'home' | 'end'): boolean {
        const moved = this.pagerBox?.handleKey(key) === true;
        if (moved) {
            this.requestRender();
        }
        return moved;
    }

    pagerWheel(direction: 'up' | 'down'): boolean {
        const moved = this.pagerBox?.wheel(direction) === true;
        if (moved) {
            this.requestRender();
        }
        return moved;
    }

    pagerSearch(query: string, options?: { caseSensitive?: boolean }): number {
        const count = this.pagerBox?.search(query, options) ?? 0;
        this.requestRender();
        return count;
    }

    /** Append one character to the pager's find input and re-run the search. */
    pagerTypeChar(char: string): number {
        if (!this.pagerBox?.isOpen || !char) {
            return this.pagerBox?.matchCount ?? 0;
        }
        this.pagerQueryBuffer += char;
        const count = this.pagerBox.search(this.pagerQueryBuffer);
        this.requestRender();
        return count;
    }

    /** Remove the last character from the pager's find input and re-run the search. */
    pagerBackspace(): number {
        if (!this.pagerBox?.isOpen) {
            return 0;
        }
        this.pagerQueryBuffer = this.pagerQueryBuffer.slice(0, -1);
        const count = this.pagerBox.search(this.pagerQueryBuffer);
        this.requestRender();
        return count;
    }

    pagerNextMatch(): boolean {
        const moved = this.pagerBox?.nextMatch() === true;
        if (moved) {
            this.requestRender();
        }
        return moved;
    }

    pagerPrevMatch(): boolean {
        const moved = this.pagerBox?.prevMatch() === true;
        if (moved) {
            this.requestRender();
        }
        return moved;
    }

    protected renderPagerScreen(width: number): TerminalPrimaryRenderResult | undefined {
        const pager = this.pagerBox;
        if (!pager) {
            return undefined;
        }
        const lines = this.composePagerScreenLines(pager);
        const result = renderPrimaryTerminalScreen({
            state: this.renderState,
            lines,
            regions: [],
            width,
            cursorRow: Math.max(0, lines.length - 1),
            cursorMode: 'bottom',
            placeCursor: false
        });
        this.renderState = result.state;
        this.renderedLines = result.fittedLines.slice();
        this.terminalRow = result.terminalRow;
        this.clickTargetsCache = [];
        if (result.output) {
            this.resolveOutput()?.write(result.output);
        }
        return result;
    }

    protected composePagerScreenLines(pager: PagerBox): string[] {
        const height = this.resolveHeight() ?? 0;
        const viewport = height > 1 ? height - 1 : Math.max(1, height || 1);
        return composePagerViewLines(pager, viewport, this.pagerStatusCopy).map(line =>
            line.segments.map(segment =>
                segment.highlight === 'current'
                    ? `\u001b[1;7m${segment.text}\u001b[0m`
                    : segment.highlight === 'match'
                        ? `\u001b[7m${segment.text}\u001b[0m`
                        : segment.text).join(''));
    }

    dispatchClickAt(node?: ConsoleNode, optionIndex?: number): boolean {
        if (this.destroyed || !node?.dispatchEvent) {
            return false;
        }
        const tag = String((node as any)?.tagName || '').toLowerCase();
        const useOptionEvent = optionIndex != null && tag === 'select';
        node.dispatchEvent(useOptionEvent
            ? { type: 'select-option', target: node, optionIndex } as unknown as Event
            : { type: 'click', target: node } as unknown as Event);
        return true;
    }

    protected resolveTouchMode(): boolean {
        const value = this.options.touchMode;
        return typeof value === 'function' ? value() === true : value === true;
    }

    /** Whether a screen row belongs to the scrollable transcript. */
    protected isTranscriptScreenRow(y: number): boolean {
        const range = this.resolveTranscriptScreenRange();
        if (!range) {
            return true;
        }
        const row = Math.floor((y || 1) - 1);
        return row >= range.start && row < range.end;
    }

    dispatchMouse(mouse?: SelectMenuMouseEvent): boolean {
        if (!mouse) {
            return false;
        }
        if ((Math.floor(mouse.button || 0) & 3) === 2 && this.textSelection) {
            if (!mouse.release) {
                this.copyTextSelection();
            }
            return true;
        }
        if ((mouse.button & 32) !== 0 && (mouse.button & 3) === 3) {
            // Touch pointers have no meaningful hover; skip the fade repaint.
            if (this.resolveTouchMode()) {
                return false;
            }
            // Modern terminals with any-motion tracking report hover as
            // button 35. Highlight the clickable region under the pointer.
            const overNotice = this.hitViewportNotice(mouse.x, mouse.y);
            this.setViewportNoticeHover(overNotice);
            const target = overNotice ? undefined : this.hitTest(mouse.x, mouse.y);
            if (this.setHoverTarget(target)) {
                this.requestRender();
            }
            return false;
        }
        if (this.mouseHandedOff) {
            // Wheel/scroll and drag-tail events must not move the viewport while
            // a native terminal selection is active: the highlight is anchored
            // to screen cells, so redrawing under it would detach the selection
            // from the text. Keep tracking disabled and extend the window.
            this.scheduleMouseReclaim();
            return false;
        }
        if ((mouse.button & 64) !== 0) {
            const target = this.hitTest(mouse.x, mouse.y);
            if (target?.node.dispatchEvent({
                type: 'wheel',
                target: target.node,
                deltaY: (mouse.button & 1) === 0 ? -3 : 3
            } as unknown as Event)) return true;
            if (this.terminalSelectionMayExist) {
                // Tracking has been reclaimed but the terminal may still paint a
                // native selection. Clear it before scrolling so it cannot stay
                // frozen at stale screen coordinates.
                this.clearTerminalSelection();
            }
            return this.scrollViewport((mouse.button & 1) === 0 ? 3 : -3);
        }
        const button = Math.max(0, Math.floor(mouse.button || 0));
        if (mouse.release) {
            const pressed = this.mousePress;
            this.mousePress = undefined;
            this.mouseDragPoint = undefined;
            this.touchPressAt = undefined;
            this.selectionPressAnchor = undefined;
            this.stopSelectionAutoScroll();
            const dragged = this.dragStarted;
            this.finishPointerDrag(this.isPrimaryMouseRelease(mouse) ? mouse : undefined);
            if (dragged) { return true; }
            if (this.suppressClickAfterMultiClick) {
                this.suppressClickAfterMultiClick = false;
                return false;
            }
            if (!this.isPrimaryMouseRelease(mouse)) {
                return false;
            }
            if (pressed && this.isTuiMouseDrag(pressed, mouse)) {
                return false;
            }
            if (this.hitViewportNotice(mouse.x, mouse.y)) {
                this.resumeViewportFollow();
                return true;
            }
            if (this.isClickOutsideOverlay(mouse.x, mouse.y)) {
                this.options.onBackgroundClick?.();
            }
            const target = this.hitTest(mouse.x, mouse.y);
            const element = target?.node as ConsoleElement | undefined;
            const dispatched = this.dispatchClickAt(target?.node, target?.optionIndex);
            this.clearTerminalSelection();
            return !!element?.focusable || dispatched;
        }
        if ((button & 0b1100000) !== 0) {
            if ((button & 32) !== 0
                && (button & 0b11) === 0
                && this.mousePress) {
                if (this.dragSource && (this.dragStarted || this.isTuiMouseDrag(this.mousePress, mouse)) && this.movePointerDrag(mouse)) {
                    return true;
                }
                // Touch: a vertical drag scrolls the transcript; a long press
                // turns the same drag into text selection (the touch equivalent
                // of click-drag on a mouse). Horizontal drags always select.
                const longPress = this.touchPressAt != null
                    && Date.now() - this.touchPressAt >= TUI_TOUCH_LONG_PRESS_MS;
                if (this.resolveTouchMode() && !longPress && this.mouseDragPoint && this.isTranscriptScreenRow(this.mousePress.y)) {
                    const dx = mouse.x - this.mouseDragPoint.x;
                    const dy = mouse.y - this.mouseDragPoint.y;
                    if (Math.abs(dy) > Math.abs(dx)) {
                        this.mouseDragPoint = { x: mouse.x, y: mouse.y };
                        if (this.textSelection) {
                            this.textSelection = undefined;
                            this.resumeSelectionFollow();
                        }
                        this.scrollViewport(dy);
                        return true;
                    }
                }
                if (this.isTuiMouseDrag(this.mousePress, mouse)) {
                    this.updateTextSelection(mouse);
                }
            }
            return false;
        }
        if ((button & 0b11) !== 0) {
            this.finishPointerDrag();
            this.mousePress = undefined;
            this.mouseDragPoint = undefined;
            this.touchPressAt = undefined;
            this.selectionPressAnchor = undefined;
            return false;
        }
        this.finishPointerDrag();
        if (this.hitViewportNotice(mouse.x, mouse.y)) {
            // The click is handled on release; do not start a text selection
            // from the affordance row.
            this.mousePress = { x: mouse.x, y: mouse.y };
            this.mouseDragPoint = { x: mouse.x, y: mouse.y };
            this.touchPressAt = Date.now();
            return true;
        }
        const clickCount = this.updateClickCount(mouse);
        this.mousePress = { x: mouse.x, y: mouse.y };
        this.mouseDragPoint = { x: mouse.x, y: mouse.y };
        this.touchPressAt = Date.now();
        const pressSourceRow = this.resolveVisibleSourceRow(mouse.y);
        this.selectionPressAnchor = pressSourceRow === undefined
            ? undefined
            : { row: pressSourceRow, col: Math.max(0, Math.floor((mouse.x || 1) - 1)) };
        if (clickCount === 2 || clickCount === 3) {
            this.suppressClickAfterMultiClick = true;
            if (clickCount === 2) {
                this.selectWordAt(mouse);
            } else {
                this.selectLineAt(mouse);
            }
            return false;
        }
        if (this.textSelection) {
            this.textSelection = undefined;
            this.resumeSelectionFollow();
            this.requestRender();
        }
        const target = this.hitTest(mouse.x, mouse.y);
        const element = target?.node as ConsoleElement | undefined;
        this.dragSource = findDragTarget(target?.node, true);
        target?.node.dispatchEvent({ type: 'mousedown', target: target.node } as unknown as Event);
        if (element?.focusable) element.focus();
        return false;
    }

    protected movePointerDrag(mouse: SelectMenuMouseEvent): boolean {
        const source = this.dragSource;
        if (!source) { return false; }
        if (!this.dragStarted) {
            if (dispatchDrag(source, 'dragstart')) {
                this.dragSource = undefined;
                return false;
            }
            this.dragStarted = true;
        }
        const target = findDragTarget(this.hitTest(mouse.x, mouse.y)?.node, false);
        if (this.dragTarget && this.dragTarget !== target) {
            dispatchDrag(this.dragTarget, 'dragleave', target);
        }
        this.dragTarget = target;
        if (target) { dispatchDrag(target, 'dragover'); }
        return true;
    }

    protected finishPointerDrag(mouse?: SelectMenuMouseEvent): void {
        const source = this.dragSource;
        const started = this.dragStarted;
        this.dragSource = this.dragTarget = undefined;
        this.dragStarted = false;
        if (!source || !started) { return; }
        try {
            const target = mouse && findDragTarget(this.hitTest(mouse.x, mouse.y)?.node, false);
            if (target && dispatchDrag(target, 'dragover')) { dispatchDrag(target, 'drop'); }
        } finally {
            dispatchDrag(source, 'dragend');
        }
    }

    protected setHoverTarget(hoverTarget?: TerminalClickTarget): boolean {
        // Only targets that own a pointer affordance may fade; focus-only
        // targets (the composer input) and rows marked data-hover="none" stay
        // silent, while an empty move still clears a previous highlight.
        const target = hoverTarget && hoverTarget.hoverable !== false ? hoverTarget : undefined;
        const current = this.hoverTarget;
        if (current === target
            || (current && target
                && current.y === target.y && current.x === target.x
                && current.width === target.width && current.height === target.height
                && current.node === target.node)) {
            return false;
        }
        // Moving between adjacent targets of the same row (a tab label and its
        // close button) must not restart the fade, or the strip flickers.
        const continuous = !!current && !!target
            && current.y === target.y && current.height === target.height
            && target.x <= current.x + current.width + 1
            && current.x <= target.x + target.width + 1;
        const paintTarget = target ? this.resolveHoverGroupTarget(target) : undefined;
        if (target && paintTarget) {
            this.configureHoverAnimation(paintTarget, target);
        }
        this.hoverTarget = target;
        this.hoverFromAlpha = this.hoverAlpha;
        this.hoverToAlpha = target ? 1 : 0;
        this.hoverStartedAt = Date.now();
        if (target && paintTarget) {
            this.hoverPaintTarget = paintTarget;
            if (!continuous) {
                this.hoverAlpha = 0;
                this.hoverFromAlpha = 0;
            }
        }
        if (!this.options.animationClock) {
            this.hoverPaintTarget = paintTarget;
            this.hoverAlpha = target ? 1 : 0;
            return true;
        }
        this.startHoverAnimation();
        return true;
    }

    /**
     * A `data-hover-group` element (a tab) owns one background fade for all of
     * its cells, so moving from the label to the close never restarts a second
     * hover animation. Nested glyphs may still declare their own `:hover`
     * foreground (the close turning red).
     */
    protected resolveHoverGroupTarget(target: TerminalClickTarget): TerminalClickTarget {
        for (let node: ConsoleNode | null = target.node; node; node = node.parentNode) {
            if (!(node instanceof ConsoleElement) || String(node.getAttribute('data-hover-group')) !== 'true') {
                continue;
            }
            // A block container's own click target spans the whole row; derive
            // the hover band from its inline affordances so the fade covers
            // exactly the tab (label + close), not the rest of the strip.
            const members = this.clickTargetsCache.filter(item =>
                item.node !== node
                && item.y === target.y
                && item.height === target.height
                && this.isNodeWithin(item.node, node));
            if (!members.length) {
                return target;
            }
            const start = Math.min(target.x, ...members.map(item => item.x));
            const end = Math.max(target.x + Math.max(1, target.width),
                ...members.map(item => item.x + Math.max(1, item.width)));
            return { ...target, node, x: start, width: Math.max(1, end - start) };
        }
        return target;
    }

    protected isNodeWithin(node: ConsoleNode | undefined, ancestor: ConsoleNode): boolean {
        for (let current: ConsoleNode | null = node || null; current; current = current.parentNode) {
            if (current === ancestor) {
                return true;
            }
        }
        return false;
    }

    /** Read hover duration/colour from the same CSS the renderers consume. */
    protected configureHoverAnimation(paintTarget: TerminalClickTarget, textTarget: TerminalClickTarget = paintTarget): void {
        const element = paintTarget.node as ConsoleElement;
        this.hoverDurationMs = 160;
        this.hoverTiming = 'ease';
        this.hoverBackgroundTo = undefined;
        this.hoverTextColor = undefined;
        this.hoverTextTarget = undefined;
        const styles = this.options.renderer.resolveHoverStyle?.(element);
        if (!styles) {
            return;
        }
        const transition = String(styles.transition || styles['transition-duration'] || '');
        const duration = /([\d.]+)\s*(ms|s)\b/i.exec(transition);
        if (duration) {
            const value = Number(duration[1]);
            const milliseconds = duration[2].toLowerCase() === 's' ? value * 1000 : value;
            if (Number.isFinite(milliseconds) && milliseconds > 0) {
                this.hoverDurationMs = Math.max(1, milliseconds);
            }
        }
        const timing = /\b(linear|ease-in-out|ease-in|ease-out|ease)\b/i.exec(transition);
        if (timing) {
            this.hoverTiming = timing[1].toLowerCase();
        }
        const background = parseHoverColor(styles['background-color'] || styles.background);
        if (background) {
            this.hoverBackgroundTo = background;
        }
        // Only a `:hover` declaration recolours glyphs; base colours would make
        // a plain tab hover repaint its label with the muted active colour.
        const foreground = parseHoverColor(this.options.renderer.resolveHoverColor?.(textTarget.node as ConsoleElement));
        if (foreground) {
            this.hoverTextColor = foreground;
            this.hoverTextTarget = textTarget;
        }
    }

    protected startHoverAnimation(): void {
        const clock = this.options.animationClock;
        if (!clock || this.hoverClock === clock) {
            return;
        }
        this.stopHoverAnimation();
        this.hoverClock = clock;
        clock.subscribe(this.handleHoverAnimation);
    }

    protected stopHoverAnimation(): void {
        const clock = this.hoverClock;
        if (!clock) {
            return;
        }
        clock.unsubscribe(this.handleHoverAnimation);
        this.hoverClock = undefined;
    }

    /** Keep the shared clock alive only while hover or CSS animations run. */
    protected syncAnimationClock(): void {
        const animations = this.options.renderer.hasRunningAnimations?.() === true;
        if ((animations || this.hoverTarget || this.hoverAlpha > 0) && this.options.animationClock) {
            this.startHoverAnimation();
        } else {
            this.stopHoverAnimation();
        }
    }

    protected updateClickCount(mouse: SelectMenuMouseEvent): number {
        const now = Date.now();
        const x = Math.floor(mouse.x || 1);
        const y = Math.floor(mouse.y || 1);
        const previous = this.lastPointerClick;
        const repeated = !!previous && now - previous.at <= 500
            && previous.x === x && previous.y === y;
        const count = repeated ? previous.count + 1 : 1;
        this.lastPointerClick = { x, y, at: now, count: count >= 4 ? 1 : count };
        return this.lastPointerClick.count;
    }

    /** Visible screen row range occupied by the scrollable transcript region. */
    protected resolveTranscriptScreenRange(): { start: number; end: number } | undefined {
        if (this.viewportTranscriptRange) {
            return this.viewportTranscriptRange;
        }
        const regionId = this.options.scrollRegionId || 'transcript';
        // Several panels can carry the transcript region (brand block and the
        // message list); the selectable transcript is their union.
        const regions = (this.selectionFrame?.regions || [])
            .filter(item => item.id === regionId && item.endRow > item.startRow);
        if (!regions.length) {
            return undefined;
        }
        return {
            start: Math.min(...regions.map(item => item.startRow)),
            end: Math.max(...regions.map(item => item.endRow)) - 1
        };
    }

    protected resolveVisibleSourceRow(y: number): number | undefined {
        const screenRow = Math.floor((y || 1) - 1) - this.getTerminalRootStartRow();
        const range = this.resolveTranscriptScreenRange();
        if (range && (screenRow < range.start || screenRow > range.end)) {
            return undefined;
        }
        return this.viewportSourceRows[screenRow];
    }

    /** Double click: select the whitespace-delimited token under the pointer. */
    protected selectWordAt(mouse: SelectMenuMouseEvent): void {
        const row = this.resolveVisibleSourceRow(mouse.y);
        if (row === undefined) {
            return;
        }
        const line = stripTerminalAnsi(this.lastFullLines[row] || '');
        const bounds = resolveWordColumnBounds(line, Math.floor((mouse.x || 1) - 1));
        if (!bounds) {
            return;
        }
        this.textSelection = { anchorRow: row, anchorCol: bounds.start, focusRow: row, focusCol: bounds.end };
        this.requestSelectionRender();
    }

    /** Triple click: select the whole rendered row. */
    protected selectLineAt(mouse: SelectMenuMouseEvent): void {
        const row = this.resolveVisibleSourceRow(mouse.y);
        if (row === undefined) {
            return;
        }
        const line = this.lastFullLines[row] || '';
        this.textSelection = {
            anchorRow: row,
            anchorCol: 0,
            focusRow: row,
            focusCol: getDisplayWidth(stripTerminalAnsi(line))
        };
        this.requestSelectionRender();
    }

    protected updateTextSelection(mouse: SelectMenuMouseEvent): void {
        const press = this.mousePress;
        if (!press) {
            return;
        }
        const rootStart = this.getTerminalRootStartRow();
        const visibleRows = this.viewportSourceRows.length;
        const range = this.resolveTranscriptScreenRange();
        const transcriptStart = range ? range.start : 0;
        const transcriptEnd = range ? range.end : Math.max(0, visibleRows - 1);
        const anchorScreenRow = Math.floor((press.y || 1) - 1) - rootStart;
        if (anchorScreenRow < transcriptStart || anchorScreenRow > transcriptEnd) {
            this.stopSelectionAutoScroll();
            return;
        }
        const rawFocusScreenRow = Math.floor((mouse.y || 1) - 1) - rootStart;
        let focusScreenRow = rawFocusScreenRow;
        if (rawFocusScreenRow < transcriptStart) {
            focusScreenRow = transcriptStart;
            this.startSelectionAutoScroll(1);
        } else if (rawFocusScreenRow > transcriptEnd) {
            focusScreenRow = transcriptEnd;
            this.startSelectionAutoScroll(-1);
        } else {
            this.stopSelectionAutoScroll();
        }
        const anchorRow = this.selectionPressAnchor?.row ?? this.viewportSourceRows[anchorScreenRow];
        const focusRow = this.viewportSourceRows[focusScreenRow];
        if (anchorRow === undefined || focusRow === undefined) {
            return;
        }
        if (!this.textSelection && this.scrollBox.following) {
            this.selectionFollowPaused = true;
            this.selectionPausedTop = this.scrollBox.top;
            this.scrollBox.setSticky(false);
        }
        this.textSelection = {
            anchorRow,
            anchorCol: this.selectionPressAnchor?.col ?? Math.max(0, Math.floor((press.x || 1) - 1)),
            focusRow,
            focusCol: Math.max(0, Math.floor((mouse.x || 1) - 1))
        };
        this.requestSelectionRender();
    }

    /** Keep extending the selection while the pointer rests beyond the viewport edge. */
    protected startSelectionAutoScroll(direction: 1 | -1): void {
        this.selectionScrollDirection = direction;
        if (this.selectionScrollTimer || !this.mousePress) {
            return;
        }
        const tick = (): void => {
            this.selectionScrollTimer = undefined;
            if (!this.selectionScrollDirection || !this.mousePress) {
                this.stopSelectionAutoScroll();
                return;
            }
            this.selectionScrollTimer = setTimeout(tick, 60);
            (this.selectionScrollTimer as unknown as { unref?: () => void }).unref?.();
            if (!this.scrollViewport(this.selectionScrollDirection)) {
                this.stopSelectionAutoScroll();
                return;
            }
            const range = this.resolveTranscriptScreenRange();
            const visibleRows = this.viewportSourceRows.length;
            const edgeScreenRow = this.selectionScrollDirection > 0
                ? (range ? range.start : 0)
                : (range ? range.end : Math.max(0, visibleRows - 1));
            const row = this.viewportSourceRows[edgeScreenRow];
            const selection = this.textSelection;
            if (row === undefined || !selection) {
                return;
            }
            const line = this.lastFullLines[row] || '';
            this.textSelection = {
                ...selection,
                focusRow: row,
                focusCol: this.selectionScrollDirection > 0 ? 0 : getDisplayWidth(stripTerminalAnsi(line))
            };
            this.requestSelectionRender();
        };
        this.selectionScrollTimer = setTimeout(tick, 60);
        (this.selectionScrollTimer as unknown as { unref?: () => void }).unref?.();
    }

    protected stopSelectionAutoScroll(): void {
        this.selectionScrollDirection = 0;
        if (!this.selectionScrollTimer) {
            return;
        }
        clearTimeout(this.selectionScrollTimer);
        this.selectionScrollTimer = undefined;
    }

    /**
     * Restore sticky follow after a selection ends. If the user scrolled while
     * selecting, keep that reading position; otherwise jump to the latest row.
     */
    protected resumeSelectionFollow(): void {
        if (!this.selectionFollowPaused) {
            return;
        }
        this.selectionFollowPaused = false;
        const top = this.scrollBox.top;
        this.scrollBox.setSticky(true, 'bottom');
        if (top !== this.selectionPausedTop) {
            this.scrollBox.scrollTo(top);
        }
    }

    protected applyTextSelection(lines: string[]): void {
        const selection = this.textSelection;
        if (!selection) {
            return;
        }
        const start = this.normalizedTextSelection();
        if (!start) {
            return;
        }
        for (let screenRow = 0; screenRow < lines.length; screenRow++) {
            const sourceRow = this.viewportSourceRows[screenRow];
            if (sourceRow === undefined || sourceRow < start.startRow || sourceRow > start.endRow) {
                continue;
            }
            const lineWidth = getDisplayWidth(stripTerminalAnsi(lines[screenRow]));
            const from = sourceRow === start.startRow ? Math.min(start.startCol, lineWidth) : 0;
            const to = sourceRow === start.endRow ? Math.min(start.endCol, lineWidth) : lineWidth;
            if (to <= from) {
                continue;
            }
            const band = this.toastOverlayBands?.get(screenRow);
            if (!band || to <= band.start || from >= band.end) {
                lines[screenRow] = applyColumnReverse(lines[screenRow], from, to);
                continue;
            }
            // Selection is transcript chrome: never tint the toast card that
            // floats over it. Highlight the free columns on either side.
            if (from < band.start) {
                lines[screenRow] = applyColumnReverse(lines[screenRow], from, Math.min(to, band.start));
            }
            if (to > band.end) {
                lines[screenRow] = applyColumnReverse(lines[screenRow], Math.max(from, band.end), to);
            }
        }
    }

    protected normalizedTextSelection(): {
        startRow: number; startCol: number; endRow: number; endCol: number;
    } | undefined {
        const selection = this.textSelection;
        if (!selection) {
            return undefined;
        }
        const before = selection.anchorRow < selection.focusRow
            || (selection.anchorRow === selection.focusRow && selection.anchorCol <= selection.focusCol);
        return before
            ? { startRow: selection.anchorRow, startCol: selection.anchorCol, endRow: selection.focusRow, endCol: selection.focusCol }
            : { startRow: selection.focusRow, startCol: selection.focusCol, endRow: selection.anchorRow, endCol: selection.anchorCol };
    }

    getTextSelectionText(): string {
        const selection = this.normalizedTextSelection();
        if (!selection) {
            return '';
        }
        const lines: string[] = [];
        for (let row = selection.startRow; row <= selection.endRow; row++) {
            const line = this.lastFullLines[row] || '';
            const width = getDisplayWidth(stripTerminalAnsi(line));
            const rawFrom = row === selection.startRow ? Math.min(selection.startCol, width) : 0;
            const rawTo = row === selection.endRow ? Math.min(selection.endCol, width) : width;
            const from = snapColumnToGlyph(line, rawFrom, 'start');
            const to = snapColumnToGlyph(line, rawTo, 'end');
            lines.push(stripTerminalAnsi(sliceStyledColumns(line, from, to)).replace(/\s+$/, ''));
        }
        return lines.join('\n').replace(/\n+$/, '');
    }

    protected copyTextSelection(): boolean {
        const text = this.getTextSelectionText();
        if (!text) {
            return false;
        }
        this.resolveOutput()?.write(buildOsc52ClipboardSequence(text));
        this.options.onTextCopied?.(text);
        return true;
    }

    /**
     * `data-hover-reveal` bands reserve their cells but stay blank until the
     * pointer enters the nearest pointer affordance above them (the tab that
     * owns a close glyph). DOM hosts do this in CSS; a terminal only knows the
     * hovered node at paint time, so the reserved cells are painted blank and
     * the layout never shifts when the affordance appears.
     */
    protected applyHoverReveal(lines: string[], targets: TerminalClickTarget[] = this.clickTargetsCache): void {
        const hovered = this.hoverTarget?.node;
        for (const target of targets) {
            const node = target.node as ConsoleElement | undefined;
            if (!node || typeof node.getAttribute !== 'function') {
                continue;
            }
            if (String(node.getAttribute('data-hover-reveal')) !== 'true') {
                continue;
            }
            if (this.isHoverRevealActive(node, hovered, targets)) {
                continue;
            }
            const row = Math.trunc(target.y);
            const line = lines[row];
            if (!line) {
                continue;
            }
            const from = Math.max(0, target.x);
            const start = snapColumnToGlyph(line, from, 'start');
            const end = snapColumnToGlyph(line, from + Math.max(1, target.width), 'end');
            if (end <= start) {
                continue;
            }
            const middle = sliceStyledColumns(line, start, end);
            const blank = ' '.repeat(Math.max(1, getDisplayWidth(stripTerminalAnsi(middle))));
            lines[row] = `${sliceStyledColumns(line, 0, start)}${blank}${sliceStyledColumns(line, end, Number.MAX_SAFE_INTEGER)}`;
        }
    }

    protected isHoverRevealActive(node: ConsoleElement, hovered: ConsoleNode | undefined, targets: TerminalClickTarget[]): boolean {
        if (!hovered) {
            return false;
        }
        if (hovered === node) {
            return true;
        }
        // Reveal while the pointer is inside the owning pointer affordance;
        // a nested label and the close glyph itself are the same group.
        let group: ConsoleNode | null = node.parentNode;
        while (group && !targets.some(target => target.node === group)) {
            group = group.parentNode;
        }
        if (!group) {
            return false;
        }
        for (let current: ConsoleNode | null = hovered; current; current = current.parentNode) {
            if (current === group) {
                return true;
            }
        }
        return false;
    }

    protected applyHoverHighlight(lines: string[]): void {
        const target = this.hoverPaintTarget;
        const alpha = Math.max(0, Math.min(1, this.hoverAlpha));
        if (!target || alpha <= 0.01) {
            return;
        }
        // One background fade for the whole hover unit (the tab), then an
        // optional foreground pass for the nested glyph (the close turning
        // red) so the two never animate as separate controls.
        this.paintHoverBand(lines, target, alpha, this.hoverTextTarget === target ? this.hoverTextColor : undefined);
        if (this.hoverTextTarget && this.hoverTextTarget !== target && this.hoverTextColor) {
            this.paintHoverBand(lines, this.hoverTextTarget, alpha, this.hoverTextColor, true);
        }
    }

    protected paintHoverBand(
        lines: string[],
        target: TerminalClickTarget,
        alpha: number,
        text?: [number, number, number],
        keepBackground = false
    ): void {
        // Fade a neutral background instead of a hard reverse-video flip so
        // tab and close-button hover read as a transition.
        const mix = (from: number, to: number) => Math.round(from + (to - from) * alpha);
        const to = this.hoverBackgroundTo || [48, 62, 78];
        const from = this.hoverBackgroundFrom;
        const background = `\x1b[48;2;${mix(from[0], to[0])};${mix(from[1], to[1])};${mix(from[2], to[2])}m`;
        const foreground = text ? `\x1b[38;2;${text[0]};${text[1]};${text[2]}m` : '';
        for (let offset = 0; offset < Math.max(1, target.height); offset++) {
            const row = target.y + offset;
            if (row < 0 || row >= lines.length) {
                continue;
            }
            const line = lines[row] || '';
            const start = snapColumnToGlyph(line, Math.max(0, target.x), 'start');
            const end = snapColumnToGlyph(line, Math.max(0, target.x) + Math.max(1, target.width), 'end');
            if (end <= start) {
                continue;
            }
            const before = sliceStyledColumns(line, 0, start);
            const middle = sliceStyledColumns(line, start, end);
            const after = sliceStyledColumns(line, end, Number.MAX_SAFE_INTEGER);
            if (middle) {
                // Inner style segments often end with SGR reset and selected
                // tabs carry their own background; drop those so the fade owns
                // the whole hovered region. A hover foreground replaces the
                // glyph colour (tab close turns red) while keeping its shape.
                // Only a hover text colour replaces glyph colours; a plain
                // hover must keep syntax/tab-label foregrounds untouched.
                const pattern = text
                    ? /\x1b\[(?:0|39|49|3[0-7]|9[0-7]|4[0-7]|38;(?:5;\d+|2;\d+;\d+;\d+)|48;(?:5;\d+|2;\d+;\d+;\d+))m/g
                    : /\x1b\[(?:0|49|4[0-7]|48;(?:5;\d+|2;\d+;\d+;\d+))m/g;
                const painted = middle
                    .replace(pattern, match =>
                        match === '\x1b[0m' ? `\x1b[0m${foreground}${background}` : '');
                const tail = keepBackground ? background : '';
                lines[row] = `${before}${foreground}${background}${painted}\x1b[0m${tail}${after}`;
            }
        }
    }

    dispatchKey(event: { key: string; [name: string]: unknown }): boolean {
        const document = this.resolveConsoleDocument();
        const active = document?.activeElement;
        if (!active) return false;
        return active.dispatchEvent({ ...event, type: 'keydown', target: active } as unknown as Event);
    }

    protected resolveConsoleDocument() {
        const roots = Array.isArray(this.root) ? this.root : (this.root ? [this.root] : []);
        return (roots[0] as ConsoleNode | undefined)?.ownerDocument || null;
    }

    /** Whether the click landed outside an open popup band. */
    protected isClickOutsideOverlay(x: number, y: number): boolean {
        const bands = this.lastOverlayBands;
        if (!bands || !bands.size) {
            return false;
        }
        const targetRow = Math.max(0, Math.floor((y || 1) - 1) - this.getTerminalRootStartRow());
        const targetColumn = Math.max(0, Math.floor((x || 1) - 1));
        const band = bands.get(targetRow);
        return !band || targetColumn < band.start || targetColumn >= band.end;
    }

    protected hitTest(x: number, y: number): TerminalClickTarget | undefined {
        const targetRow = Math.max(0, Math.floor((y || 1) - 1) - this.getTerminalRootStartRow());
        const targetColumn = Math.max(0, Math.floor((x || 1) - 1));
        const contains = (item: TerminalClickTarget) =>
            targetColumn >= item.x && targetColumn < item.x + item.width
            && targetRow >= item.y && targetRow < item.y + item.height;
        let outermost: TerminalClickTarget | undefined;
        for (let index = this.clickTargetsCache.length - 1; index >= 0; index -= 1) {
            const item = this.clickTargetsCache[index];
            if (!contains(item)) continue;
            if (item.interactive === 'pointer') return item;
            if (!outermost) outermost = item;
        }
        return outermost;
    }

    notifyNonMouseInput(options: { keepSelection?: boolean } = {}): boolean {
        if (this.textSelection && !options.keepSelection) {
            this.textSelection = undefined;
            this.resumeSelectionFollow();
            this.requestRender();
        }
        if (!this.mouseHandedOff) {
            return false;
        }
        this.clearMouseReclaim();
        this.mouseHandedOff = false;
        this.resolveOutput()?.write(TERMINAL_ENABLE_MOUSE_TRACKING_SEQUENCE);
        this.flushDeferredHandoffRender();
        return true;
    }

    protected scheduleMouseReclaim(): void {
        this.clearMouseReclaim();
        this.reclaimTimer = setTimeout(() => {
            this.reclaimTimer = undefined;
            this.reclaimMouseTracking();
        }, this.resolveMouseHandoffReclaimMs());
        this.reclaimTimer.unref?.();
    }

    /**
     * Apply a queued reading distance once the target transcript metrics are
     * available. Called from every viewport branch so a pending tab restore can
     * never leak into a later unrelated layout.
     */
    protected applyPendingViewportOffset(): void {
        if (this.pendingViewportRow !== undefined) {
            const row = this.pendingViewportRow;
            this.pendingViewportRow = undefined;
            this.pendingViewportOffset = undefined;
            this.scrollBox.scrollTo(Math.max(0, Math.floor(row)));
            return;
        }
        if (this.pendingViewportOffset === undefined) {
            return;
        }
        const offset = this.pendingViewportOffset;
        this.pendingViewportOffset = undefined;
        this.scrollBox.scrollTo(this.scrollBox.maxTop - Math.max(0, Math.floor(offset)));
    }

    /**
     * Pull the `toast` region out of the layout so it does not take footer rows.
     * Returns a layout copy without the region plus the rows/click targets to
     * paint over the transcript; the renderer's own layout object stays intact
     * (a surface may render the same layout twice, e.g. when a frame is queued).
     */
    protected extractToastOverlay(layout: ReturnType<TuiTerminalSurfaceRenderer['renderToTuiLayout']>): {
        layout: ReturnType<TuiTerminalSurfaceRenderer['renderToTuiLayout']>;
        overlay?: { lines: string[]; clickTargets: TerminalClickTarget[] };
    } {
        const height = this.resolveHeight();
        const nativeScrollback = typeof this.options.nativeScrollback === 'function'
            ? this.options.nativeScrollback()
            : this.options.nativeScrollback === true;
        const regions = layout.regions || [];
        const region = !height || nativeScrollback || !this.isScrollViewportEnabled()
            ? undefined
            : regions.find(entry => entry.id === 'toast' && entry.endRow > entry.startRow);
        if (!region) {
            return { layout };
        }
        const overlayHeight = region.endRow - region.startRow;
        const lines = (layout.lines || []).slice(region.startRow, region.endRow);
        const shift = (row: number): number => row >= region.endRow ? row - overlayHeight : row;
        const clickTargets = (layout.clickTargets || [])
            .filter(target => target.y >= region.startRow && target.y < region.endRow)
            .map(target => ({ ...target, y: target.y - region.startRow }));
        return {
            layout: {
                ...layout,
                lines: [
                    ...(layout.lines || []).slice(0, region.startRow),
                    ...(layout.lines || []).slice(region.endRow)
                ],
                regions: regions
                    .filter(entry => entry !== region)
                    .map(entry => entry.startRow >= region.endRow
                        ? { ...entry, startRow: shift(entry.startRow), endRow: shift(entry.endRow) }
                        : entry),
                cursorTargets: (layout.cursorTargets || [])
                    .filter(target => target.row < region.startRow || target.row >= region.endRow)
                    .map(target => target.row >= region.endRow ? { ...target, row: shift(target.row) } : target),
                clickTargets: (layout.clickTargets || [])
                    .filter(target => target.y < region.startRow || target.y >= region.endRow)
                    .map(target => target.y >= region.endRow ? { ...target, y: shift(target.y) } : target)
            },
            overlay: { lines, clickTargets }
        };
    }

    /**
     * A flat dialog paints its close glyph on the first content row, which
     * leaves a lone ✕ floating above the title. Fold that row into the next
     * content row so the close sits in the header's top-right corner. A title
     * that already reaches that column band keeps its dedicated row.
     */
    private foldDialogCloseRow(lines: string[], targets: TerminalClickTarget[]): TerminalClickTarget[] {
        if (lines.length < 2 || !targets.length) {
            return targets;
        }
        const closeTarget = targets.find(target => {
            const className = String((target.node as any)?.getAttribute?.('class') || '');
            return target.height === 1 && /(?:^|\s)dialog-close(?:\s|$)/.test(className);
        });
        if (!closeTarget) {
            return targets;
        }
        const closeRow = closeTarget.y;
        if (closeRow < 0 || closeRow >= lines.length) {
            return targets;
        }
        const label = String((closeTarget.node as any)?.textContent || '').trim();
        const closeText = stripTerminalAnsi(lines[closeRow] || '')
            .replace(/^[\s│┃║|]+|[\s│┃║|]+$/g, '');
        if (!label || closeText !== label) {
            return targets;
        }
        let targetRow = closeRow + 1;
        while (targetRow < lines.length && !stripTerminalAnsi(lines[targetRow] || '').trim()) {
            targetRow += 1;
        }
        if (targetRow >= lines.length) {
            return targets;
        }
        const plainTarget = stripTerminalAnsi(lines[targetRow] || '');
        const lineWidth = getDisplayWidth(plainTarget);
        const glyphWidth = Math.max(1, Math.floor(closeTarget.width) || 1);
        const startColumn = Math.max(0, closeTarget.x - 1);
        const endColumn = Math.min(lineWidth, closeTarget.x + glyphWidth + 1);
        if (closeTarget.x < 1 || closeTarget.x + glyphWidth > lineWidth) {
            return targets;
        }
        // Do not paint over body text that already reaches the close column.
        const prefixText = sliceByDisplayWidth(plainTarget, startColumn);
        const bandText = sliceByDisplayWidth(plainTarget, endColumn).slice(prefixText.length);
        if (bandText.trim()) {
            return targets;
        }
        lines[targetRow] = overlayStyledLine(lines[targetRow], lines[closeRow], startColumn, endColumn);
        lines.splice(closeRow, 1);
        const foldedY = closeRow < targetRow ? targetRow - 1 : targetRow;
        return targets.map(target => target === closeTarget
            ? { ...target, y: foldedY }
            : target.y > closeRow ? { ...target, y: target.y - 1 } : target);
    }

    /**
     * Paint toast rows over the transcript, bottom-aligned above the footer and
     * only across the toast's own columns, so the conversation stays readable
     * behind and beside it and the layout never shifts.
     */
    protected applyToastOverlay(
        viewport: { lines: string[]; regions: TerminalRenderRegion[]; clickTargets: TerminalClickTarget[] },
        overlay?: { lines: string[]; clickTargets: TerminalClickTarget[] },
        width = this.resolveWidth()
    ): void {
        this.toastOverlayBands = undefined;
        if (!overlay || !overlay.lines.length) {
            return;
        }
        const lines = viewport.lines;
        const height = this.resolveHeight();
        if (!height || lines.length < height) {
            return;
        }
        const bounds = resolveStyledColumnBounds(overlay.lines);
        // The toast card is centered by the block layout; slide it to the right
        // edge so alerts stack in the corner (transcript stays readable left).
        const shift = bounds && width > 0 ? Math.max(0, (width - 1) - bounds.end) : 0;
        const startColumn = (bounds?.start ?? 0) + shift;
        const endColumn = (bounds?.end ?? width) + shift;
        const footerRows = (viewport.regions || [])
            .filter(region => region.id === 'footer')
            .map(region => region.startRow);
        const footerStart = footerRows.length ? Math.min(...footerRows) : lines.length;
        const start = Math.max(0, Math.min(footerStart - overlay.lines.length, lines.length - overlay.lines.length));
        const bands = new Map<number, { start: number; end: number }>();
        overlay.lines.forEach((line, index) => {
            const row = start + index;
            if (row >= 0 && row < lines.length) {
                const shiftedLine = shift ? `${' '.repeat(shift)}${line}` : line;
                lines[row] = overlayStyledLine(lines[row] || '', shiftedLine, startColumn, endColumn);
                bands.set(row, { start: startColumn, end: endColumn });
            }
        });
        this.toastOverlayBands = bands;
        viewport.clickTargets = [
            ...(viewport.clickTargets || []),
            ...overlay.clickTargets.map(target => ({ ...target, x: target.x + shift, y: target.y + start }))
        ];
    }

    protected resolveViewportLayout(layout: ReturnType<TuiTerminalSurfaceRenderer['renderToTuiLayout']>, width = this.resolveWidth()): {
        lines: string[];
        regions: TerminalRenderRegion[];
        cursorTargets: TerminalCursorTarget[];
        clickTargets: TerminalClickTarget[];
        overlayBands?: Map<number, { start: number; end: number }>;
        sourceRows?: Array<number | undefined>;
    } {
        this.viewportTranscriptRange = undefined;
        this.viewportNoticeBounds = undefined;
        const nativeScrollback = typeof this.options.nativeScrollback === 'function'
            ? this.options.nativeScrollback()
            : this.options.nativeScrollback === true;
        const height = this.resolveHeight();
        const scrollRegionId = this.options.scrollRegionId || 'transcript';
        const footerRegionId = this.options.footerRegionId || 'footer';
        const footerMargin = this.resolveFooterBottomMargin();
        // Dialogs are composited by mode: viewport floats them above the
        // composer, native scrollback appends them below the footer.
        const dialogRegion = height
            ? (layout.regions || []).find(region => region.id === 'dialog' || region.id === 'menu')
            : undefined;
        const dialogIsMenu = dialogRegion?.id === 'menu';
        const dialogLines = dialogRegion
            ? (layout.lines || []).slice(dialogRegion.startRow, dialogRegion.endRow)
            : [];
        // Menus emit a trailing blank row from their select core; drop it so
        // the last option sits directly on the composer's top edge.
        if (dialogRegion?.id === 'menu') {
            while (dialogLines.length && !stripTerminalAnsi(dialogLines[dialogLines.length - 1]).trim()) {
                dialogLines.pop();
            }
        }
        const dialogClickTargets = dialogRegion
            ? (layout.clickTargets || []).filter(target => target.y >= dialogRegion.startRow && target.y < dialogRegion.endRow)
                .map(target => ({ ...target, y: target.y - dialogRegion.startRow }))
            : [];
        // The close is part of the header row, not an extra floating row.
        const foldedDialogClickTargets = this.foldDialogCloseRow(dialogLines, dialogClickTargets);
        const dialogHeight = dialogLines.length;
        // The full region may carry a trailing blank row that the menu core
        // renders as composer spacing. Extraction removes every region row, so
        // following regions/cursor/click targets must shift by that full
        // height; using the trimmed paint height left the footer one row lower
        // and could put a popup over the composer's prompt row.
        const dialogRegionHeight = dialogRegion ? dialogRegion.endRow - dialogRegion.startRow : 0;
        // Menus carry a trailing composer-spacing row; their extraction removes
        // it and following regions must shift by the full region height.
        // Dialogs keep the established trimmed-height shift so their overlay
        // never animates the transcript's scroll position.
        const dialogShiftHeight = dialogIsMenu ? dialogRegionHeight : dialogHeight;
        const dialogBounds = resolveStyledColumnBounds(dialogLines);
        const dialogStartColumn = dialogBounds?.start ?? 0;
        const dialogEndColumn = dialogBounds?.end ?? 0;
        const dialogWidth = dialogEndColumn - dialogStartColumn;
        // A max-width dialog region is laid out at the left edge; center its
        // glyph band in the viewport without repainting the side columns.
        const dialogShift = dialogWidth > 0
            ? Math.max(0, Math.floor((width - dialogWidth) / 2) - dialogStartColumn)
            : 0;
        let allLines = layout.lines || [];
        let allRegions = layout.regions || [];
        let baseCursorTargets = (layout.cursorTargets || []).slice();
        let baseClickTargets = (layout.clickTargets || []).slice();
        if (dialogRegion) {
            allLines = [
                ...allLines.slice(0, dialogRegion.startRow),
                ...allLines.slice(dialogRegion.endRow)
            ];
            allRegions = allRegions
                .filter(region => region !== dialogRegion)
                .map(region => region.startRow >= dialogRegion.endRow
                    ? { ...region, startRow: region.startRow - dialogShiftHeight, endRow: region.endRow - dialogShiftHeight }
                    : region);
            baseCursorTargets = baseCursorTargets
                .filter(target => !(target.row >= dialogRegion.startRow && target.row < dialogRegion.endRow))
                .map(target => target.row >= dialogRegion.endRow ? { ...target, row: target.row - dialogShiftHeight } : target);
            baseClickTargets = baseClickTargets
                .filter(target => !(target.y >= dialogRegion.startRow && target.y < dialogRegion.endRow))
                .map(target => target.y >= dialogRegion.endRow ? { ...target, y: target.y - dialogShiftHeight } : target);
        }
        const fitViewportHeight = (lines: string[]): string[] => {
            if (nativeScrollback || !height) {
                return lines;
            }
            const fitted = lines.slice(0, height);
            while (fitted.length < height) {
                fitted.push('');
            }
            return fitted;
        };
        const composeDialogOverlay = (result: { lines: string[]; regions: TerminalRenderRegion[]; cursorTargets: TerminalCursorTarget[]; clickTargets: TerminalClickTarget[]; sourceRows?: Array<number | undefined> }) => {
            if (!dialogLines.length || !height) {
                return { ...result, lines: fitViewportHeight(result.lines) };
            }
            const footerRegions = result.regions.filter(region => region.id === footerRegionId);
            const shiftedLines = dialogLines.map(line => dialogShift ? `${' '.repeat(dialogShift)}${line}` : line);
            // Both layouts composite popups as floating overlays. Native
            // scrollback still renders the whole stream, so its overlay anchors
            // to the visible screen window (the last terminal rows) instead of
            // consuming transcript rows below the composer.
            const visibleTop = nativeScrollback ? Math.max(0, result.lines.length - height) : 0;
            const visibleBottom = nativeScrollback ? result.lines.length : height;
            // Select menus sit directly on the composer's top edge so the
            // panel looks attached to the input; other dialogs stay above the
            // whole footer. Both anchor by the bottom edge.
            const footerStart = footerRegions.length ? Math.min(...footerRegions.map(region => region.startRow)) : height;
            const composerStart = footerRegions.length ? Math.max(...footerRegions.map(region => region.startRow)) : height;
            // The composer shell is an explicit `input` region, so the popup
            // anchors to the panel edge instead of guessing the prompt glyph.
            // A wrapped/multiline composer, a themed prompt or extra padding
            // must never make the menu spill over the text being typed.
            const inputRegion = (result.regions || []).find(region => region.id === 'input');
            const inputTop = inputRegion
                ? Math.max(0, Math.min(result.lines.length, inputRegion.startRow))
                : -1;
            // A menu ends on the row above the prompt text, leaving the whole
            // composer (including its padding) visible.
            let promptRow = -1;
            for (let row = Math.max(0, (inputTop >= 0 ? inputTop : composerStart) - 2); row < Math.min(composerStart + 3, result.lines.length); row++) {
                const text = stripTerminalAnsi(result.lines[row] || '')
                    .trimStart()
                    .replace(/^[│┃║]\s*/, '');
                if (text.startsWith('>')) {
                    promptRow = row;
                    break;
                }
            }
            const anchorRow = dialogIsMenu
                ? (inputTop >= 0 ? inputTop : (promptRow > 0 ? promptRow - 1 : composerStart))
                : footerStart;
            // Never draw over the header (session tabs): on very short terminals
            // clamping to 0 corrupted the strip while the dialog was open.
            const headerRegion = (result.regions || []).find(region => region.id === 'header');
            const headerRows = headerRegion ? Math.max(0, headerRegion.endRow) : 0;
            // Never draw above the visible window (scrollback history is
            // already written) or over the header when it is on screen.
            const topBoundary = Math.max(visibleTop, headerRows);
            // Menus stay above the composer. Dialogs that are taller than the
            // space above the footer may cover the footer (per the overlay
            // contract) so long content such as pairing links is never clipped;
            // content beyond the whole visible window is still bounded.
            const aboveFooterRows = Math.max(0, Math.min(visibleBottom, anchorRow) - topBoundary);
            const fullRows = Math.max(0, visibleBottom - topBoundary);
            const availableRows = !dialogIsMenu && shiftedLines.length > aboveFooterRows
                ? fullRows
                : aboveFooterRows;
            const visibleLines = shiftedLines.length > availableRows
                ? shiftedLines.slice(0, availableRows)
                : shiftedLines;
            const visibleHeight = visibleLines.length;
            // Menus stay attached to the composer. Dialogs are free-standing
            // chrome and open centered in the window area above the composer
            // (the header/tab strip stays visible, the input never moves).
            const centeredStart = topBoundary + Math.floor(Math.max(0, availableRows - visibleHeight) / 2);
            const start = dialogIsMenu
                ? Math.max(
                    topBoundary,
                    Math.min(anchorRow - visibleHeight, Math.max(topBoundary, visibleBottom - visibleHeight))
                )
                : Math.max(topBoundary, Math.min(centeredStart, anchorRow - visibleHeight));
            const lines = result.lines.slice();
            while (lines.length < height) {
                lines.push('');
            }
            const overlayBands = new Map<number, { start: number; end: number }>();
            // Dim the visible transcript behind modal chrome so the popup reads
            // as a raised card instead of blending into conversation rows.
            if (visibleHeight > 0 && width > 0) {
                const scrimStart = Math.max(0, visibleTop, headerRows);
                const scrimEnd = Math.min(lines.length, visibleBottom, footerStart);
                for (let row = scrimStart; row < scrimEnd; row += 1) {
                    lines[row] = applyDialogScrim(lines[row] || '', width);
                    overlayBands.set(row, { start: 0, end: width });
                }
            }
            visibleLines.forEach((line, index) => {
                const row = start + index;
                if (row < 0 || row >= lines.length) {
                    return;
                }
                const base = lines[row] || '';
                const bandStart = dialogStartColumn + dialogShift;
                const bandEnd = dialogEndColumn + dialogShift;
                lines[row] = overlayStyledLine(base, line, bandStart, bandEnd);
                const existing = overlayBands.get(row);
                overlayBands.set(row, existing
                    ? { start: Math.min(existing.start, bandStart), end: Math.max(existing.end, bandEnd) }
                    : { start: bandStart, end: bandEnd });
            });
            const clickTargets = result.clickTargets
                .filter(target => !(target.y >= start && target.y < start + visibleHeight))
                .concat(foldedDialogClickTargets
                    .filter(target => target.y < visibleHeight)
                    .map(target => ({ ...target, x: target.x + dialogShift, y: start + target.y })));
            const lastPromptRow = (() => {
                for (let row = lines.length - 1; row >= 0; row--) {
                    const text = stripTerminalAnsi(lines[row] || '')
                        .trimStart()
                        .replace(/^[│┃║]\s*/, '');
                    if (text.startsWith('>')) {
                        return row;
                    }
                }
                return -1;
            })();
            const cursorTargets = result.cursorTargets
                // The dialog extraction shifts footer rows up; keep the input
                // target and remap it to the rendered prompt row so the caret
                // cannot fall to the row below the composer.
                .filter(target => (target as any).id === 'input' || !(target.row >= start && target.row < start + visibleHeight))
                .map(target => (target as any).id === 'input' && lastPromptRow >= 0 ? { ...target, row: lastPromptRow } : target);
            return { lines: fitViewportHeight(lines), regions: result.regions, cursorTargets, clickTargets, overlayBands, sourceRows: result.sourceRows };
        };
        const scrollRegion = allRegions.find(region => region.id === scrollRegionId);
        const footerRegion = allRegions.find(region => region.id === footerRegionId);
        this.lastAvailableRows = height && scrollRegion && footerRegion && footerRegion.startRow > scrollRegion.startRow
            ? Math.max(0, height - scrollRegion.startRow - (allLines.length - footerRegion.startRow))
            : (height || 0);
        if (nativeScrollback) {
            this.maxScrollOffsetRows = 0;
            this.applyPendingViewportOffset();
            this.scrollOffsetRows = 0;
            return composeDialogOverlay({
                lines: allLines,
                regions: allRegions,
                cursorTargets: baseCursorTargets,
                clickTargets: baseClickTargets,
                sourceRows: allLines.map((_line, index) => index)
            });
        }
        if (!height) {
            this.maxScrollOffsetRows = 0;
            this.applyPendingViewportOffset();
            this.scrollOffsetRows = 0;
            return composeDialogOverlay({
                lines: allLines,
                regions: allRegions,
                cursorTargets: baseCursorTargets,
                clickTargets: baseClickTargets,
                sourceRows: allLines.map((_line, index) => index)
            });
        }
        if (!scrollRegion || !footerRegion || footerRegion.startRow <= scrollRegion.startRow) {
            if (allLines.length <= height) {
                this.maxScrollOffsetRows = 0;
                this.applyPendingViewportOffset();
                this.scrollOffsetRows = 0;
                // With no transcript rows (empty session) the footer would sit
                // at the top and leave no room for a popup above the composer.
                // Bottom-align it like the normal viewport path.
                const footerStart = footerRegion ? Math.max(0, Math.min(allLines.length, footerRegion.startRow)) : allLines.length;
                const footerRows = allLines.length - footerStart;
                const fillerRows = Math.max(0, height - allLines.length
                    - (footerRows > 0 ? footerMargin : 0));
                if (footerStart < allLines.length && fillerRows > 0) {
                    const shift = (row: number): number => row >= footerStart ? row + fillerRows : row;
                    return composeDialogOverlay({
                        lines: [
                            ...allLines.slice(0, footerStart),
                            ...Array.from({ length: fillerRows }, () => ''),
                            ...allLines.slice(footerStart)
                        ],
                        regions: allRegions.map(region => ({
                            id: region.id,
                            // A region that merely ends on the footer boundary
                            // (session tabs) must not be stretched by filler.
                            startRow: region.startRow >= footerStart ? region.startRow + fillerRows : region.startRow,
                            endRow: region.endRow > footerStart ? region.endRow + fillerRows : region.endRow
                        })),
                        cursorTargets: baseCursorTargets.map(target => ({ ...target, row: shift(target.row) })),
                        clickTargets: baseClickTargets.map(target => ({ ...target, y: shift(target.y) })),
                        sourceRows: allLines.map((_line, index) => index)
                    });
                }
                return composeDialogOverlay({
                    lines: allLines,
                    regions: allRegions,
                    cursorTargets: baseCursorTargets,
                    clickTargets: baseClickTargets,
                    sourceRows: allLines.map((_line, index) => index)
                });
            }
            const start = Math.max(0, allLines.length - height
                + (footerRegion && footerRegion.startRow < allLines.length ? footerMargin : 0));
            const mapRow = (row: number): number | undefined => row >= start ? row - start : undefined;
            this.maxScrollOffsetRows = this.isScrollViewportEnabled() ? start : 0;
            this.applyPendingViewportOffset();
            this.scrollOffsetRows = this.scrollBox.maxTop - this.scrollBox.top;
            return composeDialogOverlay({
                lines: allLines.slice(start),
                regions: allRegions.flatMap(region => {
                    const regionStart = mapRow(Math.max(start, region.startRow));
                    const regionEnd = mapRow(Math.max(start, region.endRow - 1));
                    return regionStart === undefined || regionEnd === undefined
                        ? [] : [{ id: region.id, startRow: regionStart, endRow: regionEnd + 1 }];
                }),
                cursorTargets: baseCursorTargets.flatMap(target => {
                    const row = mapRow(target.row);
                    return row === undefined ? [] : [{ ...target, row }];
                }),
                clickTargets: baseClickTargets.flatMap(target => {
                    const row = mapRow(target.y);
                    return row === undefined ? [] : [{ ...target, y: row }];
                }),
                sourceRows: allLines.slice(start).map((_line, index) => start + index)
            });
        }
        const prefix = allLines.slice(0, scrollRegion.startRow);
        const transcript = allLines.slice(scrollRegion.startRow, footerRegion.startRow);
        const footer = allLines.slice(footerRegion.startRow);
        const availableRows = Math.max(0, height - prefix.length - footer.length
            - (footer.length ? footerMargin : 0));
        // A dialog is chrome, not transcript content. Keep the user's distance
        // from the latest row when only the overlay changes (opening/closing a
        // menu or a tall /web QR panel must not move the scrollbar).
        const previousTop = this.scrollBox.top;
        const previousOffset = this.scrollBox.maxTop - this.scrollBox.top;
        const previousContentRows = this.scrollBox.contentHeight;
        this.scrollBox.setMetrics(transcript.length, this.isScrollViewportEnabled() ? availableRows : transcript.length);
        // Opening/closing a popup is chrome, not new conversation content.
        // Extract/reinsert may change the transcript or viewport row count, so
        // the equality guard alone would drop the reading row and let sticky
        // follow snap the transcript to the bottom.
        // A disappearing transcript row without new messages is chrome
        // (an overlay opening hides a panel/brand row); keep the reading row.
        const chromeFrame = !!dialogRegion || this.viewportChromeActive || transcript.length < previousContentRows;
        this.viewportChromeActive = !!dialogRegion;
        if (previousContentRows === transcript.length || chromeFrame) {
            this.scrollBox.scrollTo(this.scrollBox.maxTop - previousOffset);
        }
        if (this.viewportPrependPending) {
            this.viewportPrependPending = false;
            // At the very top we want to reveal the newly loaded page; while
            // reading lower, add the prepended rows to keep the same text under
            // the cursor instead of letting the transcript jump.
            if (previousTop > 0 && transcript.length > previousContentRows) {
                this.scrollBox.scrollTo(previousTop + (transcript.length - previousContentRows));
            }
        }
        this.applyPendingViewportOffset();
        this.maxScrollOffsetRows = this.scrollBox.maxTop;
        this.scrollOffsetRows = this.scrollBox.maxTop - this.scrollBox.top;
        const end = Math.max(0, transcript.length - this.scrollOffsetRows);
        const start = Math.max(0, end - availableRows);
        const visibleTranscript = transcript.slice(start, end);
        const fillerRows = Math.max(0, availableRows - visibleTranscript.length);
        const transcriptAbsoluteStart = scrollRegion.startRow + start;
        const transcriptAbsoluteEnd = scrollRegion.startRow + end;
        const footerOutputStart = prefix.length + fillerRows + visibleTranscript.length;
        const mapRow = (row: number): number | undefined => {
            if (row >= transcriptAbsoluteStart && row < transcriptAbsoluteEnd) {
                return prefix.length + fillerRows + row - transcriptAbsoluteStart;
            }
            if (row >= footerRegion.startRow) {
                return footerOutputStart + row - footerRegion.startRow;
            }
            if (row < scrollRegion.startRow) {
                return row;
            }
            return undefined;
        };
        const cursorTargets = baseCursorTargets.flatMap(target => {
            const row = mapRow(target.row);
            return row === undefined ? [] : [{ ...target, row }];
        });
        const clickTargets = baseClickTargets.flatMap(target => {
            const rows = Array.from({ length: Math.max(1, target.height) }, (_value, index) => mapRow(target.y + index))
                .filter((row): row is number => row !== undefined);
            if (!rows.length) return [];
            return [{ ...target, y: Math.min(...rows), height: Math.max(...rows) - Math.min(...rows) + 1 }];
        });
        const regions = allRegions.flatMap(region => {
            const startRow = mapRow(region.startRow);
            const endRow = mapRow(Math.max(region.startRow, region.endRow - 1));
            if (startRow === undefined || endRow === undefined) return [];
            return [{ id: region.id, startRow, endRow: endRow + 1 }];
        });
        if (visibleTranscript.length) {
            this.viewportTranscriptRange = {
                start: prefix.length + fillerRows,
                end: prefix.length + fillerRows + visibleTranscript.length - 1
            };
        }
        const sourceRows: Array<number | undefined> = [
            ...prefix.map((_line, index) => index),
            ...Array.from({ length: fillerRows }, () => undefined as number | undefined),
            ...visibleTranscript.map((_line, index) => scrollRegion.startRow + start + index),
            ...footer.map((_line, index) => footerRegion.startRow + index)
        ];
        const viewportLines = [...prefix, ...Array.from({ length: fillerRows }, () => ''), ...visibleTranscript, ...footer];
        // The floating "back to latest" affordance is chrome: it is painted
        // over the last visible transcript row and never consumes a layout row.
        // A dialog/menu already owns the overlay band, so it hides then.
        if (!dialogRegion && availableRows > 0 && visibleTranscript.length) {
            const noticeRow = prefix.length + fillerRows + visibleTranscript.length - 1;
            this.paintViewportNotice(viewportLines, width, noticeRow);
        }
        return composeDialogOverlay({
            lines: viewportLines,
            regions,
            cursorTargets,
            clickTargets,
            sourceRows
        });
    }

    /**
     * Paint the localized "back to latest" affordance at the right edge of the
     * last visible transcript row. The surface owns scroll state, so the click
     * can resume following without a host round-trip; the host supplies only
     * the localized label/count.
     */
    protected paintViewportNotice(lines: string[], width: number, row: number): void {
        if (this.scrollOffsetRows <= 0 || row < 0 || row >= lines.length || width <= 2) {
            return;
        }
        const label = String(this.options.viewportNotice?.() || '').trim();
        if (!label) {
            return;
        }
        const text = ` ${label} `;
        const fitted = getDisplayWidth(text) > width - 2 ? sliceByDisplayWidth(text, Math.max(1, width - 2)) : text;
        const textWidth = getDisplayWidth(fitted);
        if (textWidth <= 0) {
            return;
        }
        const start = Math.max(0, width - textWidth - 1);
        const end = Math.min(width, start + textWidth);
        const style = this.viewportNoticeHover ? '\x1b[1m\x1b[7m' : '\x1b[7m';
        const overlay = `${' '.repeat(start)}${style}${fitted}\x1b[0m`;
        lines[row] = overlayStyledLine(lines[row] || '', overlay, start, end);
        this.viewportNoticeBounds = { row, start, end };
    }

    /** Whether a 1-based terminal pointer cell is inside the affordance. */
    protected hitViewportNotice(x: number, y: number): boolean {
        const bounds = this.viewportNoticeBounds;
        if (!bounds) {
            return false;
        }
        const row = Math.max(0, Math.floor((y || 1) - 1) - this.getTerminalRootStartRow());
        const column = Math.max(0, Math.floor((x || 1) - 1));
        return row === bounds.row && column >= bounds.start && column < bounds.end;
    }

    protected setViewportNoticeHover(hover: boolean): boolean {
        if (this.viewportNoticeHover === hover) {
            return false;
        }
        this.viewportNoticeHover = hover;
        this.requestRender();
        return true;
    }

    /** Resume following the latest row after the affordance was activated. */
    protected resumeViewportFollow(): void {
        this.scrollBox.scrollToEdge('end');
        this.scrollOffsetRows = this.scrollBox.maxTop - this.scrollBox.top;
        this.viewportNoticeBounds = undefined;
        this.viewportNoticeHover = false;
        this.options.onViewportResume?.();
        this.requestRender();
    }

    protected resolveFooterBottomMargin(): number {
        const configured = typeof this.options.footerBottomMargin === 'function'
            ? this.options.footerBottomMargin()
            : this.options.footerBottomMargin;
        return typeof configured === 'number' && Number.isFinite(configured)
            ? Math.max(0, Math.floor(configured))
            : DEFAULT_FOOTER_BOTTOM_MARGIN_ROWS;
    }

    protected resolveHeight(): number | undefined {
        const configured = typeof this.options.height === 'function' ? this.options.height() : this.options.height;
        return typeof configured === 'number' && Number.isFinite(configured)
            ? Math.max(1, Math.floor(configured))
            : undefined;
    }

    protected isScrollViewportEnabled(): boolean {
        const configured = this.options.scrollViewport;
        return typeof configured === 'function' ? configured() !== false : configured !== false;
    }

    protected reclaimMouseTracking(): void {
        this.clearMouseReclaim();
        if (!this.mouseHandedOff) {
            return;
        }
        this.mouseHandedOff = false;
        this.resolveOutput()?.write(TERMINAL_ENABLE_MOUSE_TRACKING_SEQUENCE);
        this.flushDeferredHandoffRender();
    }

    /** Flush a render that was deferred while a native selection was in progress. */
    protected flushDeferredHandoffRender(): void {
        if (this.pendingRenderDuringHandoff) {
            this.pendingRenderDuringHandoff = false;
            this.requestRender();
        }
    }

    protected clearMouseReclaim(): void {
        if (this.reclaimTimer) {
            clearTimeout(this.reclaimTimer);
            this.reclaimTimer = undefined;
        }
    }

    protected resolveMouseHandoffReclaimMs(): number {
        const configured = typeof this.options.mouseHandoffReclaimMs === 'number'
            ? this.options.mouseHandoffReclaimMs
            : TUI_MOUSE_HANDOFF_RECLAIM_MS;
        return Math.max(50, configured);
    }

    protected isTuiMouseDrag(press: { x: number; y: number }, current: { x: number; y: number }): boolean {
        return Math.abs(current.x - press.x) >= TUI_MOUSE_DRAG_THRESHOLD
            || Math.abs(current.y - press.y) >= TUI_MOUSE_DRAG_THRESHOLD;
    }

    protected handOffMouseSelection(): void {
        this.mousePress = undefined;
        this.mouseHandedOff = true;
        this.terminalSelectionMayExist = true;
        this.resolveOutput()?.write(TERMINAL_DISABLE_MOUSE_TRACKING_SEQUENCE);
        this.scheduleMouseReclaim();
    }

    protected clearTerminalSelection(): void {
        this.terminalSelectionMayExist = false;
        if (this.destroyed || this.options.mouseTrackingEnabled === false) {
            return;
        }
        const output = this.resolveOutput();
        if (!output) {
            return;
        }
        // Terminate a stale native selection after a completed click. Emulators
        // like xterm.js clear the selection whenever the application changes the
        // mouse tracking protocol, so cycling tracking off/on deselects without
        // leaving the terminal in a handed-off state; terminals that keep the
        // selection through mode changes simply ignore the cycle.
        output.write(TERMINAL_DISABLE_MOUSE_TRACKING_SEQUENCE + TERMINAL_ENABLE_MOUSE_TRACKING_SEQUENCE);
    }

    protected isPrimaryMouseRelease(mouse?: SelectMenuMouseEvent): boolean {
        if (!mouse?.release) {
            return false;
        }
        const button = Math.max(0, Math.floor(mouse.button || 0));
        const motionOrWheelMask = 0b1100000;
        return (button & motionOrWheelMask) === 0 && (button & 0b11) === 0;
    }

    destroy(): void {
        this.destroyed = true;
        this.clearMouseReclaim();
        this.detach();
        this.unbindOutputResize();
    }

    protected resolveWidth(): number {
        const configured = typeof this.options.width === 'function'
            ? this.options.width()
            : this.options.width;
        return Math.max(1, Math.floor(configured || DEFAULT_TERMINAL_COLUMNS));
    }

    protected resolvePlaceCursor(): boolean {
        return typeof this.options.placeCursor === 'function'
            ? this.options.placeCursor()
            : this.options.placeCursor !== false;
    }

    protected resolveCursorMode(): 'prompt' | 'bottom' {
        const value = typeof this.options.cursorMode === 'function'
            ? this.options.cursorMode()
            : this.options.cursorMode;
        return value || 'prompt';
    }

    protected resolveStablePrefixRows(lines: string[], regions: TerminalRenderRegion[] = []): number {
        const regionIds = this.resolveStableRegionIds();
        if (regionIds.length) {
            const matching = regions
                .filter(region => regionIds.includes(region.id))
                .sort((left, right) => left.startRow - right.startRow)[0];
            if (matching) {
                return Math.max(0, Math.min(matching.startRow, lines.length));
            }
        }
        const configured = typeof this.options.stablePrefixRows === 'function'
            ? this.options.stablePrefixRows(lines)
            : this.options.stablePrefixRows;
        return Math.max(0, Math.min(Math.floor(configured || 0), lines.length));
    }

    protected resolveStableRegionIds(): string[] {
        const configured = this.options.stableRegionId;
        return (Array.isArray(configured) ? configured : [configured])
            .map(value => String(value || '').trim())
            .filter(Boolean);
    }

    protected resolveOutput(): ConsoleTerminalOutputLike | undefined {
        return this.options.output || resolveConsoleHostProcess()?.stdout;
    }

    protected bindOutputResize(): void {
        const output = this.resolveOutput();
        if (!output?.on || this.outputResizeListener) {
            return;
        }
        this.outputResizeListener = () => this.requestRender();
        output.on('resize', this.outputResizeListener);
    }

    protected unbindOutputResize(): void {
        const output = this.resolveOutput();
        if (!output?.off || !this.outputResizeListener) {
            this.outputResizeListener = undefined;
            return;
        }
        output.off('resize', this.outputResizeListener);
        this.outputResizeListener = undefined;
    }
}

export interface TerminalRenderedWindow {
    lines: string[];
    startRow: number;
    totalRows: number;
}

export interface TerminalSizeLike {
    columns?: number;
    rows?: number;
}

export interface TerminalSize {
    columns: number;
    rows: number;
}

export interface TerminalBlockRenderOptions {
    width: number;
    frame?: boolean;
    shellCodes?: string[];
    lineCodes?: string[];
    paint?: (value: string, ...codes: string[]) => string;
}

export interface TerminalCleanupOptions {
    reset?: string;
    alternateScreen?: boolean;
    preserveScreen?: boolean;
    clearScrollback?: boolean;
    retainedLines?: string[];
    paintedLineCount?: number;
    terminalRows?: number;
    currentRow?: number;
    cursorRowOffset?: number;
}

export interface TerminalCursorTarget {
    row: number;
    column: number;
}

export interface TerminalCursorSequenceOptions {
    target: TerminalCursorTarget;
    width: number;
    renderedLineCount?: number;
    currentRow?: number;
    mode?: 'absolute' | 'flow' | 'line' | 'relative';
}

export interface TerminalMenuStateLike {
    title?: string | null;
}

export interface TerminalHeaderOptions {
    provider: string;
    model: string;
    status: string;
    tasksCount: number;
    runningToolsLabel: string;
    width: number;
}

export interface TerminalSubHeaderOptions {
    sessionId: string;
    workspace: string;
    width: number;
}

export interface TerminalConversationOptions {
    renderedLines?: string[];
    messages?: Array<{ role?: string; content: string }>;
    width: number;
    maxLines: number;
}

export interface TerminalKeyPress {
    name?: string;
    ctrl?: boolean;
    meta?: boolean;
}

export type TerminalInputControlKey =
    | 'up'
    | 'down'
    | 'left'
    | 'right'
    | 'home'
    | 'end'
    | 'pageup'
    | 'pagedown'
    | 'return'
    | 'newline'
    | 'escape'
    | 'tab'
    | 'word-left'
    | 'word-right'
    | 'delete-word-left'
    | 'delete-word-right'
    | 'line-start'
    | 'line-end'
    | 'kill-line-end'
    | 'kill-line-start';

export interface TerminalInputSequenceResult {
    text: string;
    controlKey?: TerminalInputControlKey;
    mouse?: SelectMenuMouseEvent;
    partial: boolean;
    /** True when `text` is the verbatim payload of a bracketed paste. */
    paste?: boolean;
}

export interface TerminalMenuController {
    getMenu(): { title?: string; options: SelectMenuOption[]; selectedIndex: number } | undefined;
    move(delta: number): void;
    confirm(): void;
    confirmIndex(index: number): void;
    cancel(): void;
}

export function handleTerminalMenuKey(
    menuController: TerminalMenuController | undefined,
    keyName = '',
    text = '',
    options: { render?: () => void } = {}
): boolean {
    const menu = menuController?.getMenu();
    if (!menu) {
        return false;
    }
    const key = keyName || text;
    const blockingMenu = !isSuggestionMenu(menu);
    if (key === 'down') {
        menuController?.move(1);
        options.render?.();
        return true;
    }
    if (key === 'up') {
        menuController?.move(-1);
        options.render?.();
        return true;
    }
    if (key === 'return' || key === 'tab') {
        menuController?.confirm();
        return true;
    }
    if (key === 'escape') {
        menuController?.cancel();
        return true;
    }
    if (!blockingMenu) {
        return false;
    }
    if (key === 'q') {
        menuController?.cancel();
        return true;
    }
    if (/^[1-9]$/.test(key)) {
        const index = parseInt(key, 10) - 1;
        if (index >= 0 && index < menu.options.length) {
            menuController?.confirmIndex(index);
        }
        return true;
    }
    return false;
}

export function resolveTerminalMenuInputKey(
    keyName = '',
    text = '',
    options: { blockingMenu?: boolean } = {}
): string {
    if (keyName && keyName !== 'escape') {
        return keyName;
    }
    if (options.blockingMenu) {
        if (keyName === 'escape') {
            return 'escape';
        }
        const rawText = String(text || '');
        if (/^[1-9q]$/.test(rawText)) {
            return rawText;
        }
    }
    return '';
}

export function resolveTerminalMenuNextIndex(
    selectedIndex: number,
    optionCount: number,
    delta: number
): number {
    const count = Math.max(0, Math.floor(optionCount || 0));
    if (!count) {
        return -1;
    }
    const current = Math.max(0, Math.min(count - 1, Math.floor(selectedIndex || 0)));
    return (current + delta + count) % count;
}

export function parseTerminalInputControlKey(input: ConsoleTextChunk): TerminalInputControlKey | undefined {
    const text = decodeConsoleTextChunk(input);
    if (!text) {
        return undefined;
    }
    if (text === '\r' || text === '\n') {
        return 'return';
    }
    if (text === '\t') {
        return 'tab';
    }
    if (text === '\u001b') {
        return 'escape';
    }
    const csiU = /^\u001b\[(\d+)(?:;(\d+))?u$/.exec(text);
    if (csiU) {
        return resolveModifiedKey(Number(csiU[1]), Number(csiU[2] || 1));
    }
    const modifyOtherKeys = /^\u001b\[27;(\d+);(\d+)~$/.exec(text);
    if (modifyOtherKeys) {
        return resolveModifiedKey(Number(modifyOtherKeys[2]), Number(modifyOtherKeys[1]));
    }
    if (/^\u001b\[1;[3579]D$/.test(text)) {
        return 'word-left';
    }
    if (/^\u001b\[1;[3579]C$/.test(text)) {
        return 'word-right';
    }
    if (text === '\u001b[127;5u' || text === '\u001b[127;3u' || text === '\u001b[8;5u' || text === '\u001b[8;3u') {
        return 'delete-word-left';
    }
    if (text === '\u001b[3;5~' || text === '\u001b[3;3~') {
        return 'delete-word-right';
    }
    if (text === '\u001b[A' || text === '\u001bOA' || /^\u001b\[\d+(;\d+)*A$/.test(text)) {
        return 'up';
    }
    if (text === '\u001b[B' || text === '\u001bOB' || /^\u001b\[\d+(;\d+)*B$/.test(text)) {
        return 'down';
    }
    if (text === '\u001b[C' || text === '\u001bOC' || /^\u001b\[\d+(;\d+)*C$/.test(text)) {
        return 'right';
    }
    if (text === '\u001b[D' || text === '\u001bOD' || /^\u001b\[\d+(;\d+)*D$/.test(text)) {
        return 'left';
    }
    if (text === '\u001b[H' || text === '\u001bOH' || text === '\u001b[1~' || text === '\u001b[7~') {
        return 'home';
    }
    if (text === '\u001b[F' || text === '\u001bOF' || text === '\u001b[4~' || text === '\u001b[8~') {
        return 'end';
    }
    if (text === '\u001b[5~' || text === '\u001b[5;2~') {
        return 'pageup';
    }
    if (text === '\u001b[6~' || text === '\u001b[6;2~') {
        return 'pagedown';
    }
    return undefined;
}

/**
 * Resolve kitty CSI-u / xterm modifyOtherKeys input.
 *
 * Enter with any modifier inserts a newline (Shift+Enter / Ctrl+Enter), and
 * Ctrl/Alt+A/E/K/U/W map to the familiar readline editing actions.
 */
function resolveModifiedKey(code: number, modifier: number): TerminalInputControlKey | undefined {
    const mod = Number.isFinite(modifier) && modifier > 0 ? modifier : 1;
    const ctrl = ((mod - 1) & 4) !== 0;
    const alt = ((mod - 1) & 2) !== 0;
    if (code === 13) {
        return mod > 1 ? 'newline' : 'return';
    }
    if (code === 127 || code === 8) {
        return ctrl || alt ? 'delete-word-left' : undefined;
    }
    if (!ctrl && !alt) {
        return undefined;
    }
    switch (code) {
        case 97: return 'line-start';
        case 101: return 'line-end';
        case 107: return 'kill-line-end';
        case 117: return 'kill-line-start';
        case 119: return 'delete-word-left';
        default: return undefined;
    }
}

function isPartialTerminalInputSequence(text: string): boolean {
    return text === '\u001b'
        || text === '\u001b['
        || text === '\u001bO'
        || /^\u001b\[[0-9;]*$/.test(text)
        || /^\u001b\[<[\d;]*$/.test(text)
        // X10 mouse: ESC[M followed by up to two of the three payload bytes.
        || /^\u001b\[M[\s\S]{0,2}$/.test(text);
}

// A single read can carry several keys (key auto-repeat, fast typing, paste).
// Each must be tokenized into its own result: `decode` only classifies a whole
// buffer that is exactly one token, so a batch would otherwise degrade into
// literal text (dropping the ESC and leaking `[A`) or silently lose navigation.
function decodeX10MouseEvent(text: string, index: number): { sequence: string; event: SelectMenuMouseEvent } | undefined {
    if (!text.startsWith('\u001b[M', index)) {
        return undefined;
    }
    const payload = text.slice(index + 3, index + 6);
    if (payload.length < 3) {
        return undefined;
    }
    const cb = payload.charCodeAt(0) - 32;
    const x = payload.charCodeAt(1) - 32;
    const y = payload.charCodeAt(2) - 32;
    if (cb < 0 || x < 0 || y < 0) {
        return undefined;
    }
    const motion = (cb & 32) !== 0;
    const wheel = (cb & 64) !== 0;
    // X10 encodes release as button 3 with no motion/wheel bits.
    const release = !motion && !wheel && (cb & 0b11) === 3;
    return {
        sequence: text.slice(index, index + 6),
        event: {
            button: release ? cb & ~0b11 : cb,
            x,
            y,
            release
        }
    };
}

function matchTerminalMouseAt(text: string, index: number): { sequence: string; event: SelectMenuMouseEvent } | undefined {
    if (text[index] !== '\u001b') {
        return undefined;
    }
    const match = text.slice(index).match(/^\u001b\[<(\d+);(\d+);(\d+)([mM])/);
    if (match) {
        return {
            sequence: match[0],
            event: {
                button: parseInt(match[1], 10),
                x: parseInt(match[2], 10),
                y: parseInt(match[3], 10),
                release: match[4] === 'm'
            }
        };
    }
    return decodeX10MouseEvent(text, index);
}

function readTerminalSequenceAt(text: string, index: number): { text: string; controlKey?: TerminalInputControlKey } | undefined {
    if (text[index] !== '\u001b') {
        return undefined;
    }
    const marker = text[index + 1];
    if (marker === '[') {
        let seqEnd = index + 2;
        while (seqEnd < text.length) {
            const code = text.charCodeAt(seqEnd);
            if (code >= 0x40 && code <= 0x7e) {
                break;
            }
            seqEnd += 1;
        }
        if (seqEnd >= text.length) {
            return undefined;
        }
        const sequence = text.slice(index, seqEnd + 1);
        return { text: sequence, controlKey: parseTerminalInputControlKey(sequence) };
    }
    if (marker === 'O') {
        if (index + 2 >= text.length) {
            return undefined;
        }
        const sequence = text.slice(index, index + 3);
        return { text: sequence, controlKey: parseTerminalInputControlKey(sequence) };
    }
    if (marker === undefined) {
        return undefined;
    }
    // ESC + a following unit is kept whole (alt-<char>) so alt-enter survives.
    return { text: text.slice(index, index + 2) };
}

export class TerminalInputSequenceDecoder {
    protected pending = '';

    decode(input: ConsoleTextChunk): TerminalInputSequenceResult {
        const next = decodeConsoleTextChunk(input);
        const text = `${this.pending}${next}`;
        if (text.startsWith(BRACKETED_PASTE_START)) {
            const end = text.indexOf(BRACKETED_PASTE_END, BRACKETED_PASTE_START.length);
            if (end === -1) {
                this.pending = text;
                return { text: '', partial: true };
            }
            this.pending = text.slice(end + BRACKETED_PASTE_END.length);
            return { text: text.slice(BRACKETED_PASTE_START.length, end), paste: true, partial: false };
        }
        const mouse = parseTerminalMouseEvent(text);
        if (mouse) {
            this.pending = '';
            return { text, mouse, partial: false };
        }
        const controlKey = parseTerminalInputControlKey(text);
        if (controlKey && !(controlKey === 'escape' && isPartialTerminalInputSequence(text))) {
            this.pending = '';
            return { text, controlKey, partial: false };
        }
        if (isPartialTerminalInputSequence(text)) {
            this.pending = text;
            return { text: '', partial: true };
        }
        this.pending = '';
        return { text, partial: false };
    }

    decodeAll(input: ConsoleTextChunk): TerminalInputSequenceResult[] {
        const text = `${this.pending}${decodeConsoleTextChunk(input)}`;
        this.pending = '';
        const results: TerminalInputSequenceResult[] = [];
        let index = 0;
        let runStart = -1;
        const flushRun = (end: number) => {
            if (runStart >= 0 && end > runStart) {
                results.push({ text: text.slice(runStart, end), partial: false });
            }
            runStart = -1;
        };
        while (index < text.length) {
            if (text.startsWith(BRACKETED_PASTE_START, index)) {
                const end = text.indexOf(BRACKETED_PASTE_END, index + BRACKETED_PASTE_START.length);
                if (end === -1) {
                    flushRun(index);
                    this.pending = text.slice(index);
                    results.push({ text: '', partial: true });
                    break;
                }
                flushRun(index);
                results.push({
                    text: text.slice(index + BRACKETED_PASTE_START.length, end),
                    paste: true,
                    partial: false
                });
                index = end + BRACKETED_PASTE_END.length;
                continue;
            }
            if (text[index] === '\u001b') {
                const mouse = matchTerminalMouseAt(text, index);
                if (mouse) {
                    flushRun(index);
                    results.push({ text: mouse.sequence, mouse: mouse.event, partial: false });
                    index += mouse.sequence.length;
                    continue;
                }
                const sequence = readTerminalSequenceAt(text, index);
                if (!sequence) {
                    flushRun(index);
                    this.pending = text.slice(index);
                    results.push({ text: '', partial: true });
                    break;
                }
                flushRun(index);
                results.push(sequence.controlKey
                    ? { text: sequence.text, controlKey: sequence.controlKey, partial: false }
                    : { text: sequence.text, partial: false });
                index += sequence.text.length;
                continue;
            }
            if (runStart < 0) {
                runStart = index;
            }
            // Enter/Tab must be their own key even when the terminal delivers
            // them in the same read as the text (`/se\r` while typing fast, or
            // a pasted `/command` line). Left inside the run, the whole chunk
            // was applied as text and the trailing Enter submitted the raw,
            // still-ambiguous prefix (`Ambiguous command: /se`) instead of
            // executing the menu's highlighted `/settings`. Tab is always a
            // boundary; a CR is one only at the end of the read so a CR in the
            // middle of a pasted block keeps behaving as a draft newline.
            if (text[index] === '\t' || (text[index] === '\r' && index === text.length - 1)) {
                flushRun(index);
                results.push({
                    text: text[index],
                    controlKey: text[index] === '\t' ? 'tab' : 'return',
                    partial: false
                });
                index += 1;
                continue;
            }
            index += 1;
        }
        flushRun(text.length);
        return results;
    }

    reset(): void {
        this.pending = '';
    }

    hasPendingSequence(): boolean {
        return !!this.pending;
    }

    hasPendingEscape(): boolean {
        return this.pending === '\u001b';
    }

    flushPendingEscape(): TerminalInputSequenceResult | undefined {
        if (!this.hasPendingEscape()) {
            return undefined;
        }
        this.pending = '';
        return { text: '\u001b', controlKey: 'escape', partial: false };
    }
}

export function getChatCommands(): string[] {
    return CHAT_COMMANDS.slice();
}

export const TERMINAL_ENABLE_MOUSE_TRACKING_SEQUENCE = '\x1b[?1000h\x1b[?1003h\x1b[?1006h';
export const TERMINAL_DISABLE_MOUSE_TRACKING_SEQUENCE = '\x1b[?1000l\x1b[?1003l\x1b[?1006l';

// Bracketed paste: the terminal wraps a paste in ESC[200~ .. ESC[201~ so the
// application can insert the payload verbatim (newlines preserved) instead of
// treating embedded newlines as Enter/submit.
export const TERMINAL_ENABLE_BRACKETED_PASTE_SEQUENCE = '\x1b[?2004h';
export const TERMINAL_DISABLE_BRACKETED_PASTE_SEQUENCE = '\x1b[?2004l';
const BRACKETED_PASTE_START = '\u001b[200~';
const BRACKETED_PASTE_END = '\u001b[201~';

function parseHoverColor(value?: string): [number, number, number] | undefined {
    const text = String(value || '').trim().toLowerCase();
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text);
    if (hex) {
        const raw = hex[1].length === 3
            ? hex[1].split('').map(char => `${char}${char}`).join('')
            : hex[1];
        return [
            parseInt(raw.slice(0, 2), 16),
            parseInt(raw.slice(2, 4), 16),
            parseInt(raw.slice(4, 6), 16)
        ];
    }
    const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(text);
    if (rgb) {
        return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    }
    return undefined;
}

function easeHoverProgress(progress: number, timing: string): number {
    const t = Math.max(0, Math.min(1, progress));
    switch (timing) {
        case 'linear':
            return t;
        case 'ease-in':
            return t * t * t;
        case 'ease-out':
            return 1 - Math.pow(1 - t, 3);
        case 'ease-in-out':
            return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        default:
            // CSS `ease`: cubic-bezier(0.25, 0.1, 0.25, 1), approximated by
            // the same smooth ease-out curve used by the short TUI fades.
            return 1 - Math.pow(1 - t, 3);
    }
}

export const TUI_MOUSE_DRAG_THRESHOLD = 1;
/** Hold this long before dragging to select text on a touch pointer. */
export const TUI_TOUCH_LONG_PRESS_MS = 450;
// How long the surface keeps mouse tracking disabled after a selection handoff
// so a native click can terminate the selection before tracking is reclaimed.
// In-flight drag-tail reports extend this window; keyboard input reclaims sooner.
export const TUI_MOUSE_HANDOFF_RECLAIM_MS = 5000;

export function buildClearScreenSequence(clearScrollback = false): string {
    return `\x1b[2J${clearScrollback ? '\x1b[3J' : ''}\x1b[H`;
}

export function buildTerminalCleanupSequence(options: TerminalCleanupOptions = {}): string {
    const reset = options.reset || '';
    const retainedLines = options.retainedLines || [];
    if (options.alternateScreen) {
        if (options.preserveScreen) {
            return [
                `${reset}\x1b[?1049l`,
                options.clearScrollback ? buildClearScreenSequence(true) : '',
                retainedLines.length ? `${retainedLines.join('\n')}\n` : ''
            ].join('');
        }
        if (options.clearScrollback) {
            return `\x1b[?1049l${buildClearScreenSequence(true)}`;
        }
        return `${buildClearScreenSequence()}\x1b[?1049l`;
    }
    if (options.clearScrollback) {
        return `${reset}${buildClearScreenSequence(true)}${retainedLines.length ? `${retainedLines.join('\n')}\n` : ''}`;
    }
    if (options.preserveScreen) {
        const paintedLineCount = Math.max(0, Math.floor(options.paintedLineCount || 0));
        const currentRow = Math.max(0, Math.floor(options.currentRow ?? Math.max(0, paintedLineCount - 1)));
        const linesDown = Math.max(0, paintedLineCount - currentRow);
        return `${reset}${linesDown > 0 ? `\x1b[${linesDown}B` : ''}\r`;
    }
    const clearRows = Math.max(1, options.terminalRows || 0, options.paintedLineCount || 0);
    const clearCommands: string[] = [];
    for (let index = 0; index < clearRows; index++) {
        clearCommands.push(`\x1b[${index + 1};1H\x1b[2K`);
    }
    return `${reset}${clearCommands.join('')}\x1b[1;1H`;
}

export function buildTerminalCursorSequence(options: TerminalCursorSequenceOptions): string {
    const target = options.target;
    const cursorColumn = Math.min(
        Math.max(1, options.width || 1),
        Math.max(0, Math.floor(target.column || 0)) + 1
    );
    const targetRow = Math.max(0, Math.floor(target.row || 0));
    const mode = options.mode || 'absolute';
    if (mode === 'line') {
        return `\r${cursorColumn > 1 ? `\x1b[${cursorColumn - 1}C` : ''}`;
    }
    if (mode === 'relative') {
        const currentRow = Math.max(0, Math.floor(options.currentRow || 0));
        const delta = targetRow - currentRow;
        return `${delta < 0 ? `\x1b[${Math.abs(delta)}A` : ''}${delta > 0 ? `\x1b[${delta}B` : ''}\r${cursorColumn > 1 ? `\x1b[${cursorColumn - 1}C` : ''}`;
    }
    if (mode === 'flow') {
        const lineCount = Math.max(0, Math.floor(options.renderedLineCount || 0));
        const linesAfterTarget = Math.max(0, lineCount - targetRow - 1);
        return `${linesAfterTarget > 0 ? `\x1b[${linesAfterTarget}A` : ''}\r${cursorColumn > 1 ? `\x1b[${cursorColumn - 1}C` : ''}`;
    }
    return `\x1b[${targetRow + 1};${cursorColumn}H`;
}

export function buildTerminalCursorStyleSequence(
    style: 'block' | 'underline' | 'bar',
    blinking = true
): string {
    const code = style === 'bar'
        ? (blinking ? 5 : 6)
        : style === 'underline'
            ? (blinking ? 3 : 4)
            : (blinking ? 1 : 2);
    return `\x1b[${code} q`;
}

export function resolveTerminalSize(size: TerminalSizeLike = {}): TerminalSize {
    return {
        columns: Math.max(MIN_TERMINAL_COLUMNS, size.columns || DEFAULT_TERMINAL_COLUMNS),
        rows: Math.max(MIN_TERMINAL_ROWS, size.rows || DEFAULT_TERMINAL_ROWS)
    };
}

function stripAnsi(value: string): string {
    return String(value || '').replace(/\x1b\[[0-9;]*m/g, '');
}

function fitAnsiLine(line: string, width: number): string {
    const plain = stripAnsi(line);
    if (getDisplayWidth(plain) <= width) {
        return line;
    }
    // Keep SGR state while truncating: stripping to plain text dropped syntax
    // colours and the selection band on any line that was one column too wide
    // for the terminal (the first row of a wrapped line, typically).
    return sliceStyledColumns(line, 0, width);
}

function padTerminalDisplayText(value: string, width: number): string {
    const rendered = String(value || '');
    const plain = stripAnsi(rendered);
    const plainWidth = getDisplayWidth(plain);
    if (plainWidth >= width) {
        return /\x1b\[[0-9;]*m/.test(rendered)
            ? fitAnsiLine(rendered, width)
            : sliceByDisplayWidth(rendered, width);
    }
    return `${rendered}${' '.repeat(width - plainWidth)}`;
}

export function renderTerminalBlockLines(contentLines: string[], options: TerminalBlockRenderOptions): string[] {
    const shellWidth = Math.max(MIN_TERMINAL_COLUMNS, options.width);
    const shellInnerWidth = Math.max(MIN_TERMINAL_CONTENT_WIDTH, shellWidth - 2);
    const paintLine = options.paint || ((value: string) => value);
    const shellCodes = options.shellCodes || [];
    const lineCodes = options.lineCodes || shellCodes;
    const body = contentLines.map(line => paintLine(` ${padTerminalDisplayText(line, shellInnerWidth)} `, ...lineCodes));
    if (options.frame === false) {
        return body;
    }
    return [
        paintLine(' '.repeat(shellWidth), ...shellCodes),
        ...body,
        paintLine(' '.repeat(shellWidth), ...shellCodes)
    ];
}

export function renderTerminalBlock(content: string, options: TerminalBlockRenderOptions): string[] {
    return renderTerminalBlockLines([content], options);
}

function paintTerminalText(value: string, ...codes: string[]): string {
    const prefix = codes.filter(Boolean).join('');
    return prefix ? `${prefix}${value}${TERMINAL_RENDER_ANSI.reset}` : value;
}

export function shouldUseAlternateScreen(
    env: Record<string, string | undefined> = resolveConsoleHostEnv(),
    fallback = true
): boolean {
    const configured = String(env.TSDI_AGENT_ALT_SCREEN || '').trim().toLowerCase();
    if (!configured) {
        return fallback;
    }
    return configured !== '0' && configured !== 'false' && configured !== 'no';
}

/** Last space a line may break after, or -1 when only char-level breaking is safe (CJK, long tokens, ANSI). */
function lastWrappableSpace(value: string): number {
    for (let index = value.length - 1; index > 0; index--) {
        if (value[index] === ' ') {
            return index;
        }
    }
    return -1;
}

export function wrapTerminalText(value: string, width: number): string[] {
    const chunkWidth = Math.max(1, width);
    const normalized = String(value || '').replace(/\r/g, '').split('\n');
    const lines: string[] = [];
    normalized.forEach(line => {
        if (!line) {
            lines.push('');
            return;
        }
        let rest = line;
        while (rest) {
            const chunk = sliceByDisplayWidth(rest, chunkWidth) || rest.slice(0, chunkWidth);
            // Cutting before an ANSI reset would leak style, so styled chunks stay char-level.
            const breakAt = chunk.length < rest.length && !chunk.includes('\x1b')
                ? lastWrappableSpace(chunk)
                : -1;
            if (breakAt > 0) {
                lines.push(chunk.slice(0, breakAt).replace(/ +$/, ''));
                rest = rest.slice(breakAt).replace(/^ +/, '');
            } else {
                lines.push(chunk);
                rest = rest.slice(chunk.length);
            }
        }
    });
    return lines.length ? lines : [''];
}

export function wrapPrefixedText(value: string, width: number, firstPrefix = '', continuationPrefix = ''): string[] {
    const normalized = String(value || '').replace(/\r/g, '').split('\n');
    const lines: string[] = [];
    let renderedAny = false;
    normalized.forEach(line => {
        const prefix = renderedAny ? continuationPrefix : firstPrefix;
        const availableWidth = Math.max(1, width - getDisplayWidth(prefix));
        if (!line) {
            lines.push(prefix);
            renderedAny = true;
            return;
        }
        wrapTerminalText(line, availableWidth).forEach((chunk, index) => {
            const currentPrefix = renderedAny || index > 0 ? continuationPrefix : firstPrefix;
            lines.push(`${currentPrefix}${chunk}`);
            renderedAny = true;
        });
    });
    return lines.length ? lines : [firstPrefix];
}

export function parseTerminalTextPromptChunk(chunk: ConsoleTextChunk): { text: string; submitted: boolean } {
    const text = decodeConsoleTextChunk(chunk);
    const submitIndex = text.search(/[\r\n]/);
    if (submitIndex < 0) {
        return { text, submitted: false };
    }
    return {
        text: text.slice(0, submitIndex),
        submitted: true
    };
}

export function buildOsc52ClipboardSequence(text: string): string {
    const payload = encodeConsoleBase64Utf8(text);
    return `\x1b]52;c;${payload}\x07`;
}

export function shortenTerminalPath(workspace: string, home = String(resolveConsoleHostEnv().HOME || '')): string {
    const value = String(workspace || '').trim();
    if (!value) {
        return '';
    }
    if (home && value.startsWith(home)) {
        return `~${value.slice(home.length)}`;
    }
    return value;
}

export function formatTerminalStatusFooter(model: string, profile: string, workspace: string): string {
    const modelLabel = String(model || '').trim();
    const profileLabel = String(profile || '').trim();
    const workspaceLabel = shortenTerminalPath(workspace);
    const left = [modelLabel, profileLabel].filter(Boolean).join(' ');
    return [left, workspaceLabel].filter(Boolean).join(' · ');
}

export function buildTerminalBrandBlock(width: number, appTitle = DEFAULT_TERMINAL_APP_TITLE, model = '', workspace = '', version = ''): string[] {
    const titleLine = version ? `${appTitle.toUpperCase()} v${version}` : appTitle.toUpperCase();
    const metaLine = formatTerminalStatusFooter(model, '', workspace);
    const maxInnerWidth = Math.max(1, width - 2);
    const innerWidth = Math.max(1, Math.min(
        maxInnerWidth,
        Math.max(8, getDisplayWidth(titleLine), getDisplayWidth(metaLine))
    ));
    const fitContent = (value: string, align: 'left' | 'center', ...codes: string[]): string => {
        const clipped = getDisplayWidth(value) > innerWidth
            ? sliceByDisplayWidth(value, innerWidth)
            : value;
        const remaining = Math.max(0, innerWidth - getDisplayWidth(clipped));
        const leftPadding = align === 'center' ? Math.floor(remaining / 2) : 0;
        const rightPadding = remaining - leftPadding;
        return `${paintTerminalText('│', TERMINAL_RENDER_ANSI.dim)}${' '.repeat(leftPadding)}${paintTerminalText(clipped, ...codes)}${' '.repeat(rightPadding)}${paintTerminalText('│', TERMINAL_RENDER_ANSI.dim)}`;
    };
    return [
        paintTerminalText(`╭${'─'.repeat(innerWidth)}╮`, TERMINAL_RENDER_ANSI.dim),
        fitContent(titleLine, 'center', TERMINAL_RENDER_ANSI.blueStrong),
        fitContent(metaLine, 'left', TERMINAL_RENDER_ANSI.dim),
        paintTerminalText(`╰${'─'.repeat(innerWidth)}╯`, TERMINAL_RENDER_ANSI.dim)
    ];
}

export function buildTerminalEmptyStateBlock(width: number, appTitle = DEFAULT_TERMINAL_APP_TITLE, model = '', workspace = '', version = ''): string[] {
    return buildTerminalBrandBlock(width, appTitle, model, workspace, version);
}

interface StyledTerminalTextSegment {
    text: string;
    codes?: string[];
}

function mergeTerminalAnsiCodes(...groups: Array<string[] | undefined>): string[] | undefined {
    const merged = groups.flatMap(group => group || []).filter(Boolean);
    return merged.length ? merged : undefined;
}

function paintStyledTerminalSegment(segment: StyledTerminalTextSegment): string {
    return segment.codes?.length ? paintTerminalText(segment.text, ...segment.codes) : segment.text;
}

function unescapeTerminalMarkdownText(value: string): string {
    return String(value || '').replace(/\\([\\`*_{}\[\]()#+\-.!>|])/g, '$1');
}

function tokenizeTerminalMarkdownInline(value: string, baseCodes?: string[]): StyledTerminalTextSegment[] {
    const input = String(value || '');
    const tokenPattern = /(`[^`\n]+`|!\[[^\]]*\]\(([^)]+)\)|\[[^\]]+\]\(([^)]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|\*([^*\n]+)\*|_([^_\n]+)_)/g;
    const segments: StyledTerminalTextSegment[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = tokenPattern.exec(input))) {
        if (match.index > lastIndex) {
            segments.push({ text: unescapeTerminalMarkdownText(input.slice(lastIndex, match.index)), codes: baseCodes });
        }
        const token = match[0];
        if (token.startsWith('`')) {
            segments.push({ text: token.slice(1, -1), codes: mergeTerminalAnsiCodes(baseCodes, [TERMINAL_RENDER_ANSI.bgSelected, TERMINAL_RENDER_ANSI.green]) });
        } else if (token.startsWith('![')) {
            const imageMatch = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(token);
            const alt = unescapeTerminalMarkdownText(imageMatch?.[1] || 'image');
            const url = unescapeTerminalMarkdownText(imageMatch?.[2] || '');
            segments.push({ text: alt, codes: mergeTerminalAnsiCodes(baseCodes, [TERMINAL_RENDER_ANSI.blueStrong]) });
            if (url) {
                segments.push({ text: ` (${url})`, codes: mergeTerminalAnsiCodes(baseCodes, [TERMINAL_RENDER_ANSI.dim]) });
            }
        } else if (token.startsWith('[')) {
            const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
            const label = unescapeTerminalMarkdownText(linkMatch?.[1] || '');
            const url = unescapeTerminalMarkdownText(linkMatch?.[2] || '');
            segments.push({ text: label || url, codes: mergeTerminalAnsiCodes(baseCodes, [TERMINAL_RENDER_ANSI.blueStrong, TERMINAL_RENDER_ANSI.underline]) });
            if (url && url !== label) {
                segments.push({ text: ` (${url})`, codes: mergeTerminalAnsiCodes(baseCodes, [TERMINAL_RENDER_ANSI.dim]) });
            }
        } else if (token.startsWith('**') || token.startsWith('__')) {
            segments.push({ text: unescapeTerminalMarkdownText(token.slice(2, -2)), codes: mergeTerminalAnsiCodes(baseCodes, [TERMINAL_RENDER_ANSI.bold, TERMINAL_RENDER_ANSI.amber]) });
        } else if (token.startsWith('~~')) {
            segments.push({ text: unescapeTerminalMarkdownText(token.slice(2, -2)), codes: mergeTerminalAnsiCodes(baseCodes, [TERMINAL_RENDER_ANSI.dim, TERMINAL_RENDER_ANSI.strike]) });
        } else {
            segments.push({ text: unescapeTerminalMarkdownText(token.slice(1, -1)), codes: mergeTerminalAnsiCodes(baseCodes, [TERMINAL_RENDER_ANSI.amber, TERMINAL_RENDER_ANSI.italic]) });
        }
        lastIndex = match.index + token.length;
    }
    if (lastIndex < input.length) {
        segments.push({ text: unescapeTerminalMarkdownText(input.slice(lastIndex)), codes: baseCodes });
    }
    return segments.length ? segments : [{ text: unescapeTerminalMarkdownText(input), codes: baseCodes }];
}

function wrapStyledTerminalSegments(segments: StyledTerminalTextSegment[], width: number): string[] {
    const chunkWidth = Math.max(1, width);
    const lines: string[] = [];
    let currentLine = '';
    let currentWidth = 0;
    const flushLine = () => {
        lines.push(currentLine);
        currentLine = '';
        currentWidth = 0;
    };
    for (const segment of segments) {
        let rest = segment.text;
        while (rest) {
            if (currentWidth >= chunkWidth) {
                flushLine();
            }
            const availableWidth = Math.max(1, chunkWidth - currentWidth);
            const chunk = sliceByDisplayWidth(rest, availableWidth) || rest.slice(0, 1);
            currentLine += paintStyledTerminalSegment({ text: chunk, codes: segment.codes });
            currentWidth += getDisplayWidth(chunk);
            rest = rest.slice(chunk.length);
            if (rest && currentWidth >= chunkWidth) {
                flushLine();
            }
        }
    }
    if (!lines.length || currentLine || !segments.length) {
        lines.push(currentLine);
    }
    return lines;
}

type TerminalTableAlign = 'left' | 'center' | 'right';

function splitTerminalTableRow(value: string): string[] {
    let line = String(value || '').trim();
    if (line.startsWith('|')) {
        line = line.slice(1);
    }
    if (line.endsWith('|') && !line.endsWith('\\|')) {
        line = line.slice(0, -1);
    }
    const cells: string[] = [];
    let cell = '';
    let escaped = false;
    let inCode = false;
    for (const char of line) {
        if (escaped) {
            cell += char === '|' || char === '\\' ? char : `\\${char}`;
            escaped = false;
        } else if (char === '\\') {
            escaped = true;
        } else if (char === '`') {
            inCode = !inCode;
            cell += char;
        } else if (char === '|' && !inCode) {
            cells.push(cell.trim());
            cell = '';
        } else {
            cell += char;
        }
    }
    if (escaped) {
        cell += '\\';
    }
    cells.push(cell.trim());
    return cells;
}

function isTerminalTableSeparator(line: string): boolean {
    const cells = splitTerminalTableRow(line);
    return cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell));
}

function terminalTableAligns(cells: string[]): TerminalTableAlign[] {
    return cells.map(cell => {
        const left = cell.startsWith(':');
        const right = cell.endsWith(':');
        return left && right ? 'center' : right ? 'right' : 'left';
    });
}

function terminalTableCellWidth(cell: string): number {
    return tokenizeTerminalMarkdownInline(cell).reduce((width, segment) => width + getDisplayWidth(segment.text), 0);
}

function padTerminalTableCell(line: string, width: number, align: TerminalTableAlign): string {
    const contentWidth = getDisplayWidth(stripAnsi(line));
    const diff = Math.max(0, width - contentWidth);
    const left = align === 'right' ? diff : align === 'center' ? Math.floor(diff / 2) : 0;
    return `${' '.repeat(left)}${line}${' '.repeat(diff - left)}`;
}

function renderTerminalMarkdownTable(
    header: string[],
    separator: string[],
    rows: string[][],
    width: number,
    indent: string
): string[] {
    const columnCount = Math.max(header.length, separator.length, ...rows.map(row => row.length));
    const aligns = terminalTableAligns(separator);
    const headerCells = Array.from({ length: columnCount }, (_value, index) => header[index] || '');
    const bodyRows = rows.map(row => Array.from({ length: columnCount }, (_value, index) => row[index] || ''));
    const naturalWidths = Array.from({ length: columnCount }, (_value, column) => Math.max(
        1,
        terminalTableCellWidth(headerCells[column]),
        ...bodyRows.map(row => terminalTableCellWidth(row[column]))
    ));
    const indentWidth = getDisplayWidth(indent);
    const paddingX = 1;
    const borderOverhead = columnCount + 1 + columnCount * paddingX * 2;
    const available = Math.max(columnCount, width - indentWidth - borderOverhead);
    const contentWidths = naturalWidths.slice();
    let totalWidth = contentWidths.reduce((sum, item) => sum + item, 0);
    while (totalWidth > available) {
        let widest = 0;
        for (let column = 1; column < contentWidths.length; column++) {
            if (contentWidths[column] > contentWidths[widest]) {
                widest = column;
            }
        }
        if (contentWidths[widest] <= 1) {
            break;
        }
        contentWidths[widest] -= 1;
        totalWidth -= 1;
    }
    if (contentWidths.reduce((sum, item) => sum + item, 0) > available) {
        // Too many columns to paint a grid: keep the data readable instead of
        // producing broken borders.
        return [headerCells.join(' | '), ...bodyRows.map(row => row.join(' | '))]
            .flatMap(line => wrapTerminalText(`${indent}${line}`, width));
    }

    const border = (left: string, middle: string, right: string) => `${indent}${paintTerminalText(
        `${left}${contentWidths.map(item => '─'.repeat(item + paddingX * 2)).join(middle)}${right}`,
        TERMINAL_RENDER_ANSI.dim
    )}`;
    const renderRow = (cells: string[], headerRow: boolean) => {
        const cellLines = cells.map((cell, column) => {
            const baseCodes = headerRow ? [TERMINAL_RENDER_ANSI.bold] : undefined;
            const wrapped = wrapStyledTerminalSegments(
                tokenizeTerminalMarkdownInline(cell, baseCodes),
                contentWidths[column]
            );
            return wrapped.map(line => ` ${padTerminalTableCell(line, contentWidths[column], aligns[column] || 'left')} `);
        });
        const height = Math.max(1, ...cellLines.map(lines => lines.length));
        return Array.from({ length: height }, (_value, rowIndex) => {
            const content = cellLines
                .map((lines, column) => lines[rowIndex] ?? ` ${' '.repeat(contentWidths[column])} `)
                .join(paintTerminalText('│', TERMINAL_RENDER_ANSI.dim));
            return `${indent}${paintTerminalText('│', TERMINAL_RENDER_ANSI.dim)}${content}${paintTerminalText('│', TERMINAL_RENDER_ANSI.dim)}`;
        });
    };

    const rendered = [
        border('┌', '┬', '┐'),
        ...renderRow(headerCells, true),
        border('├', '┼', '┤'),
        ...bodyRows.flatMap(row => renderRow(row, false)),
        border('└', '┴', '┘')
    ];
    return rendered;
}

function renderTerminalMarkdownTextLine(sourceLine: string, width: number): string[] {
    const chunkWidth = Math.max(12, width);
    const original = String(sourceLine || '');
    let line = original;
    let firstPrefix = '';
    let continuationPrefix = '';
    let baseCodes: string[] | undefined;
    const headingMatch = /^(\s*)(#{1,6})\s+(.*)$/.exec(line);
    if (headingMatch) {
        const level = headingMatch[2].length;
        firstPrefix = headingMatch[1];
        continuationPrefix = headingMatch[1];
        line = headingMatch[3];
        baseCodes = level === 1
            ? [TERMINAL_RENDER_ANSI.bold, TERMINAL_RENDER_ANSI.underline, TERMINAL_RENDER_ANSI.blueStrong]
            : level === 2
                ? [TERMINAL_RENDER_ANSI.bold, TERMINAL_RENDER_ANSI.blueStrong]
                : [TERMINAL_RENDER_ANSI.bold, TERMINAL_RENDER_ANSI.blue];
    } else {
        const quoteMatch = /^(\s*)>\s?(.*)$/.exec(line);
        if (quoteMatch) {
            firstPrefix = `${quoteMatch[1]}${paintTerminalText('│ ', TERMINAL_RENDER_ANSI.dim)}`;
            continuationPrefix = firstPrefix;
            line = quoteMatch[2];
            baseCodes = [TERMINAL_RENDER_ANSI.amber, TERMINAL_RENDER_ANSI.italic];
        } else {
            const taskMatch = /^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(line);
            if (taskMatch) {
                const checked = taskMatch[2].toLowerCase() === 'x';
                firstPrefix = `${taskMatch[1]}${paintTerminalText(checked ? '[x]' : '[ ]', checked ? TERMINAL_RENDER_ANSI.green : TERMINAL_RENDER_ANSI.dim)} `;
                continuationPrefix = `${taskMatch[1]}    `;
                line = taskMatch[3];
            } else {
                const orderedMatch = /^(\s*)(\d+\.)\s+(.*)$/.exec(line);
                if (orderedMatch) {
                    firstPrefix = `${orderedMatch[1]}${paintTerminalText(orderedMatch[2], TERMINAL_RENDER_ANSI.blueStrong)} `;
                    continuationPrefix = `${orderedMatch[1]}${' '.repeat(getDisplayWidth(orderedMatch[2]) + 1)}`;
                    line = orderedMatch[3];
                } else {
                    const bulletMatch = /^(\s*)[-*+]\s+(.*)$/.exec(line);
                    if (bulletMatch) {
                        const nested = bulletMatch[1].length > 0;
                        firstPrefix = `${bulletMatch[1]}${paintTerminalText(nested ? '◦' : '•', TERMINAL_RENDER_ANSI.blue)} `;
                        continuationPrefix = `${bulletMatch[1]}  `;
                        line = bulletMatch[2];
                    }
                }
            }
        }
    }
    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(original)) {
        return [paintTerminalText('─'.repeat(Math.max(1, chunkWidth - getDisplayWidth(continuationPrefix))), TERMINAL_RENDER_ANSI.dim)];
    }
    const prefixWidth = getDisplayWidth(stripAnsi(firstPrefix || continuationPrefix));
    const wrapped = wrapStyledTerminalSegments(
        tokenizeTerminalMarkdownInline(line, baseCodes),
        Math.max(1, chunkWidth - prefixWidth)
    );
    return wrapped.map((chunk, index) => `${index === 0 ? firstPrefix : continuationPrefix}${chunk}`);
}

function padTerminalAnsiLine(line: string, width: number): string {
    const contentWidth = getDisplayWidth(stripAnsi(line));
    return contentWidth >= width ? line : `${line}${' '.repeat(width - contentWidth)}`;
}

function renderTerminalFencedCode(lines: string[], language: string, width: number): string[] {
    const rawLabel = String(language || 'code').trim() || 'code';
    const label = sliceByDisplayWidth(rawLabel, Math.max(1, Math.min(getDisplayWidth(rawLabel), width - 8)));
    const natural = Math.max(20, getDisplayWidth(label) + 6, ...lines.map(line => getDisplayWidth(line) + 4));
    const blockWidth = Math.max(8, Math.min(width, natural));
    const inner = Math.max(4, blockWidth - 4);
    const fill = Math.max(0, blockWidth - getDisplayWidth(label) - 5);
    const top = `${paintTerminalText('╭─ ', TERMINAL_RENDER_ANSI.dim)}${paintTerminalText(label, TERMINAL_RENDER_ANSI.blueStrong)}${paintTerminalText(` ${'─'.repeat(fill)}╮`, TERMINAL_RENDER_ANSI.dim)}`;
    const bottom = paintTerminalText(`╰${'─'.repeat(Math.max(0, blockWidth - 2))}╯`, TERMINAL_RENDER_ANSI.dim);
    const state: TerminalCodeHighlightState = {};
    const body = (lines.length ? lines : ['']).flatMap(line =>
        wrapTerminalText(line, inner).map(wrapped => {
            const highlighted = highlightTerminalCodeLine(wrapped, language, state);
            return `${paintTerminalText('│ ', TERMINAL_RENDER_ANSI.dim)}${padTerminalAnsiLine(highlighted, inner)}${paintTerminalText(' │', TERMINAL_RENDER_ANSI.dim)}`;
        })
    );
    return [top, ...body, bottom];
}

export function highlightTerminalCodeLine(line: string, language = '', state: TerminalCodeHighlightState = {}): string {
    return highlightCodeLine(line, language, TERMINAL_CODE_THEME, state);
}

export function renderTerminalMarkdownLines(content: string, width: number): string[] {
    const chunkWidth = Math.max(12, width);
    const sourceLines = String(content || '').replace(/\r/g, '').split('\n');
    const rendered: string[] = [];
    const pushBlock = (block: string[]) => {
        if (!block.length) {
            return;
        }
        const previous = rendered[rendered.length - 1];
        if (previous !== undefined && stripAnsi(previous).trim() && stripAnsi(block[0]).trim()) {
            rendered.push('');
        }
        rendered.push(...block);
    };
    let inFence = false;
    let fenceLanguage = '';
    let fenceLines: string[] = [];
    for (let lineIndex = 0; lineIndex < sourceLines.length; lineIndex++) {
        const sourceLine = sourceLines[lineIndex];
        const trimmed = sourceLine.trim();
        if (trimmed.startsWith('```')) {
            if (inFence) {
                inFence = false;
                pushBlock(renderTerminalFencedCode(fenceLines, fenceLanguage, chunkWidth));
                fenceLines = [];
                fenceLanguage = '';
                continue;
            }
            inFence = true;
            fenceLanguage = trimmed.slice(3).trim().toLowerCase();
            fenceLines = [];
            continue;
        }
        if (inFence) {
            fenceLines.push(sourceLine);
            continue;
        }
        const nextLine = sourceLines[lineIndex + 1] || '';
        const headerCells = splitTerminalTableRow(sourceLine);
        if (sourceLine.includes('|')
            && isTerminalTableSeparator(nextLine)
            && splitTerminalTableRow(nextLine).length === headerCells.length) {
            const indent = /^(\s*)/.exec(sourceLine)?.[1] || '';
            const rows: string[][] = [];
            let rowIndex = lineIndex + 2;
            while (rowIndex < sourceLines.length) {
                const rowLine = sourceLines[rowIndex];
                if (!rowLine.trim() || !rowLine.includes('|') || rowLine.trim().startsWith('```')) {
                    break;
                }
                rows.push(splitTerminalTableRow(rowLine));
                rowIndex += 1;
            }
            pushBlock(renderTerminalMarkdownTable(headerCells, splitTerminalTableRow(nextLine), rows, chunkWidth, indent));
            lineIndex = rowIndex - 1;
            continue;
        }
        if (/^\s*#{1,6}\s+/.test(sourceLine) || /^\s*([-*_])(?:\s*\1){2,}\s*$/.test(sourceLine)) {
            const previous = rendered[rendered.length - 1];
            if (previous !== undefined && stripAnsi(previous).trim()) {
                rendered.push('');
            }
        }
        rendered.push(...renderTerminalMarkdownTextLine(sourceLine, chunkWidth));
    }
    if (inFence && fenceLines.length) {
        pushBlock(renderTerminalFencedCode(fenceLines, fenceLanguage, chunkWidth));
    }
    return rendered.length ? rendered : ['…'];
}

export function compactRenderedLines(lines: string[], maxRows: number): string[] {
    const isPaintedBlankLine = (value: string): boolean => {
        const rendered = String(value || '');
        return /\x1b\[[0-9;]*m/.test(rendered) && !stripAnsi(rendered).trim();
    };
    const normalized: string[] = [];
    for (const line of lines) {
        const rendered = String(line || '');
        const isAnsiPainted = /\x1b\[[0-9;]*m/.test(rendered);
        const isBlank = !stripAnsi(rendered).trim() && !isAnsiPainted;
        if (isBlank && (!normalized.length || !stripAnsi(normalized[normalized.length - 1]).trim())) {
            continue;
        }
        normalized.push(line);
    }
    while (normalized.length && !stripAnsi(normalized[0]).trim() && !isPaintedBlankLine(normalized[0])) {
        normalized.shift();
    }
    while (normalized.length && !stripAnsi(normalized[normalized.length - 1]).trim() && !isPaintedBlankLine(normalized[normalized.length - 1])) {
        normalized.pop();
    }
    if (normalized.length <= maxRows) {
        return normalized;
    }
    const trimmed = normalized.slice(normalized.length - Math.max(0, maxRows));
    while (trimmed.length && !stripAnsi(trimmed[0]).trim() && !isPaintedBlankLine(trimmed[0])) {
        trimmed.shift();
    }
    return trimmed;
}

export function windowRenderedLinesFromBottom(lines: string[], maxRows: number, scrollOffset = 0): TerminalRenderedWindow {
    if (maxRows <= 0) {
        return { lines: [], startRow: 0, totalRows: lines.length };
    }
    const totalRows = lines.length;
    if (totalRows <= maxRows) {
        return { lines: lines.slice(), startRow: 0, totalRows };
    }
    const boundedOffset = Math.max(0, Math.min(scrollOffset, totalRows - maxRows));
    const startRow = Math.max(0, totalRows - maxRows - boundedOffset);
    return {
        lines: lines.slice(startRow, startRow + maxRows),
        startRow,
        totalRows
    };
}

function trimRenderedBlockEdge(lines: string[], maxRows: number, fromEnd: boolean): string[] {
    if (maxRows <= 0) {
        return [];
    }
    if (lines.length <= maxRows) {
        return lines.slice();
    }
    if (maxRows === 1) {
        return ['…'];
    }
    if (fromEnd) {
        return ['…', ...lines.slice(lines.length - (maxRows - 1))];
    }
    return [...lines.slice(0, maxRows - 1), '…'];
}

export function windowRenderedBlocksFromBottomWithContext(blocks: string[][], maxRows: number, minLatestRows = 0): TerminalRenderedWindow {
    if (maxRows <= 0) {
        return { lines: [], startRow: 0, totalRows: 0 };
    }
    const normalizedBlocks = blocks
        .map(block => compactRenderedLines(block, block.length || 0))
        .filter(block => block.length > 0);
    if (!normalizedBlocks.length) {
        return { lines: [], startRow: 0, totalRows: 0 };
    }
    const totalRows = normalizedBlocks.reduce((sum, block) => sum + block.length, 0);
    const rowOffsets: number[] = [];
    let nextOffset = 0;
    normalizedBlocks.forEach(block => {
        rowOffsets.push(nextOffset);
        nextOffset += block.length;
    });
    if (totalRows <= maxRows) {
        return {
            lines: normalizedBlocks.flat(),
            startRow: 0,
            totalRows
        };
    }
    const latestIndex = normalizedBlocks.length - 1;
    const latestBlock = normalizedBlocks[latestIndex];
    if (normalizedBlocks.length === 1) {
        return {
            lines: trimRenderedBlockEdge(latestBlock, maxRows, true),
            startRow: rowOffsets[latestIndex] + Math.max(0, latestBlock.length - Math.max(1, maxRows - 1)),
            totalRows
        };
    }
    const latestFloor = Math.max(1, Math.min(maxRows, minLatestRows || 0));
    const historyRows = Math.max(0, maxRows - latestFloor);
    const priorLines = normalizedBlocks.slice(0, latestIndex).flat();
    const historyWindow = historyRows > 0 ? trimRenderedBlockEdge(priorLines, historyRows, true) : [];
    const latestRows = Math.max(1, maxRows - historyWindow.length);
    const latestWindow = latestBlock.length > latestRows
        ? trimRenderedBlockEdge(latestBlock, latestRows, true)
        : latestBlock.slice();
    const rendered = [...historyWindow, ...latestWindow];
    const priorTotalRows = rowOffsets[latestIndex];
    const historyStartRow = historyWindow.length === 0
        ? rowOffsets[latestIndex]
        : priorLines.length <= historyWindow.length
            ? 0
            : Math.max(0, priorTotalRows - Math.max(0, historyWindow.length - 1));
    const latestStartRow = latestBlock.length > latestRows
        ? rowOffsets[latestIndex] + Math.max(0, latestBlock.length - Math.max(1, latestRows - 1))
        : rowOffsets[latestIndex];
    return {
        lines: rendered.slice(-maxRows),
        startRow: historyWindow.length > 0 ? historyStartRow : latestStartRow,
        totalRows
    };
}

export function compactRenderedBlocksWindow(blocks: string[][], maxRows: number, anchorIndex = -1): TerminalRenderedWindow {
    if (maxRows <= 0) {
        return { lines: [], startRow: 0, totalRows: 0 };
    }
    const normalizedBlocks = blocks
        .map(block => compactRenderedLines(block, block.length || 0))
        .filter(block => block.length > 0);
    if (!normalizedBlocks.length) {
        return { lines: [], startRow: 0, totalRows: 0 };
    }
    const totalRows = normalizedBlocks.reduce((sum, block) => sum + block.length, 0);
    const rowOffsets: number[] = [];
    let nextOffset = 0;
    normalizedBlocks.forEach(block => {
        rowOffsets.push(nextOffset);
        nextOffset += block.length;
    });
    if (totalRows <= maxRows) {
        return {
            lines: normalizedBlocks.flat(),
            startRow: 0,
            totalRows
        };
    }

    const resolvedAnchor = Math.max(0, Math.min(
        normalizedBlocks.length - 1,
        anchorIndex >= 0 ? anchorIndex : normalizedBlocks.length - 1
    ));
    const anchorBlock = normalizedBlocks[resolvedAnchor];
    if (anchorBlock.length >= maxRows) {
        const fromEnd = resolvedAnchor > 0;
        return {
            lines: trimRenderedBlockEdge(anchorBlock, maxRows, fromEnd),
            startRow: fromEnd
                ? rowOffsets[resolvedAnchor] + Math.max(0, anchorBlock.length - Math.max(1, maxRows - 1))
                : rowOffsets[resolvedAnchor],
            totalRows
        };
    }

    let start = resolvedAnchor;
    let end = resolvedAnchor;
    let usedRows = anchorBlock.length;
    const centered = resolvedAnchor < normalizedBlocks.length - 1;
    let preferNext = centered;

    const tryExtend = (direction: 'prev' | 'next'): boolean => {
        if (direction === 'prev') {
            const nextIndex = start - 1;
            if (nextIndex < 0) {
                return false;
            }
            const nextBlock = normalizedBlocks[nextIndex];
            if (usedRows + nextBlock.length > maxRows) {
                return false;
            }
            start = nextIndex;
            usedRows += nextBlock.length;
            return true;
        }
        const nextIndex = end + 1;
        if (nextIndex >= normalizedBlocks.length) {
            return false;
        }
        const nextBlock = normalizedBlocks[nextIndex];
        if (usedRows + nextBlock.length > maxRows) {
            return false;
        }
        end = nextIndex;
        usedRows += nextBlock.length;
        return true;
    };

    while (usedRows < maxRows) {
        const primary = preferNext ? 'next' : 'prev';
        const secondary = preferNext ? 'prev' : 'next';
        const extended = tryExtend(primary) || tryExtend(secondary);
        if (!extended) {
            break;
        }
        if (centered) {
            preferNext = !preferNext;
        }
    }

    const rendered: string[] = [];
    const remainingRows = maxRows - usedRows;
    let startRow = rowOffsets[start];
    if (remainingRows > 0 && start > 0) {
        const previousBlock = normalizedBlocks[start - 1];
        rendered.push(...trimRenderedBlockEdge(previousBlock, remainingRows, true));
        startRow = previousBlock.length > remainingRows
            ? rowOffsets[start - 1] + Math.max(0, previousBlock.length - Math.max(1, remainingRows - 1))
            : rowOffsets[start - 1];
    }
    for (let index = start; index <= end; index++) {
        rendered.push(...normalizedBlocks[index]);
    }
    if (remainingRows > 0 && rendered.length < maxRows && end < normalizedBlocks.length - 1) {
        rendered.push(...trimRenderedBlockEdge(
            normalizedBlocks[end + 1],
            Math.max(0, maxRows - rendered.length),
            false
        ));
    }
    return {
        lines: rendered.slice(0, maxRows),
        startRow,
        totalRows
    };
}

export function compactRenderedBlocks(blocks: string[][], maxRows: number, anchorIndex = -1): string[] {
    return compactRenderedBlocksWindow(blocks, maxRows, anchorIndex).lines;
}

function windowTerminalBlocksForPrimaryScreen(blocks: string[][], maxRows: number, minLatestRows = 0): TerminalRenderedWindow {
    if (maxRows <= 0) {
        return { lines: [], startRow: 0, totalRows: 0 };
    }
    const normalizedBlocks = blocks
        .map(block => compactRenderedLines(block, block.length || 0))
        .filter(block => block.length > 0);
    const totalRows = normalizedBlocks.reduce((sum, block) => sum + block.length, 0);
    if (totalRows <= maxRows) {
        return {
            lines: normalizedBlocks.flat(),
            startRow: 0,
            totalRows
        };
    }
    const latestBlock = normalizedBlocks[normalizedBlocks.length - 1] || [];
    const latestRows = Math.min(latestBlock.length, Math.max(0, minLatestRows), maxRows);
    const latestTail = latestRows > 0 ? latestBlock.slice(latestBlock.length - latestRows) : [];
    const remainingRows = Math.max(0, maxRows - latestTail.length);
    const precedingLines = normalizedBlocks
        .slice(0, latestRows >= latestBlock.length ? -1 : normalizedBlocks.length)
        .flat();
    const precedingWindow = windowRenderedLinesFromBottom(precedingLines, remainingRows, 0);
    const lines = [...precedingWindow.lines, ...latestTail].slice(-maxRows);
    return {
        lines,
        startRow: Math.max(0, totalRows - lines.length),
        totalRows
    };
}

function normalizeTerminalScreenSections(sections?: TerminalPrimaryScreenSection[]): TerminalPrimaryScreenSection[] {
    return (sections || [])
        .map(section => ({
            ...section,
            lines: (section.lines || []).slice(),
            regions: (section.regions || []).slice(),
            cursorTargets: (section.cursorTargets || []).slice()
        }))
        .filter(section => section.lines.length > 0);
}

export function composeTerminalScreenSections(
    ...sources: Array<TerminalPrimaryScreenSectionSource | string[] | null | undefined | false>
): TerminalPrimaryScreenSection[] {
    const sections: TerminalPrimaryScreenSection[] = [];
    sources.forEach(source => {
        if (!source) {
            return;
        }
        if (Array.isArray(source)) {
            if (source.length) {
                sections.push({ lines: source.slice() });
            }
            return;
        }
        const lines = (source.lines || []).slice();
        if (!lines.length) {
            return;
        }
        sections.push({
            id: source.id,
            lines,
            regions: (source.regions || []).slice(),
            cursorTargets: source.cursorTargets?.length
                ? source.cursorTargets.slice()
                : source.cursorTarget ? [source.cursorTarget] : []
        });
    });
    return sections;
}

function createTerminalScreenSection(id: string, lines: string[] = []): TerminalPrimaryScreenSection | undefined {
    return lines.length ? { id, lines } : undefined;
}

function flattenTerminalScreenSections(sections: TerminalPrimaryScreenSection[]): string[] {
    return sections.flatMap(section => section.lines || []);
}

function collectTerminalSectionRegions(
    sections: TerminalPrimaryScreenSection[],
    startRow: number,
    visibleStartRow: number,
    visibleEndRow: number
): TerminalRenderRegion[] {
    const regions: TerminalRenderRegion[] = [];
    let offset = startRow;
    sections.forEach(section => {
        const sectionStart = offset;
        const sectionEnd = sectionStart + section.lines.length;
        if (section.id) {
            regions.push({ id: section.id, startRow: sectionStart, endRow: sectionEnd });
        }
        (section.regions || []).forEach(region => {
            regions.push({
                id: region.id,
                startRow: sectionStart + region.startRow,
                endRow: sectionStart + region.endRow
            });
        });
        offset = sectionEnd;
    });
    return regions
        .map(region => ({
            id: region.id,
            startRow: Math.max(visibleStartRow, region.startRow) - visibleStartRow,
            endRow: Math.min(visibleEndRow, region.endRow) - visibleStartRow
        }))
        .filter(region => region.endRow > region.startRow);
}

function collectTerminalSectionCursorTargets(
    sections: TerminalPrimaryScreenSection[],
    startRow: number,
    visibleStartRow: number,
    visibleEndRow: number
): TerminalCursorTarget[] {
    const targets: TerminalCursorTarget[] = [];
    let offset = startRow;
    sections.forEach(section => {
        (section.cursorTargets || []).forEach(target => {
            const row = offset + target.row;
            if (row >= visibleStartRow && row < visibleEndRow) {
                targets.push({
                    row: row - visibleStartRow,
                    column: target.column
                });
            }
        });
        offset += section.lines.length;
    });
    return targets;
}

export function composePrimaryTerminalScreen(options: TerminalPrimaryScreenOptions): TerminalPrimaryScreenLayout {
    const legacyTopSection = createTerminalScreenSection('top', options.topLines || []);
    const topSections = normalizeTerminalScreenSections(
        options.topSections || (legacyTopSection ? [legacyTopSection] : [])
    );
    const topLines = flattenTerminalScreenSections(topSections);
    const transcriptBlocks = options.transcriptBlocks || [];
    const footerSections = normalizeTerminalScreenSections(options.footerSections || []);
    const footerLines = flattenTerminalScreenSections(footerSections);
    const height = typeof options.height === 'number' && Number.isFinite(options.height)
        ? Math.max(1, Math.floor(options.height))
        : undefined;
    const transcriptLines = transcriptBlocks.flatMap(block => block);
    let visibleTopLines = topLines.slice();
    const rawLines = [
        ...topLines,
        ...transcriptLines,
        ...footerLines
    ];
    let visibleTranscriptLines = transcriptLines;
    let visibleFooterLines = footerLines.slice();
    let transcriptTotalRows = transcriptLines.length;
    let transcriptMaxScrollOffset = 0;

    if (height !== undefined && rawLines.length > height && transcriptLines.length > 0) {
        const tailRows = footerLines.length;
        const availableTopAndTranscriptRows = Math.max(0, height - tailRows);
        const reservedTranscriptRows = Math.min(
            Math.max(0, options.minContextRows || 0),
            availableTopAndTranscriptRows,
            transcriptLines.length
        );
        visibleTopLines = topLines.slice(0, Math.max(0, availableTopAndTranscriptRows - reservedTranscriptRows));
        const availableTranscriptRows = Math.max(0, availableTopAndTranscriptRows - visibleTopLines.length);
        const window = options.scrollOffset && options.scrollOffset > 0
            ? windowRenderedLinesFromBottom(transcriptLines, availableTranscriptRows, options.scrollOffset)
            : typeof options.anchorBlockIndex === 'number' && options.anchorBlockIndex >= 0
                ? compactRenderedBlocksWindow(transcriptBlocks, availableTranscriptRows, options.anchorBlockIndex)
                : windowTerminalBlocksForPrimaryScreen(transcriptBlocks, availableTranscriptRows, options.minContextRows || 0);
        visibleTranscriptLines = window.lines;
        transcriptTotalRows = window.totalRows;
        transcriptMaxScrollOffset = Math.max(0, window.totalRows - window.lines.length);
        if ((options.scrollOffset || 0) === 0 && window.startRow > 0 && options.overflowLine) {
            visibleFooterLines = [options.overflowLine, ...visibleFooterLines];
        }
    }

    const composedLines = [
        ...visibleTopLines,
        ...visibleTranscriptLines,
        ...visibleFooterLines
    ];
    const visibleStartRow = height === undefined ? 0 : Math.max(0, composedLines.length - height);
    const visibleEndRow = composedLines.length;
    const lines = height === undefined ? composedLines : composedLines.slice(-height);
    const transcriptStartRow = visibleTopLines.length;
    const footerStartRow = transcriptStartRow + visibleTranscriptLines.length;
    const regions = [
        ...collectTerminalSectionRegions(topSections, 0, visibleStartRow, visibleEndRow),
        {
            id: 'transcript',
            startRow: transcriptStartRow,
            endRow: footerStartRow
        },
        ...collectTerminalSectionRegions(footerSections, footerStartRow, visibleStartRow, visibleEndRow)
    ]
        .map(region => region.id === 'transcript'
            ? {
                id: region.id,
                startRow: Math.max(visibleStartRow, region.startRow) - visibleStartRow,
                endRow: Math.min(visibleEndRow, region.endRow) - visibleStartRow
            }
            : region)
        .filter(region => region.endRow > region.startRow);
    const cursorTargets = [
        ...collectTerminalSectionCursorTargets(topSections, 0, visibleStartRow, visibleEndRow),
        ...collectTerminalSectionCursorTargets(footerSections, footerStartRow, visibleStartRow, visibleEndRow)
    ];
    const legacyInputRegion = regions.find(region => region.id === 'input');
    return {
        lines,
        regions,
        cursorTargets,
        visibleTranscriptLines,
        visibleBottomLines: visibleFooterLines,
        inputStartRow: legacyInputRegion?.startRow ?? footerStartRow - visibleStartRow,
        transcriptStartRow: Math.max(0, transcriptStartRow - visibleStartRow),
        transcriptVisibleRows: visibleTranscriptLines.length,
        transcriptTotalRows,
        transcriptMaxScrollOffset
    };
}

export function createTerminalPrimaryRenderState(): TerminalPrimaryRenderState {
    return {
        renderKey: '',
        paintedLines: [],
        paintedWidth: 0,
        stablePrefixRows: 0,
        cursorRow: 0,
        cursorTarget: undefined,
        terminalRow: 0,
        cursorMode: 'bottom',
        regions: []
    };
}

export function renderPrimaryTerminalScreen(options: TerminalPrimaryRenderOptions): TerminalPrimaryRenderResult {
    const previous = options.state || createTerminalPrimaryRenderState();
    const width = Math.max(1, Math.floor(options.width || 1));
    const fittedLines = (options.lines || []).map(line => fitAnsiLine(String(line || ''), width));
    const cursorMode = options.cursorMode || 'prompt';
    const cursorTarget = options.cursorTarget
        ? {
            row: Math.max(0, Math.floor(options.cursorTarget.row || 0)),
            column: Math.max(0, Math.floor(options.cursorTarget.column || 0))
        }
        : undefined;
    const cursorRow = Math.max(0, Math.min(
        Math.floor(options.cursorRow ?? Math.max(0, fittedLines.length - 1)),
        Math.max(0, fittedLines.length - 1)
    ));
    const stablePrefixRows = Math.max(0, Math.min(
        Math.floor(options.stablePrefixRows || 0),
        fittedLines.length
    ));
    const nextRenderKey = `inline:${width}:${fittedLines.join('\n')}`;
    const placeCursor = (output: string, terminalRow: number): { output: string; terminalRow: number } => {
        if (!options.placeCursor || !cursorTarget || cursorMode !== 'prompt') {
            return { output, terminalRow };
        }
        const target = {
            row: Math.max(0, Math.min(cursorTarget.row, Math.max(0, fittedLines.length - 1))),
            column: cursorTarget.column
        };
        return {
            output: `${output}${buildTerminalCursorSequence({
                target,
                width,
                currentRow: terminalRow,
                mode: 'relative'
            })}`,
            terminalRow: target.row
        };
    };
    const isSameCursorTarget = (left?: TerminalCursorTarget, right?: TerminalCursorTarget): boolean => {
        if (!left || !right) {
            return !left && !right;
        }
        return left.row === right.row && left.column === right.column;
    };
    const createNextState = (terminalRow: number): TerminalPrimaryRenderState => ({
        renderKey: nextRenderKey,
        paintedLines: fittedLines.slice(),
        paintedWidth: width,
        stablePrefixRows,
        cursorRow,
        cursorTarget,
        terminalRow,
        cursorMode,
        regions: options.regions || []
    });
    if (nextRenderKey === previous.renderKey) {
        if (!options.placeCursor
            || cursorMode !== 'prompt'
            || !cursorTarget
            || (previous.cursorMode === cursorMode
                && previous.terminalRow === cursorTarget.row
                && isSameCursorTarget(previous.cursorTarget, cursorTarget))) {
            return {
                output: '',
                fittedLines,
                cursorRow,
                terminalRow: previous.terminalRow ?? cursorRow,
                changed: false,
                state: createNextState(previous.terminalRow ?? cursorRow)
            };
        }
        const placed = placeCursor('', previous.terminalRow ?? previous.cursorRow);
        return {
            output: placed.output,
            fittedLines,
            cursorRow,
            terminalRow: placed.terminalRow,
            changed: false,
            state: createNextState(placed.terminalRow)
        };
    }

    if (previous.renderKey.startsWith('inline:')
        && width === previous.paintedWidth
        && previous.paintedLines.length === fittedLines.length) {
        const commands: string[] = ['\r'];
        let terminalRow = previous.terminalRow ?? previous.cursorRow;
        fittedLines.forEach((line, index) => {
            if (previous.paintedLines[index] === line) {
                return;
            }
            const delta = index - terminalRow;
            if (delta < 0) {
                commands.push(`\x1b[${Math.abs(delta)}A`);
            } else if (delta > 0) {
                commands.push(`\x1b[${delta}B`);
            }
            const band = options.rowBands?.get(index);
            const previousLine = previous.paintedLines[index] || '';
            const outsideUnchanged = band
                ? stripTerminalAnsi(sliceStyledColumns(previousLine, 0, band.start))
                    === stripTerminalAnsi(sliceStyledColumns(line, 0, band.start))
                    && stripTerminalAnsi(sliceStyledColumns(previousLine, band.end, Number.MAX_SAFE_INTEGER))
                        === stripTerminalAnsi(sliceStyledColumns(line, band.end, Number.MAX_SAFE_INTEGER))
                : false;
            if (band && outsideUnchanged) {
                const segment = sliceStyledColumns(line, band.start, band.end);
                const segmentWidth = getDisplayWidth(stripTerminalAnsi(segment));
                const padding = ' '.repeat(Math.max(0, band.end - band.start - segmentWidth));
                commands.push(`\r\x1b[${Math.max(1, band.start + 1)}G${segment}${padding}`);
            } else {
                commands.push(`\r${line}\x1b[K`);
            }
            terminalRow = index;
        });
        const placed = placeCursor(commands.join(''), terminalRow);
        return {
            output: placed.output,
            fittedLines,
            cursorRow,
            terminalRow: placed.terminalRow,
            changed: true,
            state: createNextState(placed.terminalRow)
        };
    }

    const previousStablePrefixRows = Math.max(0, Math.min(
        previous.stablePrefixRows,
        previous.paintedLines.length
    ));
    const commonPrefixRows = resolveCommonPrefixRowCount(previous.paintedLines, fittedLines);
    const stablePrefixExtendsPrevious = previous.renderKey.startsWith('inline:')
        && width === previous.paintedWidth
        && previous.cursorMode === 'prompt'
        && previousStablePrefixRows > 0
        && stablePrefixRows >= previousStablePrefixRows
        && previous.paintedLines.slice(0, previousStablePrefixRows).every((line, index) => line === fittedLines[index]);

    let output = '';
    let terminalRow = fittedLines.length ? fittedLines.length - 1 : 0;
    if (stablePrefixExtendsPrevious && previousStablePrefixRows < previous.paintedLines.length) {
        const commands: string[] = ['\r'];
        const previousTerminalRow = previous.terminalRow ?? previous.cursorRow;
        const linesUp = Math.max(0, previousTerminalRow - previousStablePrefixRows);
        if (linesUp > 0) {
            commands.push(`\x1b[${linesUp}A`);
        }
        commands.push('\x1b[J');
        const appendedLines = fittedLines.slice(previousStablePrefixRows);
        output = `${commands.join('')}${appendedLines.length ? appendedLines.join('\n') : ''}`;
        terminalRow = previousStablePrefixRows + Math.max(0, appendedLines.length - 1);
    } else if (previous.renderKey.startsWith('inline:')
        && width === previous.paintedWidth
        && fittedLines.length > previous.paintedLines.length
        && previous.paintedLines.every((line, index) => line === fittedLines[index])) {
        const previousTerminalRow = Math.max(0, Math.min(
            previous.terminalRow ?? previous.cursorRow,
            Math.max(0, previous.paintedLines.length - 1)
        ));
        const linesDown = Math.max(0, previous.paintedLines.length - 1 - previousTerminalRow);
        const appendedLines = fittedLines.slice(previous.paintedLines.length);
        output = [
            '\r',
            linesDown > 0 ? `\x1b[${linesDown}B` : '',
            appendedLines.length ? `\n${appendedLines.join('\n')}` : ''
        ].join('');
        terminalRow = fittedLines.length ? fittedLines.length - 1 : 0;
    } else if (previous.renderKey.startsWith('inline:')
        && width === previous.paintedWidth
        && commonPrefixRows > 0) {
        const previousTerminalRow = Math.max(0, Math.min(
            previous.terminalRow ?? previous.cursorRow,
            Math.max(0, previous.paintedLines.length - 1)
        ));
        const commands: string[] = ['\r'];
        const delta = commonPrefixRows - previousTerminalRow;
        if (delta < 0) {
            commands.push(`\x1b[${Math.abs(delta)}A`);
        } else if (delta > 0) {
            commands.push(`\x1b[${delta}B`);
        }
        commands.push('\x1b[J');
        const updatedLines = fittedLines.slice(commonPrefixRows);
        output = `${commands.join('')}${updatedLines.length ? updatedLines.join('\n') : ''}`;
        terminalRow = updatedLines.length
            ? commonPrefixRows + updatedLines.length - 1
            : Math.max(0, Math.min(commonPrefixRows, Math.max(0, fittedLines.length - 1)));
    } else {
        const previousAnchorRow = Math.max(0, Math.min(
            previous.terminalRow ?? previous.cursorRow,
            Math.max(0, previous.paintedLines.length - 1)
        ));
        const commands: string[] = [];
        if (!previous.renderKey) {
            // Fresh-surface takeover must clear: re-attach paths (e.g. resetTerminalRenderState)
            // create a new surface without prepare(), so paint starts from unknown screen content.
            commands.push(buildClearScreenSequence(false));
        } else if (previous.renderKey.startsWith('inline:') && previous.paintedLines.length) {
            commands.push('\r');
            if (previousAnchorRow > 0) {
                commands.push(`\x1b[${previousAnchorRow}A`);
            }
            commands.push('\x1b[J');
        }
        output = `${commands.join('')}${fittedLines.length ? fittedLines.join('\n') : ''}`;
    }

    const placed = placeCursor(output, terminalRow);
    return {
        output: placed.output,
        fittedLines,
        cursorRow,
        terminalRow: placed.terminalRow,
        changed: true,
        state: createNextState(placed.terminalRow)
    };
}

export function mergeTerminalRowBands(
    first?: Map<number, { start: number; end: number }>,
    second?: Map<number, { start: number; end: number }>
): Map<number, { start: number; end: number }> | undefined {
    if (!first?.size && !second?.size) {
        return undefined;
    }
    const merged = new Map<number, { start: number; end: number }>();
    for (const source of [first, second]) {
        if (!source) {
            continue;
        }
        source.forEach((band, row) => {
            const existing = merged.get(row);
            merged.set(row, existing
                ? { start: Math.min(existing.start, band.start), end: Math.max(existing.end, band.end) }
                : { ...band });
        });
    }
    return merged;
}

function resolveCommonPrefixRowCount(previousLines: string[], nextLines: string[]): number {
    const max = Math.min(previousLines.length, nextLines.length);
    let index = 0;
    while (index < max && previousLines[index] === nextLines[index]) {
        index++;
    }
    return index;
}

export function formatDisplayDraft(value: string, cursor: number): string {
    void cursor;
    return value;
}

export function isSuggestionMenu(menu?: TerminalMenuStateLike | null): boolean {
    return menu?.title === 'Suggestions';
}

export function buildSuggestionMenuOptions(state: SuggestionState): SelectMenuOption[] {
    return state.items.map(item => ({
        label: item.label,
        value: item.value
    }));
}

export function renderSelectMenu(title: string, options: SelectMenuOption[], selectedIndex: number, hint = DEFAULT_CONSOLE_SELECT_HINT): string[] {
    const labelColumnWidth = resolveConsoleOptionLabelColumnWidth(options, 0);
    return [
        ...String(title || '').split('\n'),
        '',
        ...options.map((option, index) => formatConsoleSelectOptionTableRow(
            index,
            option.label,
            index === selectedIndex,
            option.description || '',
            labelColumnWidth
        )),
        '',
        hint
    ];
}

export function resolveSelectMenuOptionIndexFromRow(row: number, title: string, optionCount: number, startRow = 1): number {
    const titleLines = Math.max(1, String(title || '').split('\n').length);
    const firstOptionRow = startRow + titleLines + 2;
    const index = row - firstOptionRow;
    if (index < 0 || index >= optionCount) {
        return -1;
    }
    return index;
}

export function findSelectMenuOptionIndexFromRenderedLines(
    renderedLines: string[],
    title: string,
    optionCount: number,
    row: number
): number {
    if (!renderedLines.length || optionCount <= 0 || row < 1 || row > renderedLines.length) {
        return -1;
    }
    const normalized = renderedLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
    const titleLines = String(title || '').split('\n').filter(line => line.length > 0);
    const firstTitle = titleLines[0] || '';
    const titleStart = firstTitle ? normalized.findIndex(line => line.includes(firstTitle)) : -1;
    if (titleStart < 0) {
        return -1;
    }
    const optionPattern = /(?:^|\s|\u2502)[›>]?\s*\d+\.\s/;
    const optionRows: number[] = [];
    for (let index = titleStart + Math.max(1, titleLines.length); index < normalized.length; index++) {
        if (optionPattern.test(normalized[index])) {
            optionRows.push(index + 1);
        }
    }
    if (!optionRows.length) {
        return -1;
    }
    const index = optionRows.indexOf(row);
    if (index < 0 || index >= optionCount) {
        return -1;
    }
    return index;
}

export function parseTerminalMouseEvent(input: ConsoleTextChunk): SelectMenuMouseEvent | undefined {
    const text = decodeConsoleTextChunk(input);
    const match = text.match(/\x1b\[<(\d+);(\d+);(\d+)([mM])/);
    if (match) {
        return {
            button: parseInt(match[1], 10),
            x: parseInt(match[2], 10),
            y: parseInt(match[3], 10),
            release: match[4] === 'm'
        };
    }
    const x10 = text.match(/\x1b\[M[\s\S]{3}/);
    return x10 && x10.index != null ? decodeX10MouseEvent(text, x10.index)?.event : undefined;
}

export function formatClockTime(value?: number): string {
    if (!value || !Number.isFinite(value)) {
        return '--:--:--';
    }
    const date = new Date(value);
    const parts = [date.getHours(), date.getMinutes(), date.getSeconds()]
        .map(part => String(part).padStart(2, '0'));
    return parts.join(':');
}

export function renderToolRunLine(run: TerminalToolRunItem): string {
    const icon = run.status === 'running'
        ? '[run]'
        : run.status === 'success'
            ? '[ok ]'
            : '[err]';
    const duration = run.durationMs != null ? ` ${run.durationMs}ms` : '';
    return `${formatClockTime(run.updatedAt)} ${icon} ${run.name}${duration} ${run.message}`.trim();
}

export function renderActivityLine(activity: TerminalActivityItem): string {
    return `${formatClockTime(activity.createdAt)} [${activity.kind}] ${activity.message}`;
}

export function sortToolRuns(runs: TerminalToolRunItem[]): TerminalToolRunItem[] {
    const rank = (status: TerminalToolRunItem['status']) => {
        switch (status) {
            case 'running':
                return 0;
            case 'error':
                return 1;
            case 'success':
            default:
                return 2;
        }
    };
    return runs.slice().sort((left, right) => {
        const statusDiff = rank(left.status) - rank(right.status);
        if (statusDiff !== 0) {
            return statusDiff;
        }
        return (right.updatedAt || 0) - (left.updatedAt || 0);
    });
}

export function getActiveInputToken(input: string): string {
    const match = input.match(/(^|\s)([\/@][^\s]*)$/);
    return match?.[2] || '';
}

export function buildMentionCandidates(toolNames: string[] = []): string[] {
    const mentions = ['@workspace', '@model', '@tools', '@session'];
    toolNames.forEach(name => mentions.push(`@${name}`));
    return Array.from(new Set(mentions));
}

export function resolveInputSuggestions(input: string, commands: string[] = CHAT_COMMANDS, mentions: string[] = []): SuggestionItem[] {
    const token = getActiveInputToken(input);
    if (!token) {
        return [
            { group: 'Hints', label: 'Type / for commands', value: 'Type / for commands' },
            { group: 'Hints', label: 'Type @ for mentions', value: 'Type @ for mentions' }
        ];
    }
    if (token.startsWith('/')) {
        const matches = commands.filter(item => item.startsWith(token));
        return (matches.length ? matches : commands).map(item => ({
            group: 'Commands' as const,
            label: item,
            value: item
        }));
    }
    if (token.startsWith('@')) {
        const matches = mentions.filter(item => item.startsWith(token));
        return (matches.length ? matches : mentions).map(item => ({
            group: 'Mentions' as const,
            label: item,
            value: item
        }));
    }
    return [];
}

export function extractMentions(input: string): string[] {
    const matches = input.match(/(^|\s)@([a-zA-Z0-9_.-]+)/g) || [];
    return Array.from(new Set(matches.map(item => item.trim())));
}

export function buildMentionContextLines(mentions: string[], options: MentionContextOptions): string[] {
    const lines: string[] = [];
    const toolMap = new Map((options.tools || []).map(tool => [tool.name, tool]));
    mentions.forEach(mention => {
        const name = mention.slice(1);
        switch (name) {
            case 'workspace':
                lines.push(`Workspace: ${options.workspace}`);
                break;
            case 'session':
                lines.push(`Session: ${options.sessionId}`);
                break;
            case 'model':
                lines.push(`Model: ${options.provider} / ${options.model}`);
                break;
            case 'tools':
                lines.push(`Tools: ${(options.tools || []).map(tool => tool.name).join(', ') || '(none)'}`);
                break;
            default: {
                const tool = toolMap.get(name);
                if (tool) {
                    lines.push(`Tool ${tool.name}: toolset=${tool.toolset || 'default'}, active=${tool.active === false ? 'no' : 'yes'}`);
                }
                break;
            }
        }
    });
    return lines;
}

export function enrichPromptWithMentions(input: string, options: MentionContextOptions): string {
    const mentions = extractMentions(input);
    if (!mentions.length) {
        return input;
    }
    const contextLines = buildMentionContextLines(mentions, options);
    if (!contextLines.length) {
        return input;
    }
    return [
        '[Mention Context]',
        ...contextLines,
        '',
        input
    ].join('\n');
}

export function normalizeSuggestionState(items: SuggestionItem[], selectedIndex = 0): SuggestionState {
    if (!items.length) {
        return { items: [], selectedIndex: -1 };
    }
    const nextIndex = Math.max(0, Math.min(items.length - 1, selectedIndex));
    return { items, selectedIndex: nextIndex };
}

export function moveSuggestionSelection(state: SuggestionState, delta: number): SuggestionState {
    if (!state.items.length) {
        return { items: [], selectedIndex: -1 };
    }
    const next = (state.selectedIndex + delta + state.items.length) % state.items.length;
    return { items: state.items, selectedIndex: next };
}

export function applySuggestionToInput(input: string, suggestion: string): string {
    const token = getActiveInputToken(input);
    if (!token) {
        return input;
    }
    return `${input.slice(0, input.length - token.length)}${suggestion} `;
}

export function shouldAcceptSuggestionOnEnter(input: string, state: SuggestionState): boolean {
    if (state.selectedIndex < 0 || state.selectedIndex >= state.items.length) {
        return false;
    }
    const token = getActiveInputToken(input);
    if (!token) {
        return false;
    }
    if (token.startsWith('/')) {
        return false;
    }
    const suggestion = state.items[state.selectedIndex]?.value;
    return !!suggestion && suggestion !== token && suggestion.startsWith(token);
}

export function resolveUniqueCommandPrefix(input: string, commands: string[] = CHAT_COMMANDS): string {
    const trimmed = input.trim();
    if (!trimmed.startsWith('/')) {
        return trimmed;
    }
    const matches = commands.filter(item => item.startsWith(trimmed));
    return matches.length === 1 ? matches[0] : trimmed;
}

export function renderDraftLine(line: string): string {
    return line.replace(/(^|\s)(@[\w.-]+)/g, (_match, prefix, mention) => `${prefix}[${mention}]`);
}

export function applyTerminalInputChunk(value: string, cursor: number, chunk: ConsoleTextChunk): TerminalDraftState {
    const text = decodeConsoleTextChunk(chunk);
    if (!text || parseTerminalMouseEvent(text)) {
        return { value, cursor };
    }
    return applyConsoleTextInputChunk(value, cursor, text);
}

export function buildTerminalHeaderLine(options: TerminalHeaderOptions): string {
    return fitLine(
        `${options.provider} / ${options.model}  |  ${options.status}  |  ${options.tasksCount} tasks  |  ${options.runningToolsLabel}`,
        options.width
    );
}

export function buildTerminalSubHeaderLine(options: TerminalSubHeaderOptions): string {
    return fitLine(
        `session ${options.sessionId}  |  ${options.workspace}`,
        options.width
    );
}

export function buildConversationLines(options: TerminalConversationOptions): string[] {
    const renderedLines = options.renderedLines || [];
    if (renderedLines.length) {
        return renderedLines
            .flatMap((line: string) => [line, ''])
            .slice(-options.maxLines);
    }
    const messages = options.messages || [];
    return messages
        .slice(-8)
        .flatMap((message: any) => renderConversationMessage(message.role, message.content, options.width))
        .slice(-options.maxLines);
}

export function renderMessagePreview(role: string, content: string, width = 160): string[] {
    const normalized = String(content || '')
        .replace(/\r/g, '')
        .split('\n')
        .map(line => line.trimEnd());
    if (!normalized.length) {
        return [`${role}> `];
    }
    const lines: string[] = [];
    normalized.forEach((line, index) => {
        const prefix = index === 0 ? `${role}> ` : '... ';
        const value = line || '';
        if (!value) {
            lines.push(prefix);
            return;
        }
        let rest = value;
        const chunkWidth = Math.max(24, width - prefix.length);
        while (rest.length > chunkWidth) {
            lines.push(`${prefix}${rest.slice(0, chunkWidth)}`);
            rest = rest.slice(chunkWidth);
        }
        lines.push(`${prefix}${rest}`);
    });
    return lines;
}

export function renderConversationMessage(role: string, content: string, width = 160): string[] {
    const normalized = String(content || '')
        .replace(/\r/g, '')
        .split('\n')
        .map(line => line.trimEnd());
    const label = role === 'user'
        ? 'you'
        : role === 'assistant'
            ? 'agent'
            : (role || 'system').toLowerCase();
    const firstPrefix = `${label}> `;
    const nextPrefix = '... ';
    if (!normalized.length) {
        return [firstPrefix];
    }
    const lines: string[] = [];
    normalized.forEach((line, index) => {
        const prefix = index === 0 ? firstPrefix : nextPrefix;
        const value = line || '';
        if (!value) {
            lines.push(prefix);
            return;
        }
        let rest = value;
        const chunkWidth = Math.max(24, width - prefix.length);
        while (rest.length > chunkWidth) {
            lines.push(`${prefix}${rest.slice(0, chunkWidth)}`);
            rest = rest.slice(chunkWidth);
        }
        lines.push(`${prefix}${rest}`);
    });
    return [...lines, ''];
}

export function renderToolDetail(run?: TerminalToolRunItem & Record<string, any>): string[] {
    if (!run) {
        return ['(none)'];
    }
    const lines = [
        `Name: ${run.name}`,
        `Status: ${run.status}`,
        `Updated: ${formatClockTime(run.updatedAt)}`
    ];
    if (run.executionMode) {
        lines.push(`Mode: ${run.executionMode}`);
    }
    if (run.attemptCount != null) {
        lines.push(`Attempts: ${run.attemptCount}`);
    }
    if (run.durationMs != null) {
        lines.push(`Duration: ${run.durationMs}ms`);
    }
    if (run.toolCallId) {
        lines.push(`Tool Call: ${run.toolCallId}`);
    }
    if (run.inputSummary) {
        lines.push(`Input: ${run.inputSummary}`);
    }
    if (run.outputSummary) {
        lines.push(`Output: ${run.outputSummary}`);
    }
    if (run.error) {
        lines.push(`Error: ${run.error}`);
    }
    if (run.message && run.message !== 'Running') {
        lines.push(`Note: ${run.message}`);
    }
    return lines;
}

export function fitLine(line: string, width: number): string {
    if (line.length <= width) {
        return line;
    }
    if (width <= 3) {
        return line.slice(0, width);
    }
    return `${line.slice(0, width - 3)}...`;
}

export function formatSection(title: string, lines: string[], width: number, maxLines: number): string[] {
    const innerWidth = Math.max(24, width);
    const visible = (lines.length ? lines : ['(empty)']).slice(-maxLines);
    const header = `[ ${title} ]`;
    return [
        fitLine(header, innerWidth),
        ...visible.map(line => `  ${fitLine(line, Math.max(16, innerWidth - 2))}`)
    ];
}

export interface TerminalPanelRenderOptions {
    footerLines?: string[];
}

export function renderPanel(
    title: string,
    lines: string[],
    width: number,
    height?: number,
    options: TerminalPanelRenderOptions = {}
): string[] {
    const panelWidth = Math.max(24, width);
    const maxHeight = typeof height === 'number' && Number.isFinite(height)
        ? Math.max(1, Math.floor(height))
        : undefined;
    const footer = (options.footerLines || [])
        .map(line => fitLine(line, panelWidth));
    const bodyHeight = maxHeight === undefined
        ? undefined
        : Math.max(0, maxHeight - 1 - footer.length);
    const source = lines.length ? lines : [''];
    const visible = bodyHeight === undefined
        ? source
        : bodyHeight > 0 ? source.slice(-bodyHeight) : [];
    const header = fitLine(`${title}`, panelWidth);
    const body = visible.map(line => `  ${fitLine(line, Math.max(16, panelWidth - 2))}`);
    return [header, ...body, ...footer];
}

function trimEdgeBlanks(lines: string[]): string[] {
    const next = lines.slice();
    while (next.length && !String(next[0] || '').trim()) {
        next.shift();
    }
    while (next.length && !String(next[next.length - 1] || '').trim()) {
        next.pop();
    }
    return next;
}

export function composeTerminalChatScreen(options: TerminalChatScreenOptions): TerminalChatScreenLayout {
    const lines: string[] = [
        options.appTitle || 'tsdi-agent',
        options.headerLine,
        options.subHeaderLine
    ];
    const conversationLines = trimEdgeBlanks(options.conversationLines || []);
    const contextLines = trimEdgeBlanks([
        ...(options.promptQuestion ? [
            `prompt  ${options.promptQuestion}`,
            'prompt  Enter confirm   /quit exit'
        ] : []),
        ...(options.notice ? [`notice  ${options.notice}`] : []),
        ...(options.latestActivity ? [`activity  ${options.latestActivity}`] : []),
        ...(options.latestToolRun ? [`tool  ${options.latestToolRun}`] : []),
        ...(options.focusedTool ? [`focus  ${options.focusedTool}`] : []),
        ...(options.toolsSummary ? [`tools  ${options.toolsSummary}`] : [])
    ]);

    if (conversationLines.length) {
        lines.push('', ...conversationLines);
    }
    if (contextLines.length) {
        lines.push('', ...contextLines);
    }
    if ((options.workingLines || []).length) {
        lines.push('', ...trimEdgeBlanks(options.workingLines || []));
    }
    if ((options.inputLines || []).length) {
        lines.push('', ...trimEdgeBlanks(options.inputLines || []));
    }

    let selectMenuScreenRow = -1;
    if ((options.selectLines || []).length) {
        selectMenuScreenRow = lines.length + 2;
        lines.push('', ...trimEdgeBlanks(options.selectLines || []));
    }

    if ((options.statusLines || []).length) {
        lines.push('', ...trimEdgeBlanks(options.statusLines || []));
    }

    return {
        lines,
        contextLines,
        selectMenuScreenRow
    };
}
