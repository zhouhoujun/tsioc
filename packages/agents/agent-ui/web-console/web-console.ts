import { Application, ApplicationContext } from '@tsdi/core';
import { DOCUMENT, FileAdapter } from '@tsdi/common';
import { Injectable } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { ComponentRef, ComponentsModule, ReactiveEffect, reactive, unwrapReactive } from '@tsdi/components';
import { ToastService } from '@tsdi/components/ui/toast';
import { installStyleSheet, UI_CSS, UI_STYLE_ID } from '@tsdi/components/ui/styles';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DomTranscriptFollower, measureDomConsoleColumns } from '@tsdi/components/html';
import { AGENT_CONSOLE_APP_RPC, AGENT_OPTIONS, AgentRuntime, AgentScheduler, COMMAND_EXECUTION_CONTROL, CommandExecutionControlPort, defaultAgentOptions, InMemoryCommandExecutionControl } from '@tsdi/agent';
import { AGENT_IDE_BRIDGE } from '@tsdi/agent-ui';
import {
    AgentConsoleComponent,
    AgentConsoleKeymapStore,
    AgentConsoleRawModeStore,
    AgentConsoleRemoteEventBridge,
    AgentConsoleSessionState,
    AgentConsoleSettingsStore,
    AGENT_CONSOLE_MARKDOWN_COMPONENT,
    ConsoleTerminalSurfaceAccessor,
    AgentConsoleStatuslineStore,
    AgentConsoleThemeStore,
    AgentConsoleTitleStore,
    AgentUiModule,
    HttpAgentConsoleAppRpc,
    RpcCommandOutputStore,
    VscodeIdeBridge,
    isVirtualTranscriptEligible,
} from '@tsdi/agent-ui';
import type { AgentConsoleMessageImage, AgentConsoleOptions } from '@tsdi/agent-ui';
import { AgentConsoleWebMarkdownComponent } from './AgentConsoleWebMarkdown';
import { AgentConsoleRemoteRuntime, AgentConsoleRemoteScheduler } from './remote-runtime';
import { openAgentConsoleDialogDeepLink } from './dialog-deeplink';
import { createComposerControlFocusHandler, focusWebConsoleComposer } from './focus-composer';
import { routeAgentConsoleWheel } from './wheel-routing';
import { routeAgentConsoleHistoryKey } from './history-keys';
import { bindContextMenuCopy } from './clipboard';
import { subscribeConsoleSurfaceResize } from './surface-resize';
import { bindAgentWebWorktree } from './worktree';
import { createRpcConsoleSettingsStore, createRpcConsoleStores } from './rpc-stores';
import { createAgentWebRemoteFileAdapter, downloadAgentWebFile } from './workspace-files';
export { createRpcConsoleSettingsStore, createRpcConsoleStores } from './rpc-stores';
import { keepTranscriptSelection } from './selection-anchor';
import { installAgentWebAttention } from './notifications';
import { bindModalKeyCapture } from './modal-keys';
import { bindWebDetailLines } from './detail-lines';
import { createWebOverlayAnchors } from './anchors';
import { bindAgentConsoleRoute, parseAgentConsoleRoute, AGENT_CONSOLE_WEB_ROUTES } from './routing';
import { Router, RouterModule } from '@tsdi/components/router';
import { createAgentConsoleImageViewer } from './image-viewer';
import { createAgentConsoleWebAttachmentIntake } from './attachments';
import { observeAgentWebTheme } from './theme-sync';
import { createAgentConsoleWebTranscriptWindow } from './transcript-window';
import { bindAgentWebSettingsSurface } from './settings-surface';
import type { AgentConsoleWebTranscriptWindow } from './transcript-window';

/**
 * Ask the gateway for a fresh one-time pairing link. The browser is already
 * paired, so `/pair` means "share with another device"; the terminal QR is
 * not used here (the links are shown in the console overlay).
 */
