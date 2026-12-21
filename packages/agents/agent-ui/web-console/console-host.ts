import { Inject, Injectable } from '@tsdi/ioc';
import { ReactiveEffect } from '@tsdi/components';
import { Router } from '@tsdi/components/router';
import { AGENT_WEB_CONFIG, AgentWebConfig } from './web-config';
import { AgentWebSessionCatalogService } from './session-catalog';
import { parseAgentConsoleRoute } from './routing';
import { resolveAgentWebSessionProjectId } from './session-project';

export interface AgentWebConsoleMountOptions {
    sessionId?: string;
    /** Workspace of the session being opened; overrides the launch workspace. */
    workspace?: string;
    settings?: boolean;
}

interface MountedConsole {
    state: {
        sessionId?: string;
        workspace?: string;
        sidebarOpen?: boolean;
        sessions?: Array<{ id?: string; projectId?: string; projectKey?: string; workspace?: string }>;
        sessionTabsAction?: {
            select?(id: string): void;
            create?(): void;
            close?(id: string): void;
        };
        settingsPageOpen?: boolean;
        settingsPageCloseAction?: () => void | Promise<void>;
        settingsPageSectionAction?: (id: string) => void | Promise<void>;
        revealMessageAction?: (messageId: string) => boolean;
        navigateUserMessageAction?: (direction: -1 | 1) => void;
    };
    dispose(): Promise<void>;
    command?(value: string): Promise<unknown>;
}

/**
 * Shared console host.
 *
 * Route pages own only their container; the full agent console is mounted here
 * (lazily imported) so Home never loads the console graph and repeated route
 * activations do not create a second console instance.
 */
@Injectable()
export class AgentWebConsoleHostService {
    /** Workspace drawer visibility for the routed session page. */
    filesOpen = false;
    /** Mounted once opened so close/reopen preserves the drawer's UI state. */
    workspaceFilesMounted = false;
    /** Read-only review workspace visibility for the routed session page. */
    reviewOpen = false;
    /** Integrated terminal visibility for the routed session page. */
    terminalOpen = false;
    /** Context usage workbench visibility for the routed session page. */
    contextOpen = false;
    /** File requested by the palette; consumed by the drawer on mount. */
    pendingFile = '';
    pendingFileLine = 0;
    /** Live drawer hook so a second palette pick re-targets an open drawer. */
    fileOpenHandler?: (path: string, line?: number) => void;
    private mounted: MountedConsole | null = null;
    private mountedContainer: HTMLElement | null = null;
    private tabsWrapped = false;
    private disposeSessionWatch?: () => void;
    /** Serializes console creation/disposal so a stale in-flight mount cannot outlive its page. */
    private mountQueue: Promise<unknown> = Promise.resolve();
    private stateListeners = new Set<(state: MountedConsole['state'] | undefined) => void>();
    private reviewListeners = new Set<(open: boolean) => void>();
    private workspaceListeners = new Set<(workspace: string, sessionId: string) => void>();

    /** Current mounted console state (reactive proxy), for shell chrome projections. */
    get state(): MountedConsole['state'] | undefined {
        return this.mounted?.state;
    }

    /** Event-driven state availability (mount/dispose), never polled. */
    subscribeState(listener: (state: MountedConsole['state'] | undefined) => void): () => void {
        this.stateListeners.add(listener);
        listener(this.state);
        return () => { this.stateListeners.delete(listener); };
    }

    protected publishState(): void {
        const state = this.state;
        for (const listener of this.stateListeners) {
            listener(state);
        }
    }

    /** Event-driven active workspace changes (`/cd`, worktree switches), never polled. */
    subscribeWorkspace(listener: (workspace: string, sessionId: string) => void): () => void {
        this.workspaceListeners.add(listener);
        listener(String(this.mounted?.state?.workspace || ''), String(this.mounted?.state?.sessionId || ''));
        return () => { this.workspaceListeners.delete(listener); };
    }

    protected publishWorkspace(): void {
        const state = this.mounted?.state;
        const workspace = String(state?.workspace || '');
        const sessionId = String(state?.sessionId || '');
        for (const listener of this.workspaceListeners) {
            listener(workspace, sessionId);
        }
    }

    constructor(
        @Inject(AGENT_WEB_CONFIG) private readonly config: AgentWebConfig,
        private readonly catalog: AgentWebSessionCatalogService,
        private readonly router: Router
    ) { }

