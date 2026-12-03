import { Component, OnDestroy, OnInit } from '@tsdi/components';
import { Inject, Module } from '@tsdi/ioc';
import { Router, RouterModule, RouterOutlet } from '@tsdi/components/router';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../web-console/web-config';
import { AgentWebSessionCatalogService } from '../web-console/session-catalog';
import { AgentWebTeamsService } from '../web-console/teams-data';
import { AgentWebConsoleHostService } from '../web-console/console-host';
import { parseAgentConsoleRoute } from '../web-console/routing';
import { AGENT_WEB_ROUTES } from './routes';
import { createAgentWebTranslator, resolveAgentWebLocale, type AgentWebTranslator } from './web-i18n';

interface WebBreadcrumb {
    label: string;
    url: string;
    translationKey?: string;
}

interface WebShellTab {
    id: string;
    title: string;
    projectId: string;
    active: boolean;
}

function projectLabel(projectId: string): string {
    const value = String(projectId || '').replace(/^workspace:/, '').replace(/[\\/]+$/, '');
    const parts = value.split(/[\\/]+/).filter(Boolean);
    return parts[parts.length - 1] || value || 'Workspace';
}

/** Browser shell: routed page plus Home/back/breadcrumb chrome. */
@Component({
    selector: 'agent-web-shell',
    imports: [RouterOutlet],
    template: `
    <div class="agent-web-shell">
        <header class="agent-web-topbar" [attr.aria-label]="webText('home')">
            <button type="button" class="agent-web-app-button" [attr.aria-label]="webText('home')" [attr.title]="webText('home')" @click="goHome">
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                    <path d="M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>
                </svg>
            </button>
            <button type="button" class="agent-web-search-button" [attr.aria-label]="webText('searchSessions')" [attr.title]="webText('searchSessions') + ' (Ctrl+K)'" @click="searchSessions">
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                    <circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" stroke-width="1.3"/>
                    <path d="m10.2 10.2 3 3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
                </svg>
            </button>
            <nav class="agent-web-shell-tabs" aria-label="Sessions">
                <button type="button" class="agent-web-shell-tab" v-for="tab in sessionTabs" trackBy="id"
                    [class]="tab.active ? 'is-active' : ''" @click="openTab(tab)">
                    <span class="agent-web-shell-tab-title">{{tab.title}}</span>
                    <span class="agent-web-shell-tab-close" role="button" [attr.aria-label]="webText('closeTab')"
                        @click="closeTab(tab.id, $event)">✕</span>
                </button>
                <button type="button" class="agent-web-shell-tab-new" [attr.aria-label]="webText('newSession')" [attr.title]="webText('newSession')"
                    @click="createTab">+</button>
            </nav>
        </header>
        <nav class="agent-web-breadcrumb" aria-label="Breadcrumb" v-if="trail.length">
            <span class="agent-web-breadcrumb-item" v-for="(crumb, index) in trail" trackBy="url">
                <span class="agent-web-breadcrumb-sep" v-if="index > 0" aria-hidden="true">/</span>
                <button type="button" class="agent-web-breadcrumb-link" @click="open(crumb.url)">{{crumb.translationKey ? webText(crumb.translationKey) : crumb.label}}</button>
            </span>
        </nav>
        <div class="agent-web-shell-body"><router-outlet></router-outlet></div>
    </div>
    `
})
export class AgentWebShellComponent implements OnInit, OnDestroy {
    private subscription?: { unsubscribe(): void };
    private firstSync = true;
    private internalDepth = 0;
    private refreshingTabs = false;
    private readonly titles = new Map<string, string>();
    sessionTabs: WebShellTab[] = [];
    trail: WebBreadcrumb[] = [];
    readonly webTranslator: AgentWebTranslator;