export async function requestWebPairing(
    baseUrl: string,
    token?: string,
    fetchImpl?: typeof fetch
): Promise<{ url?: string; urls?: string[]; code?: string; expiresAt?: number } | null> {
    const request = fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
    if (!request) {
        return null;
    }
    try {
        const response = await request(`${String(baseUrl || '').replace(/\/+$/, '')}/api/pair/create`, {
            method: 'POST',
            headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        if (!response.ok) {
            return null;
        }
        const payload = await response.json();
        const urls = Array.isArray(payload?.urls) ? payload.urls.map(String).filter(Boolean) : [];
        return urls.length ? { urls, code: payload.code, expiresAt: payload.expiresAt } : null;
    } catch {
        return null;
    }
}

export interface AgentWebConsoleOptions {
    /** Gateway base URL, e.g. http://localhost:3100 */
    baseUrl?: string;
    /** Optional gateway bearer token */
    token?: string;
    /** Host owns the URL; disable the console's own history binding. */
    bindRoute?: boolean;
    /** Initial session id */
    sessionId?: string;
    /** Dialog route id opened on mount (`?dialog=model`). */
    dialog?: string;
    /** Workspace label shown in the console */
    workspace?: string;
    /** Initial locale shared with the routed Web shell. */
    locale?: string;
    localeState?: { locale: string };
    /** DOM container to mount the console into */
    mount?: HTMLElement | null;
    /** Session state instance (defaults to a fresh one) */
    state?: AgentConsoleSessionState;
    /** Fetch implementation override (tests) */
    fetchImpl?: typeof fetch;
    /** Timeout for RPC requests in ms */
    timeoutMs?: number;
    /** Reconnect delay for the SSE event bridge after a dropped connection, in ms. Defaults to 3000. */
    reconnectDelayMs?: number;
    /** Register the mobile PWA service worker. Defaults to true. */
    pwa?: boolean;
    /** Service worker URL, relative to the hosting page by default. */
    serviceWorkerUrl?: string;
    /**
     * Pin transcript/display options for this mount (e.g. a gate that must see
     * every seeded row). The web host's fixed console defaults still win for
     * workspace/statusline; everything else is merged under them.
     */
    consoleOptions?: Partial<AgentConsoleOptions>;
}

export interface AgentWebConsoleServiceWorkerHost {
    serviceWorker?: {
        register(scriptURL: string, options?: { scope?: string }): Promise<any>;
    };
}

interface AgentWebConsoleGlobal {
    navigator?: AgentWebConsoleServiceWorkerHost;
    __TSDI_AGENT_WEB__?: Partial<AgentWebConsoleOptions>;
    TsdiAgentWeb?: {
        mountAgentWebConsole: typeof mountAgentWebConsole;
        runAgentWebConsole: typeof runAgentWebConsole;
        registerAgentWebConsolePwa: typeof registerAgentWebConsolePwa;
    };
}

export async function registerAgentWebConsolePwa(
    options: Pick<AgentWebConsoleOptions, 'pwa' | 'serviceWorkerUrl'> = {},
    host: AgentWebConsoleServiceWorkerHost = (globalThis as AgentWebConsoleGlobal).navigator ?? {}
): Promise<any | null> {
    if (options.pwa === false || !host.serviceWorker?.register) {
        return null;
    }
    return host.serviceWorker.register(options.serviceWorkerUrl || './sw.js', { scope: './' });
}

function readWindowConfig(): Partial<AgentWebConsoleOptions> {
    const g = globalThis as AgentWebConsoleGlobal;
    return g.__TSDI_AGENT_WEB__ ?? {};
}

export async function mountAgentWebConsole(
    input: AgentWebConsoleOptions = {}
): Promise<{ ctx: ApplicationContext; state: AgentConsoleSessionState; command: (value: string) => Promise<unknown>; dispose: () => Promise<void> }> {
    const config = { ...readWindowConfig(), ...input };
    const baseUrl = String(config.baseUrl || '').replace(/\/+$/, '');
    if (!baseUrl) {
        throw new Error('mountAgentWebConsole requires baseUrl (gateway address)');
    }
    const mount = config.mount
        ?? (typeof document !== 'undefined' ? document.getElementById('agent-console') : null);
    if (!mount) {
        throw new Error('mountAgentWebConsole requires a mount element (or #agent-console in the DOM)');
    }

    const doc = typeof document !== 'undefined' ? document : null;
    if (!doc) throw new Error('mountAgentWebConsole must run in a browser DOM environment');
    const colorPreference = doc.defaultView?.matchMedia?.('(prefers-color-scheme: light)');
    // Deep link: `/server/:projectId/session/:sessionId` wins over the legacy
    // `?session=` config when the host did not pin a session explicitly.
    const initialRoute = parseAgentConsoleRoute(doc.defaultView?.location?.pathname);
    // A deep link owns the session. The legacy header may have pre-selected a
    // session in `window.__TSDI_AGENT_WEB__`, so only fall back to config when
    // the path is not a session route.
    const initialSessionId = String(initialRoute?.sessionId || input.sessionId || config.sessionId || '');
    // Shared primitives (card/switch/search/empty/kbd/badge) ship a neutral
    // skin; install it once for the settings page and any other common widgets.
    installStyleSheet(doc, UI_STYLE_ID, UI_CSS);

    const rpc = new HttpAgentConsoleAppRpc({
        baseUrl,
        token: config.token,
        timeoutMs: config.timeoutMs,
        ...(config.fetchImpl ? { fetchImpl: config.fetchImpl } : {})
    });
    const consoleStores = createRpcConsoleStores(rpc);
    const resolveMessagesPanel = (): HTMLElement | null =>
        (mount.querySelector?.('.console-messages-panel') as HTMLElement | null) ?? null;
    let follower: DomTranscriptFollower | null = null;
    let transcriptWindow: AgentConsoleWebTranscriptWindow | null = null;
    const loadOlderTranscript = (): void =>
        (ctx.runners.getRef(AgentConsoleComponent)?.instance as any)?.onTerminalViewportTop?.();
    // Shift the mounted window first; only the oldest row asks the server.
    const requestOlderMessages = (): void =>
        transcriptWindow ? transcriptWindow.onReachTop() : loadOlderTranscript();
    const surfaceAccessor = {
        getLastRenderedLines: () => [] as string[],
        getLastRenderedText: () => '',
        getTerminalSize: () => ({ columns: measureDomConsoleColumns(resolveMessagesPanel() ?? mount), rows: 0 }),
        getTerminalViewportRows: () => 0,
        // The browser owns the scroll position; follow state comes from the DOM
        // scroll box so the shared transcript window expands while reading up.
        isViewportFollowing: () => transcriptWindow?.isFollowing() ?? true,
        notifyViewportPrepend: () => follower?.notifyPrepend(),
        // /activity and message navigation reveal by source message id in the
        // DOM; row math is a terminal-only concept.
        revealMessage: (messageId: string): boolean => {
            const panel = resolveMessagesPanel() ?? mount;
            const rows = panel?.querySelectorAll?.('[data-message-id]');
            if (!rows) {
                return false;
            }
            for (const row of Array.from(rows) as HTMLElement[]) {
                if (row.getAttribute('data-message-id') === messageId) {
                    row.scrollIntoView?.({ block: 'center' });
                    return true;
                }
            }
            return false;
        },
        subscribeToSurfaceResize: (listener: () => void): (() => void) =>
            subscribeConsoleSurfaceResize(doc, mount, resolveMessagesPanel, listener)
    };
    const ctx = await Application.run(AgentConsoleComponent, {
        deps: [AgentUiModule, HtmlTemplateModule, ComponentsModule, RouterModule.forRoot(AGENT_CONSOLE_WEB_ROUTES, doc.defaultView?.location?.pathname || '/')],
        providers: [
            { provide: DOCUMENT, useValue: doc },
            { provide: FileAdapter, useValue: createAgentWebRemoteFileAdapter(rpc) },
            { provide: AgentRuntime, useValue: new AgentConsoleRemoteRuntime() },
            { provide: AgentScheduler, useValue: new AgentConsoleRemoteScheduler(rpc) },
            { provide: COMMAND_EXECUTION_CONTROL, useValue: new InMemoryCommandExecutionControl() },
            { provide: ConsoleTerminalSurfaceAccessor, useValue: surfaceAccessor },
            { provide: AGENT_CONSOLE_APP_RPC, useValue: rpc },
            { provide: AGENT_CONSOLE_MARKDOWN_COMPONENT, useValue: AgentConsoleWebMarkdownComponent },
            { provide: AgentConsoleSettingsStore, useValue: createRpcConsoleSettingsStore(rpc) },
            { provide: AgentConsoleThemeStore, useValue: consoleStores.theme },
            { provide: AgentConsoleStatuslineStore, useValue: consoleStores.statusline },
            { provide: AgentConsoleTitleStore, useValue: consoleStores.title },
            { provide: AgentConsoleRawModeStore, useValue: consoleStores.rawMode },
            { provide: AgentConsoleKeymapStore, useValue: consoleStores.keymap },
            {
                provide: AgentConsoleSessionState,
                deps: [COMMAND_EXECUTION_CONTROL, TranslatorService],
                useFactory: (control: CommandExecutionControlPort, translator: TranslatorService) => {
                    const state = config.state ?? new AgentConsoleSessionState(control, translator);
                    state.localeState = config.localeState;
                    const locale = String(config.localeState?.locale || config.locale || '').trim();
                    if (locale && translator.availableLocales.includes(locale)) {
                        translator.setLocale(locale);
                        state.applyLocaleDefaults(locale);
                    }
                    return state;
                }
            },
            { provide: AGENT_IDE_BRIDGE, useValue: new VscodeIdeBridge(doc.defaultView ?? globalThis) },
            {
                provide: AGENT_OPTIONS,
                useValue: {
                    ...defaultAgentOptions,
                    // Per-mount model copy: profile/reasoning writes must not
                    // reach the shared default singleton.
                    model: { ...(defaultAgentOptions.model || {}) },
                    ui: {
                        ...defaultAgentOptions.ui,
                        title: 'TSDI Agent Web Console',
                        systemColorScheme: colorPreference?.matches ? 'light' : 'dark',
                        console: {
                            ...(defaultAgentOptions.ui?.console || {}),
                            ...(config.consoleOptions || {}),
                            workspace: config.workspace,
                            // `/settings` opens the routed settings page in the
                            // browser; the terminal keeps its composer dialog.
                            settingsSurface: config.consoleOptions?.settingsSurface ?? 'page',
                            // Match the terminal host's compact footer, while the
                            // web skin renders a compact composer meta strip.
                            workingPresentation: 'compact',
                            showMessageTimestamps: false
                        }
                    },
                    bootstrapTurn: initialSessionId ? { sessionId: initialSessionId } : undefined
                }
            }
        ]
    });

    const rootRef = ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent> | undefined;
    // Mirror the state the component actually bootstrapped (a second ctx lookup
    // can return another instance on `/settings`; unwrap its proxy to share one target).
    const componentState = (rootRef?.instance as any)?.state;
    const rawState = (config.state
        ?? (componentState ? unwrapReactive(componentState) : undefined)
        ?? ctx.get(AgentConsoleSessionState)) as AgentConsoleSessionState;
    // One effect for every host binding: a second lookup may not observe `state`.
    const effect = ctx.get(ReactiveEffect);
    // Mutate the app effect's proxy; raw writes bypass the set trap.
    const state = reactive(rawState, effect);
    transcriptWindow = createAgentConsoleWebTranscriptWindow({
        state,
        follower: () => follower,
        requestOlderMessages: loadOlderTranscript
    });
    // An externally supplied state bypasses constructor injection, so wire its
    // cross-platform control port from this host's injector explicitly.
    if (config.state) {
        state.setCommandExecutionControl(ctx.get(COMMAND_EXECUTION_CONTROL) as CommandExecutionControlPort);
    }
    state.setCommandOutputStore(new RpcCommandOutputStore(rpc, () => state.sessionId));

    // The terminal measures its viewport for detail/inspector rows; the browser
    // sizes the same window from the mount height instead of the 6-line default.
    const disposeDetailLines = bindWebDetailLines(doc.defaultView, state, config.consoleOptions?.messageDetailVisibleLines);

    state.configure({
        sessionId: initialSessionId || state.sessionId || 'console',
        workspace: config.workspace || state.workspace || ''
    });
    // Browser chrome: compact composer meta replaces the terminal statusline.
    state.webHost = true;
    state.pairAction = () => requestWebPairing(baseUrl, config.token, config.fetchImpl);
    state.downloadSessionExport = (result: { fileName: string; content: string; contentType?: string }) => downloadAgentWebFile(result.fileName, result.content, result.contentType);
    bindAgentWebWorktree(state, rpc);
    // Hidden-page attention notifications (approvals/questions/turn end).
    const disposeAttention = installAgentWebAttention({
        document: doc,
        state,
        effect
    });
    // Browsers have a pointer: reveal each tab's close affordance on hover.
    state.tabCloseOnHover = true;

    const bridge = new AgentConsoleRemoteEventBridge(state, {
        baseUrl,
        token: config.token,
        rpc,
        ...(config.fetchImpl ? { fetchImpl: config.fetchImpl } : {}),
        reconnectDelayMs: config.reconnectDelayMs ?? 3000,
        onReconnected: () => state.onSessionReconnected?.()
    });

    const root = rootRef?.hostView?.rootNodes?.[0] as unknown as HTMLElement | undefined;
    // Each tab is a URL route (`/server/:projectId/session/:sessionId`), so
    // refresh/share/back-forward restore the same session.
    const disposeRoute = config.bindRoute === false ? () => undefined : bindAgentConsoleRoute({
        view: doc.defaultView,
        state,
        effect,
        router: ctx.get(Router),
        fallbackProjectId: initialRoute?.projectId,
        openSession: sessionId => (rootRef?.instance as unknown as { openSession?: (id: string, options?: { background?: boolean }) => void } | undefined)?.openSession?.(sessionId, { background: true })
    });
    // `/settings` opens the standalone routed page; the surface observes the
    // shared `settingsPageOpen` state and lazily mounts into the route's own
    // host when present. Session-route commands mount into the shell body as
    // an independent page (keeping the session DOM, draft and URL alive), and
    // fall back to the themed console root only when no shell exists.
    const settingsSurface = bindAgentWebSettingsSurface({
        document: doc,
        state: rawState,
        observe: state,
        mount: () => (
            (doc.querySelector?.('[data-agent-web-settings-host]') as HTMLElement | null)
            ?? (doc.querySelector?.('.agent-web-shell-body') as HTMLElement | null)
            ?? root
        ),
        effect
    });
    if (root) {
        // Mount = replace: a prior mount (or pre-existing page content) must not
        // linger as ghost DOM under the next console, or DOM metrics/bindings
        // sample a stale panel that never settles. (P285 regressions: mobile,
        // cjk, disconnect all re-mounted into the same #agent-console container.)
        mount.replaceChildren(root);
    } else {
        mount.textContent = 'Console component did not render.';
    }

    // Image attachments: the shared transcript only emits `<img>` markup; the
    // browser host owns the full-size viewer. The terminal never sets the hook.
    const imageViewer = root
        ? createAgentConsoleImageViewer({
            document: doc,
            // Anchor on the mount (outside the component root), like the
            // transcript indicator: root bindings can replace their children.
            container: mount,
            label: () => state.translator?.translate('agent.message.closeImage') || 'Close image'
        })
        : null;
    if (imageViewer) {
        state.openImageAction = (image: AgentConsoleMessageImage) => imageViewer.open(image);
    }

    // Drag/drop and clipboard files become pending attachments in the browser.
    // Reading happens locally (data URL), so no gateway upload is involved and
    // the turn payload matches the terminal `/attach` parts exactly.
    const attachmentIntake = createAgentConsoleWebAttachmentIntake({
        document: doc,
        mount,
        state,
        notify: message => (rootRef?.instance as unknown as { notify?: (value: string) => void } | undefined)?.notify?.(message)
    });
    state.attachAction = () => attachmentIntake.pick();

    // The SSE subscription stays open for the life of the console; awaiting it
    // would block mount forever and skip the adapter setup below.
    // The welcome brand block belongs to the transcript start in the TUI;
    // hide it once real rows exist so it does not pin a blank band above the
    // scrolling conversation in the browser.
    // Selection copy feeds the same toast queue the console component paints,
    // so the browser and terminal share one transient-feedback surface.
    const toastService = ctx.get(ToastService);

    const disposeContextMenu = bindContextMenuCopy({
        document: doc,
        mount,
        toast: toastService,
        isZh: () => String(rawState.translator?.currentLocale || '').toLowerCase().startsWith('zh')
    });

    const transcriptPanel = resolveMessagesPanel();
    const selectionKeeper = transcriptPanel
        ? keepTranscriptSelection(transcriptPanel, doc)
        : { dispose: () => undefined };
    let brandObserver: MutationObserver | null = null;
    const syncBrandVisibility = (): void => {
        const hasMessages = !!transcriptPanel?.querySelector('.message-row');
        (root as HTMLElement | undefined)?.classList?.toggle('has-transcript', hasMessages);
    };
    const MutationObserverCtor = (doc.defaultView as (Window & typeof globalThis) | null | undefined)?.MutationObserver;
    if (transcriptPanel && MutationObserverCtor) {
        brandObserver = new MutationObserverCtor(() => syncBrandVisibility());
        brandObserver.observe(transcriptPanel, { childList: true, subtree: true });
    }
    syncBrandVisibility();

    const disposeTheme = observeAgentWebTheme(doc, root, colorPreference, state,
        () => rootRef?.instance?.themePreference);

    let disposed = false;
    // `subscribe` resolves only when the long-lived SSE stream ends, so it is
    // started here and torn down through `bridge.dispose()` in the returned
    // disposer below; awaiting its cleanup callback would never run.
    void bridge.subscribe(state.sessionId).catch(() => undefined);
    void registerAgentWebConsolePwa(config).catch(() => null);

    // Platform adaptation: the base-layer DomTranscriptFollower (backed by the
    // shared ScrollBox) owns viewport history scrolling, sticky-follow, and the
    // "N new messages / jump to bottom" indicator. Business state is never mutated.
    const { indicator, anchors: overlayAnchors } = createWebOverlayAnchors(doc, mount, root);

    let followerElement: HTMLElement | null = null;
    const resolveFollower = (): DomTranscriptFollower | null => {
        const element = (root?.querySelector?.('.console-messages-panel') as HTMLElement | null) ?? null;
        if (!element) {
            return null;
        }
        if (element !== followerElement) {
            follower?.detach();
            followerElement = element;
            const translate = (key: string, fallback: string, params?: any): string => {
                try {
                    return state.translator?.translate(key, params) || fallback;
                } catch {
                    return fallback;
                }
            };
            const stripArrow = (value: string): string => value.replace(/^↓\s*/, '');
            follower = new DomTranscriptFollower(element, indicator, {
                labels: {
                    newMessages: stripArrow(translate('agent.message.newBelow', '{count} new', { count: '{count}' })),
                    jumpToBottom: stripArrow(translate('agent.message.jumpToBottom', 'Jump to bottom'))
                },
                onReachTop: requestOlderMessages,
                onReachBottom: () => transcriptWindow.onReachBottom(),
                // Mirror the DOM scroll position into the shared follow state:
                // without it the transcript stays tail-windowed while the reader
                // scrolls up, so older messages are never mounted. Leaving follow
                // mounts the larger window above the reading row, so anchor that
                // row before the activation render.
                onScrollStateChange: () => {
                    if (!(follower?.following ?? true) && isVirtualTranscriptEligible(state)) {
                        follower?.anchorReadingPosition();
                    }
                    state.syncTranscriptFollowing();
                }
            });
            follower.attach();
        }
        return follower;
    };
    const onWheel = (event: WheelEvent): void => routeAgentConsoleWheel(event, {
        getState: () => state,
        resolveFollower,
        requestOlderMessages
    });
    const onIndicatorClick = (): void => {
        // "Jump to bottom" means the newest message, not the window's DOM edge.
        transcriptWindow.resumeLatest();
    };
    const onComposerControlClick = createComposerControlFocusHandler(doc, root);
    const onKeyDown = (event: KeyboardEvent): void => routeAgentConsoleHistoryKey(event, {
        getState: () => state,
        resolveFollower,
        requestOlderMessages
    });
    mount.addEventListener('wheel', onWheel, { passive: false });
    mount.addEventListener('keydown', onKeyDown);
    mount.addEventListener('click', onComposerControlClick);
    indicator.addEventListener('click', onIndicatorClick);
    // Observe content growth from the initial render, not only after the first wheel.
    resolveFollower();

    focusWebConsoleComposer(doc, root);

    // ⌘K / Ctrl+K is the browser's search convention: open the searchable
    // session picker instead of inventing a browser-only palette.
    const onSearchShortcut = (event: KeyboardEvent): void => {
        if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && String(event.key || '').toLowerCase() === 'k') {
            event.preventDefault();
            const instance = rootRef?.instance as unknown as { handleCommand?: (value: string) => Promise<boolean> } | undefined;
            void instance?.handleCommand?.('/sessions');
        }
    };
    doc.addEventListener('keydown', onSearchShortcut);

    const disposeModalKeys = bindModalKeyCapture(doc.defaultView, state);

    // Deep link: `?dialog=model` opens the same dialog as `/dialog model`.
    if (config.dialog) {
        const instance = rootRef?.instance as unknown as {
            handleCommand?: (command: string) => Promise<boolean>;
        } | undefined;
        openAgentConsoleDialogDeepLink({
            dialog: config.dialog,
            translator: state.translator,
            handleCommand: command => instance?.handleCommand?.(command) ?? Promise.resolve(false),
            notify: message => toastService.show(message, { durationMs: 4000 })
        });
    }

    return {
        ctx,
        state,
        command: (value: string) => {
            const instance = rootRef?.instance as unknown as { handleCommand?: (input: string) => Promise<unknown> } | undefined;
            return instance?.handleCommand?.(value) ?? Promise.resolve(false);
        },
        dispose: async () => {
            if (disposed) {
                return;
            }
            disposed = true;
            mount.removeEventListener('wheel', onWheel);
            mount.removeEventListener('keydown', onKeyDown);
            mount.removeEventListener('click', onComposerControlClick);
            disposeContextMenu();
            disposeAttention();
            disposeDetailLines();
            disposeRoute();
            doc.removeEventListener('keydown', onSearchShortcut);
            disposeModalKeys();
            indicator.removeEventListener('click', onIndicatorClick);
            overlayAnchors.dispose();
            selectionKeeper.dispose();
            toastService.clear();
            attachmentIntake.dispose();
            imageViewer?.dispose();
            state.openImageAction = undefined;
            state.attachAction = undefined;
            follower?.detach();
            indicator.remove();
            await settingsSurface.dispose();
            brandObserver?.disconnect();
            disposeTheme();
            bridge.dispose();
            await ctx.close();
        }
    };
}

export async function runAgentWebConsole(options: AgentWebConsoleOptions = {}): Promise<void> {
    await mountAgentWebConsole(options);
}

if (typeof globalThis !== 'undefined') {
    (globalThis as AgentWebConsoleGlobal).TsdiAgentWeb = {
        mountAgentWebConsole,
        runAgentWebConsole,
        registerAgentWebConsolePwa
    };
}
