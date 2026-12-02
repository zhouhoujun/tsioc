import { Inject, Injectable } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { AGENT_WEB_CONFIG, AgentWebConfig } from './web-config';
import { AgentWebSessionCatalogService } from './session-catalog';

export interface AgentWebConsoleMountOptions {
    sessionId?: string;
    settings?: boolean;
}

interface MountedConsole {
    state: {
        sessionId?: string;
        sessions?: Array<{ id?: string; projectId?: string; projectKey?: string }>;
        sessionTabsAction?: {
            select?(id: string): void;
            create?(): void;
            close?(id: string): void;
        };
        settingsPageOpenAction?: () => void | Promise<boolean>;
        settingsPageOpen?: boolean;
        settingsPageMountAction?: () => void | Promise<void>;
        settingsCenterRows?: unknown[];
    };
    dispose(): Promise<void>;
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
    private mounted: MountedConsole | null = null;
    private tabsWrapped = false;

    constructor(
        @Inject(AGENT_WEB_CONFIG) private readonly config: AgentWebConfig,
        private readonly catalog: AgentWebSessionCatalogService,
        private readonly router: Router
    ) { }

    async mount(container: HTMLElement, options: AgentWebConsoleMountOptions = {}): Promise<MountedConsole> {
        if (!this.mounted) {
            const { mountAgentWebConsole } = await import('./web-console');
            this.mounted = await mountAgentWebConsole({
                baseUrl: this.config.baseUrl,
                token: this.config.token,
                workspace: this.config.workspace,
                sessionId: options.sessionId || this.config.sessionId,
                mount: container,
                pwa: false,
                bindRoute: false,
                openTeams: () => { void this.router.navigateByUrl('/teams'); },
                openSettings: () => { void this.router.navigateByUrl('/settings'); }
            }) as unknown as MountedConsole;
        }
        this.bindTabs();
        if (options.settings) {
            // Let the freshly mounted console finish its bootstrap RPC before
            // opening settings; early opens can build an empty settings schema.
            await new Promise<void>(resolve => setTimeout(resolve, 50));
            const state = this.mounted.state;
            if (state.settingsPageOpenAction) {
                await state.settingsPageOpenAction();
            } else {
                state.settingsPageOpen = true;
                await state.settingsPageMountAction?.();
            }
            // A deep link can open settings before the schema rows are built;
            // rebuild once the console bootstrap settles.
            for (let index = 0; index < 8; index += 1) {
                await Promise.resolve();
                if (state.settingsCenterRows?.length) {
                    break;
                }
                if (index === 7) {
                    await state.settingsPageOpenAction?.();
                }
            }
            if (!state.settingsCenterRows?.length) {
                await new Promise<void>(resolve => setTimeout(resolve, 200));
                await state.settingsPageOpenAction?.();
            }
            if (this.router.url !== '/settings') {
                await this.router.navigateByUrl('/settings', { replaceUrl: true });
            }
        }
        return this.mounted;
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

    protected syncRoute(): void {
        const state = this.mounted?.state;
        const sessionId = String(state?.sessionId || '');
        if (!state || !sessionId) {
            return;
        }
        const session = (state.sessions || []).find(item => String(item?.id || '') === sessionId);
        const projectId = String(session?.projectId || session?.projectKey || this.config.workspace || 'workspace');
        const path = this.catalog.route(projectId, sessionId);
        if (path !== this.router.url) {
            void this.router.navigateByUrl(path);
        }
    }

    get currentSessionId(): string {
        return String(this.mounted?.state.sessionId || '');
    }

    openSession(sessionId: string): void {
        this.mounted?.state.sessionTabsAction?.select?.(sessionId);
    }

    async dispose(): Promise<void> {
        const mounted = this.mounted;
        this.mounted = null;
        this.tabsWrapped = false;
        await mounted?.dispose();
    }
}