    constructor(
        readonly router: Router,
        private catalog: AgentWebSessionCatalogService,
        @Inject(AGENT_WEB_CONFIG) private config: AgentWebConfig
    ) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
    }

    /* The constructor is declared above so the template can use one shared
       translator instance for shell chrome and all routed page defaults. */

    webText(key: string): string {
        return this.webTranslator.text(key);
    }
    private readonly popHandler = (): void => {
        if (this.internalDepth > 0) {
            this.internalDepth -= 1;
        }
        void this.router.navigateByUrl(location.pathname || '/');
    };
    private readonly focusHandler = (): void => { void this.refreshTabs(); };
    private readonly visibilityHandler = (): void => {
        if (document.visibilityState === 'visible') {
            void this.refreshTabs();
        }
    };
    private readonly keydownHandler = (event: KeyboardEvent): void => {
        if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') {
            return;
        }
        const target = event.target as HTMLElement | null;
        if (target?.isContentEditable || /^(input|textarea|select)$/i.test(target?.tagName || '')) {
            return;
        }
        event.preventDefault();
        this.searchSessions();
    };

    async onInit(): Promise<void> {
        this.subscription = this.router.events.subscribe(event => {
            if (event?.type !== 'NavigationEnd') {
                return;
            }
            this.syncChrome();
            void this.refreshTabs();
            const url = this.router.url;
            if (url !== location.pathname) {
                if (this.firstSync) {
                    history.replaceState(null, '', url);
                } else {
                    history.pushState(null, '', url);
                    this.internalDepth += 1;
                }
            }
            this.firstSync = false;
        });
        window.addEventListener('popstate', this.popHandler);
        window.addEventListener('focus', this.focusHandler);
        document.addEventListener('visibilitychange', this.visibilityHandler);
        document.addEventListener('keydown', this.keydownHandler);
        if (!this.router.navigated) {
            await this.router.navigateByUrl(location.pathname || '/');
        } else {
            this.syncChrome();
        }
        await this.refreshTabs();
    }

    onDestroy(): void {
        this.subscription?.unsubscribe();
        window.removeEventListener('popstate', this.popHandler);
        window.removeEventListener('focus', this.focusHandler);
        document.removeEventListener('visibilitychange', this.visibilityHandler);
        document.removeEventListener('keydown', this.keydownHandler);
    }

    goHome(): void {
        void this.router.navigateByUrl('/home');
    }

    searchSessions(): void {
        const focus = () => {
            const input = document.querySelector('.home-search') as HTMLInputElement | null;
            input?.focus();
        };
        if (String(this.router.url || '').split(/[?#]/)[0] === '/home') {
            focus();
            return;
        }
        void this.router.navigateByUrl('/home').then(() => {
            Promise.resolve().then(focus);
        });
    }

    open(url: string): void {
        if (url && url !== this.router.url) {
            void this.router.navigateByUrl(url);
        }
    }

    openTab(tab: WebShellTab): void {
        const url = this.catalog.route(tab.projectId, tab.id);
        if (url !== this.router.url) {
            void this.router.navigateByUrl(url);
        }
    }

    async createTab(): Promise<void> {
        const created = await this.catalog.create();
        if (!created) {
            return;
        }
        if (!this.sessionTabs.some(tab => tab.id === created.id)) {
            this.sessionTabs = [...this.sessionTabs, {
                id: created.id,
                title: created.title || created.id.slice(0, 12),
                projectId: created.projectId,
                active: false
            }];
            this.persistTabs();
        }
        await this.router.navigateByUrl(this.catalog.route(created.projectId, created.id));
    }

    async closeTab(id: string, event?: Event): Promise<void> {
        event?.stopPropagation?.();
        const index = this.sessionTabs.findIndex(tab => tab.id === id);
        if (index < 0) {
            return;
        }
        const wasActive = this.sessionTabs[index].active;
        const remaining = this.sessionTabs.filter(tab => tab.id !== id);
        this.sessionTabs = remaining;
        this.persistTabs();
        if (!wasActive) {
            return;
        }
        const next = remaining[Math.min(index, remaining.length - 1)];
        await this.router.navigateByUrl(next ? this.catalog.route(next.projectId, next.id) : '/home');
    }

    protected get activeSessionId(): string {
        const session = parseAgentConsoleRoute(String(this.router.url || '/').split(/[?#]/)[0]);
        return session?.sessionId || '';
    }

    protected get tabStorageKey(): string {
        return `tsdi-agent-web-tabs:${this.config.workspace || 'workspace'}`;
    }

    protected restoreTabIds(): string[] {
        try {
            const parsed = JSON.parse(localStorage.getItem(this.tabStorageKey) || '[]');
            return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
        } catch {
            return [];
        }
    }

    protected persistTabs(): void {
        try {
            localStorage.setItem(this.tabStorageKey, JSON.stringify(this.sessionTabs.map(tab => tab.id)));
        } catch {
            // Storage can be unavailable in private/embedded contexts.
        }
    }

    protected async refreshTabs(): Promise<void> {
        if (this.refreshingTabs) {
            return;
        }
        this.refreshingTabs = true;
        try {
            const sessions = await this.catalog.list();
            sessions.forEach(session => this.titles.set(session.id, session.title || session.id));
            const byId = new Map(sessions.map(session => [session.id, session]));
            const active = this.activeSessionId;
            let ids = this.sessionTabs.length
                ? this.sessionTabs.map(tab => tab.id)
                : this.restoreTabIds();
            if (active && !ids.includes(active)) {
                ids = [active, ...ids];
            }
            if (!ids.length && sessions[0]) {
                ids = [sessions[0].id];
            }
            const tabs: WebShellTab[] = [];
            for (const id of ids) {
                const session = byId.get(id);
                if (!session) {
                    if (id === active) {
                        const route = parseAgentConsoleRoute(String(this.router.url || '').split(/[?#]/)[0]);
                        tabs.push({ id, title: id.slice(0, 12), projectId: route?.projectId || 'workspace', active: true });
                    }
                    continue;
                }
                tabs.push({
                    id,
                    title: session.title || id.slice(0, 12),
                    projectId: session.projectId,
                    active: id === active
                });
            }
            this.sessionTabs = tabs;
            this.persistTabs();
        } catch {
            // Keep the current strip when the catalog is temporarily unavailable.
        } finally {
            this.refreshingTabs = false;
        }
        this.syncChrome();
    }

    protected syncChrome(): void {
        const path = String(this.router.url || '/').split(/[?#]/)[0];
        if (path === '/settings') {
            this.trail = [{ label: '', translationKey: 'settings', url: '/settings' }];
            return;
        }
        if (path === '/teams') {
            this.trail = [{ label: '', translationKey: 'teams', url: '/teams' }];
            return;
        }
        const session = parseAgentConsoleRoute(path);
        if (!session) {
            this.trail = [];
            return;
        }
        const tab = this.sessionTabs.find(item => item.id === session.sessionId);
        const title = tab?.title || this.titles.get(session.sessionId) || session.sessionId.slice(0, 12);
        this.trail = [
            { label: projectLabel(tab?.projectId || session.projectId), url: '/home' },
            { label: title, url: path }
        ];
    }
}

/** App module shared by every routed page. */
export function createAgentWebShellModule(config: AgentWebConfig, initialUrl: string) {
    config.localeState ??= { locale: resolveAgentWebLocale(config.locale) };
    @Module({
        imports: [HtmlTemplateModule, ComponentsModule, RouterModule.forRoot(AGENT_WEB_ROUTES, initialUrl)],
        providers: [
            { provide: AGENT_WEB_CONFIG, useValue: config },
            AgentWebSessionCatalogService,
            AgentWebTeamsService,
            AgentWebConsoleHostService
        ]
    })
    class AgentWebShellModule { }
    return AgentWebShellModule;
}