    async mount(container: HTMLElement, options: AgentWebConsoleMountOptions = {}): Promise<MountedConsole> {
        const mounted = await this.enqueue(() => this.acquireMounted(container, options));
        if (options.settings) {
            // Dispatch the existing `/settings` command on the mounted console:
            // it builds the settings rows in shared state and flips
            // `settingsPageOpen`, which the console's reactive surface consumes.
            // A bare boolean write would open an empty popup.
            const current = this.mounted ?? mounted;
            if (current.command) {
                await current.command('/settings');
            } else {
                const hostState = this.state;
                if (hostState) {
                    hostState.settingsPageOpen = true;
                }
            }
            if (this.router.url !== '/settings') {
                await this.router.navigateByUrl('/settings', { replaceUrl: true });
            }
            this.wrapSettingsClose();
        }
        return mounted;
    }

    /**
     * The `/settings` route owns the page; closing it (X/Esc) must also leave
     * the route, otherwise the URL keeps claiming settings while the session
     * console is on screen (and a reload would reopen the page).
     */
    private wrapSettingsClose(): void {
        const state = this.state;
        const close = state?.settingsPageCloseAction;
        if (typeof close !== 'function') {
            return;
        }
        state!.settingsPageCloseAction = async () => {
            await close();
            await this.leaveSettingsRoute();
        };
    }

    private async leaveSettingsRoute(): Promise<void> {
        if (!String(this.router.url || '').startsWith('/settings')) {
            return;
        }
        const state = this.state;
        const sessionId = String(state?.sessionId || '');
        if (sessionId) {
            const session = (state?.sessions || []).find(item => String(item?.id || '') === sessionId);
            const projectId = session
                ? resolveAgentWebSessionProjectId(session, this.config.workspace || 'workspace')
                : String(this.config.workspace || 'workspace');
            await this.router.navigateByUrl(this.catalog.route(projectId, sessionId), { replaceUrl: true });
            return;
        }
        await this.router.navigateByUrl('/home', { replaceUrl: true });
    }

    private enqueue<T>(task: () => Promise<T>): Promise<T> {
        const result = this.mountQueue.then(task, task);
        this.mountQueue = result.then(() => undefined, () => undefined);
        return result;
    }

    private async acquireMounted(container: HTMLElement, options: AgentWebConsoleMountOptions): Promise<MountedConsole> {
        if (this.mounted) {
            if (this.mountedContainer === container) {
                return this.mounted;
            }
            await this.disposeMounted();
        }
        const { mountAgentWebConsole } = await import('./web-console');
        const mounted = await mountAgentWebConsole({
            baseUrl: this.config.baseUrl,
            token: this.config.token,
            workspace: String(options.workspace || '').trim() || this.config.workspace,
            sessionId: options.sessionId || this.config.sessionId,
            mount: container,
            pwa: false,
            bindRoute: false,
            locale: this.config.locale,
            localeState: this.config.localeState
        }) as unknown as MountedConsole;
        this.mounted = mounted;
        this.mountedContainer = container;
        if (mounted.state) {
            (mounted.state as any).openContextWorkbenchAction = () => this.showContextWorkbench();
        }
        this.publishState();
        this.bindTabs();
        this.bindSessionRouteWatch();
        return mounted;
    }

    /**
     * Mirror any session switch into the shell URL.
     *
     * Tab actions are wrapped below, but `/sessions`, `/resume` and other
     * commands call `openSession` directly: without watching `state.sessionId`
     * the transcript switched while the address bar and breadcrumb stayed on
     * the previous session (a refresh would reopen the wrong one).
     */
    protected bindSessionRouteWatch(): void {
        const effect = (this.mounted as { ctx?: { get?<T>(type: any): T } } | null)?.ctx?.get?.<ReactiveEffect>(ReactiveEffect);
        if (!effect || this.disposeSessionWatch) {
            return;
        }
        // The first run only records the current session: it must not navigate.
        // The settings page also mounts a console (which creates/loads a
        // session) and navigating there would throw the user off `/settings`.
        let lastSessionId = String(this.mounted?.state?.sessionId || '');
        let lastWorkspace = String(this.mounted?.state?.workspace || '');
        const scope = effect.createScope();
        scope.run(() => effect.run(() => {
            const sessionId = String(this.mounted?.state?.sessionId || '');
            const workspace = String(this.mounted?.state?.workspace || '');
            if (!sessionId) {
                return;
            }
            if (sessionId !== lastSessionId) {
                lastSessionId = sessionId;
                lastWorkspace = workspace;
                this.publishWorkspace();
                this.syncRoute();
                return;
            }
            if (workspace && workspace !== lastWorkspace) {
                lastWorkspace = workspace;
                this.applySessionWorkspaceEntry(sessionId, workspace);
                this.publishWorkspace();
                this.syncRoute(workspace);
            }
        }));
        this.disposeSessionWatch = () => scope.dispose();
    }

