/**
 * @file Cross-platform console abstraction ports.
 *
 * agent-ui/src/ must NOT directly import from @tsdi/components/console or
 * node libraries. This file defines DI tokens and interfaces that the
 * console/ entry point (@tsdi/agent-ui/console) implements.
 */
import { InjectToken } from '@tsdi/ioc';

// ── Abstract classes (platform provides concrete implementation) ────────────

/** Handles terminal input sequences (keyboard, mouse). */
export abstract class ConsoleTerminalInputHandler {}

/** Manages terminal surface lifecycle (resize, focus, etc.). */
export abstract class ConsoleTerminalSurfaceLifecycle {}

/** Host-supplied pager HUD copy; `{index}`/`{total}` interpolate the find position. */
export interface AgentConsolePagerStatusCopy {
    plain: string;
    withMatches: string;
}

/** Accessor for the terminal surface element. */
export abstract class ConsoleTerminalSurfaceAccessor {
    /** Re-evaluate the transcript layout (fullscreen vs native scrollback) and repaint. */
    restartRendering?(): void;
    /** Drop cached panel layouts and repaint (tab restore changed state outside a dirty origin). */
    invalidateRenderCache?(): void;
    /** Coalesce intermediate renders (e.g. a session switch) into one final frame. */
    beginRenderBatch?(): void;
    endRenderBatch?(): void;
    writeTerminalClipboardText?(text: string): void;
    abstract getLastRenderedLines(): string[];
    /** Identity of the current surface; changes when rendering is restarted. */
    getRenderedFrameSurface?(): object | undefined;
    /** Monotonic revision of normal frames rendered by the current surface. */
    getRenderedFrameRevision?(): number;
    abstract getLastRenderedText(stripAnsi?: (value: string) => string): string;
    dispatchMouse?(event: SelectMenuMouseEvent): void;
    scrollViewport?(deltaRows: number): boolean;
    /** Scroll so that the given rendered row becomes the viewport top. */
    scrollViewportToRow?(row: number): boolean;
    scrollViewportToEdge?(edge: 'start' | 'end'): boolean;
    isViewportFollowing?(): boolean | undefined;
    /** Scroll offset measured from the latest row, for per-session restore. */
    getViewportScrollOffset?(): number;
    /** Restore a transcript scroll offset measured from the latest row. */
    scrollViewportToOffset?(offsetRows: number): boolean;
    /** Queue the offset until the target transcript layout exists (tab switch). */
    queueViewportOffset?(offsetRows: number): void;
    /** Queue an absolute rendered row for the next viewport layout. */
    queueViewportRow?(row: number): void;
    /** Mark the next frame as a prepend so the visible history row is preserved. */
    notifyViewportPrepend?(): void;
    /** Paint a previously rendered session frame immediately (tab hide/show). */
    paintCachedFrame?(lines: string[]): boolean;
    /** Open the base-layer transcript pager over the last full render; optional query is a find. */
    openPagerFromLastRender?(query?: string, statusCopy?: AgentConsolePagerStatusCopy): boolean;
    closePager?(): boolean;
    isPagerOpen?(): boolean;
    pagerHandleKey?(key: 'up' | 'down' | 'pageup' | 'pagedown' | 'home' | 'end'): boolean;
    pagerSearch?(query: string, options?: { caseSensitive?: boolean }): number;
    pagerScroll?(deltaRows: number): boolean;
    pagerWheel?(direction: 'up' | 'down'): boolean;
    pagerTypeChar?(char: string): number;
    pagerBackspace?(): number;
    writeRawTerminalData?(data: string): void;
    notifyNonMouseInput?(options?: { keepSelection?: boolean }): void;
    stopTerminal?(): void;
    getTerminalSize?(): { columns?: number; cols?: number; rows: number };
    /** Terminal rows actually available for scrollable content (excludes rendered chrome rows). */
    getTerminalViewportRows?(): number;
    /** Subscribe to terminal size changes; returns an unsubscribe function. */
    subscribeToSurfaceResize?(listener: () => void): () => void;
    resetTerminalRenderState?(): void;
}

/** Application bootstrap hook supplied by the platform adapter. */
export abstract class ConsoleTerminalApplicationLifecycleService {}

// ── Re-usable value types (platform-independent, defined here) ──────────────

export type ConsoleTextChunk = Uint8Array | string;

export type ConsoleEnterAction = 'submit' | 'newline' | 'confirm-selection';

export interface ConsoleTextInputChunkOptions {
    submitOnEnter?: boolean;
    ctrlKey?: boolean;
    altKey?: boolean;
    hasSelectMenu?: boolean;
}

export interface ConsoleTextInputChunkResult {
    value: string;
    cursor: number;
    shouldSubmit: boolean;
    shouldConfirmSelection: boolean;
}

export interface ConsoleSelectWindow {
    start: number;
    count: number;
}

export type ConsoleListWindow = ConsoleSelectWindow;

export interface SelectMenuMouseEvent {
    button: number;
    x: number;
    y: number;
    release: boolean;
}

export interface TerminalInputSequenceResult {
    text: string;
    controlKey?: string;
    mouse?: SelectMenuMouseEvent;
    partial: boolean;
    /** True when `text` is the verbatim payload of a bracketed paste. */
    paste?: boolean;
}

// ── ConsoleUtils — pure-function abstraction ────────────────────────────────

export interface ConsoleUtils {
    clampConsoleTextCursor(value: string, cursor: number): number;

    processConsoleTextInputChunk(
        value: string,
        cursor: number,
        chunk: Uint8Array | string,
        options?: ConsoleTextInputChunkOptions
    ): ConsoleTextInputChunkResult;

    shouldSkipConsoleHistoryEntry(entry: string): boolean;

    formatTerminalStatusFooter(model: string, profile: string, workspace: string): string;

    resolveConsoleListWindow(
        itemsLength: number,
        selectedIndex: number,
        visibleCount: number
    ): ConsoleSelectWindow;

    resolveConsoleEnterAction(options?: {
        ctrlKey?: boolean;
        altKey?: boolean;
        hasSelectMenu?: boolean;
    }): ConsoleEnterAction;

    resolveConsoleSelectWindow(
        optionsLength: number,
        selectedIndex: number,
        visibleCount: number
    ): ConsoleSelectWindow;

    formatConsoleIndexedOptionLabel(index: number, label: string, selected?: boolean): string;

    buildTerminalBrandBlock(
        width: number,
        appTitle?: string,
        model?: string,
        workspace?: string,
        version?: string
    ): string[];

    /** Cross-platform base64 encode (Buffer in Node, btoa in browser). */
    encodeBase64(bytes: Uint8Array): string;

    /** Cross-platform base64 decode (Buffer in Node, atob in browser). */
    decodeBase64(value: string): Uint8Array;
}

// ── DI tokens ──────────────────────────────────────────────────────────────

export const CONSOLE_UTILS = new InjectToken<ConsoleUtils>('ConsoleUtils');

// ── Constants (platform-independent) ───────────────────────────────────────

/** Sequence clearing the terminal screen and scrollback (ED2 + ED3 + cursor home). */
export const CLEAR_SCROLLBACK_SEQUENCE = '\x1b[2J\x1b[3J\x1b[H';

/** Default terminal column width when not detected from the environment. */
export const DEFAULT_TERMINAL_COLUMNS = 100;