    /** Mirror console tab changes into the shell URL (inner binding is off). */
    protected bindTabs(): void {
        const mounted = this.mounted;
        const tabs = mounted?.state.sessionTabsAction;
        if (!mounted || !tabs || this.tabsWrapped) {
            return;
        }
        this.tabsWrapped = true;
        for (const key of ['select', 'create', 'close'] as const) {
            const original = tabs[key];
            if (typeof original !== 'function') {
                continue;
            }
            (tabs as any)[key] = (...args: any[]) => {
                const result = (original as Function).apply(tabs, args);
                Promise.resolve(result).then(() => this.syncRoute()).catch(() => undefined);
                return result;
            };
        }
    }

    /** Update the current session's workspace identity before the catalog refresh lands. */
    protected applySessionWorkspaceEntry(sessionId: string, workspace: string): void {
        const state = this.mounted?.state;
        if (!state || !Array.isArray(state.sessions)) {
            return;
        }
        let changed = false;
        const sessions = state.sessions.map(session => {
            if (String(session?.id || '') !== sessionId) {
                return session;
            }
            if (String(session?.workspace || '') === workspace) {
                return session;
            }
            changed = true;
            const projectKey = String(session?.projectKey || '').trim();
            const nextKey = projectKey.startsWith('workspace:') || (!projectKey && !session.projectId)
                ? `workspace:${workspace}`
                : projectKey;
            return { ...session, workspace, projectKey: nextKey };
        });
        if (changed) {
            state.sessions = sessions;
        }
    }

    protected syncRoute(workspaceOverride?: string): void {
        // Session changes only own the URL while a session page is shown; home,
        // settings and other pages navigate themselves.
        if (!String(this.router.url || '').includes('/session/')) {
            return;
        }
        const state = this.mounted?.state;
        const sessionId = String(state?.sessionId || '');
        if (!state || !sessionId) {
            return;
        }
        const session = (state.sessions || []).find(item => String(item?.id || '') === sessionId);
        // A freshly forked/side session is not in `state.sessions` until the
        // next refresh; keep the project segment already in the URL instead of
        // falling back to a literal `workspace` route.
        const routedProjectId = parseAgentConsoleRoute(String(this.router.url || '').split(/[?#]/)[0])?.projectId;
        const fallbackProjectId = String(workspaceOverride ? `workspace:${workspaceOverride}` : routedProjectId || this.config.workspace || 'workspace');
        const projectId = session
            ? resolveAgentWebSessionProjectId(session, fallbackProjectId)
            : fallbackProjectId;
        const path = this.catalog.route(projectId, sessionId);
        if (path !== this.router.url || workspaceOverride) {
            void this.router.navigateByUrl(path, workspaceOverride ? { replaceUrl: true } : undefined);
        }
    }

    get currentSessionId(): string {
        return String(this.mounted?.state.sessionId || '');
    }

    get hasConsole(): boolean {
        return !!this.mounted;
    }

    /** Event-driven review visibility; never polled. */
    subscribeReview(listener: (open: boolean) => void): () => void {
        this.reviewListeners.add(listener);
        listener(this.reviewOpen);
        return () => { this.reviewListeners.delete(listener); };
    }

    protected publishReview(): void {
        for (const listener of this.reviewListeners) {
            listener(this.reviewOpen);
        }
    }

    /** Open the Web review workspace for a `/review …` command. */
    async openReview(command = '/review diff'): Promise<void> {
        await this.command(command);
        const state: any = this.state;
        await state?.loadReviewLineComments?.();
        state?.closeTextOverlay?.();
        if (state) {
            state.sidebarOpen = false;
            state.reviewOpen = true;
            state.reviewFullscreen = false;
        }
        this.filesOpen = false;
        this.terminalOpen = false;
        this.contextOpen = false;
        this.reviewOpen = true;
        this.publishReview();
    }

    closeReview(): void {
        const state: any = this.state;
        state?.closeTextOverlay?.();
        if (state) {
            state.reviewOpen = false;
            state.reviewFullscreen = false;
        }
        this.reviewOpen = false;
        this.publishReview();
    }

    /** Open the integrated terminal workbench view. */
    showTerminalWorkbench(): void {
        if (this.state?.sidebarOpen) this.state.sidebarOpen = false;
        if (this.reviewOpen) this.closeReview();
        this.filesOpen = false;
        this.contextOpen = false;
        this.terminalOpen = true;
        this.publishReview();
    }

    closeTerminal(): void {
        this.terminalOpen = false;
        this.publishReview();
    }

    closeWorkspaceFiles(): void {
        this.filesOpen = false;
        this.publishReview();
    }

    /** Run a console command from shell chrome (review, diff, share, …). */
    async command(value: string): Promise<unknown> {
        if (!this.mounted?.command) {
            return false;
        }
        return this.mounted.command(value);
    }

    toggleWorkspaceFiles(): void {
        if (this.state?.sidebarOpen) {
            this.state.sidebarOpen = false;
            this.filesOpen = true;
            this.workspaceFilesMounted = true;
            this.contextOpen = false;
            this.terminalOpen = false;
            if (this.reviewOpen) this.closeReview();
            this.publishReview();
            return;
        }
        if (this.reviewOpen) this.closeReview();
        this.filesOpen = !this.filesOpen;
        if (this.filesOpen) {
            this.workspaceFilesMounted = true;
            this.contextOpen = false;
            this.terminalOpen = false;
        }
        this.publishReview();
    }

    /** Open the workspace files workbench without toggling an already-open view. */
    showWorkspaceFiles(): void {
        if (this.state?.sidebarOpen) this.state.sidebarOpen = false;
        if (this.reviewOpen) this.closeReview();
        this.filesOpen = true;
        this.workspaceFilesMounted = true;
        this.contextOpen = false;
        this.terminalOpen = false;
        this.publishReview();
    }

    /** Open the Context workbench view (prompt budget, growth and breakdown). */
    showContextWorkbench(): void {
        if (this.state?.sidebarOpen) this.state.sidebarOpen = false;
        if (this.reviewOpen) this.closeReview();
        this.filesOpen = false;
        this.terminalOpen = false;
        this.contextOpen = true;
        this.publishReview();
    }

    closeContext(): void {
        this.contextOpen = false;
        this.publishReview();
    }

    toggleContext(): void {
        if (this.contextOpen) {
            this.closeContext();
        } else {
            this.showContextWorkbench();
        }
    }

    /** Open a workspace file in the drawer, reusing it when already visible. */
    openWorkspaceFile(path: string, line = 0): void {
        if (this.state) this.state.sidebarOpen = false;
        if (this.reviewOpen) this.closeReview();
        const targetLine = Number(line) || 0;
        this.filesOpen = true;
        this.workspaceFilesMounted = true;
        this.contextOpen = false;
        this.terminalOpen = false;
        this.publishReview();
        if (this.fileOpenHandler) {
            this.pendingFile = '';
            this.pendingFileLine = 0;
            this.fileOpenHandler(path, targetLine);
            return;
        }
        this.pendingFile = path;
        this.pendingFileLine = targetLine;
    }

    openSession(sessionId: string): void {
        this.mounted?.state.sessionTabsAction?.select?.(sessionId);
    }

    /** Dispose the mounted console after any in-flight mount has settled. */
    async dispose(container?: HTMLElement): Promise<void> {
        await this.enqueue(() => {
            // A route's late `onDestroy` must not tear down the console a newer
            // page mounted into a different container during navigation.
            if (container && this.mountedContainer !== container) {
                return Promise.resolve();
            }
            return this.disposeMounted();
        });
    }

    private async disposeMounted(): Promise<void> {
        const mounted = this.mounted;
        this.mounted = null;
        this.mountedContainer = null;
        this.tabsWrapped = false;
        this.disposeSessionWatch?.();
        this.disposeSessionWatch = undefined;
        this.publishState();
        await mounted?.dispose();
    }
}
