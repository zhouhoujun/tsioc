import { Component, OnDestroy, OnInit } from '@tsdi/components';
import { Module } from '@tsdi/ioc';
import { Router, RouterModule, RouterOutlet } from '@tsdi/components/router';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../web-console/web-config';
import { AgentWebSessionCatalogService } from '../web-console/session-catalog';
import { AgentWebTeamsService } from '../web-console/teams-data';
import { AgentWebConsoleHostService } from '../web-console/console-host';
import { parseAgentConsoleRoute } from '../web-console/routing';
import { AGENT_WEB_ROUTES } from './routes';

interface WebBreadcrumb {
    label: string;
    url: string;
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
        <header class="agent-web-topbar">
            <button type="button" class="agent-web-home-button" aria-label="Home" title="Home" @click="goHome">
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                    <path d="M2.8 7.1 8 2.8l5.2 4.3V13a.8.8 0 0 1-.8.8h-2.7v-3.6H6.3v3.6H3.6a.8.8 0 0 1-.8-.8z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
                </svg>
            </button>
            <button type="button" class="agent-web-back" aria-label="Back" title="Back" [disabled]="!canGoBack" @click="goBack">←</button>
            <nav class="agent-web-crumbs" aria-label="Breadcrumb">
                <button type="button" class="agent-web-crumb" @click="goHome">Home</button>
                <span class="agent-web-crumb-item" v-for="crumb in trail">
                    <span class="agent-web-crumb-sep" aria-hidden="true">›</span>
                    <button type="button" class="agent-web-crumb" @click="open(crumb.url)">{{crumb.label}}</button>
                </span>
            </nav>
        </header>
        <div class="agent-web-shell-body"><router-outlet></router-outlet></div>
    </div>
    `
})
export class AgentWebShellComponent implements OnInit, OnDestroy {
    private subscription?: { unsubscribe(): void };
    private firstSync = true;
    private internalDepth = 0;
    private titlesLoaded = false;
    private readonly titles = new Map<string, string>();
    trail: WebBreadcrumb[] = [];
    canGoBack = false;
    private readonly popHandler = (): void => {
        if (this.internalDepth > 0) {
            this.internalDepth -= 1;
        }
        void this.router.navigateByUrl(location.pathname || '/');
    };

    constructor(
        readonly router: Router,
        private catalog: AgentWebSessionCatalogService
    ) { }

    async onInit(): Promise<void> {
        this.subscription = this.router.events.subscribe(event => {
            if (event?.type !== 'NavigationEnd') {
                return;
            }
            this.syncChrome();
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
        if (!this.router.navigated) {
            await this.router.navigateByUrl(location.pathname || '/');
        } else {
            this.syncChrome();
        }
    }

    onDestroy(): void {
        this.subscription?.unsubscribe();
        window.removeEventListener('popstate', this.popHandler);
    }

    goHome(): void {
        void this.router.navigateByUrl('/home');
    }

    goBack(): void {
        if (this.internalDepth > 0) {
            history.back();
        } else {
            this.goHome();
        }
    }

    open(url: string): void {
        if (url && url !== this.router.url) {
            void this.router.navigateByUrl(url);
        }
    }

    protected syncChrome(): void {
        const path = String(this.router.url || '/').split(/[?#]/)[0];
        this.canGoBack = path !== '/' && path !== '/home';
        if (path === '/settings') {
            this.trail = [{ label: 'Settings', url: '/settings' }];
            return;
        }
        if (path === '/teams') {
            this.trail = [{ label: 'Teams', url: '/teams' }];
            return;
        }
        const session = parseAgentConsoleRoute(path);
        if (!session) {
            this.trail = [];
            return;
        }
        const title = this.titles.get(session.sessionId) || session.sessionId.slice(0, 12);
        this.trail = [
            { label: projectLabel(session.projectId), url: '/home' },
            { label: title, url: path }
        ];
        this.ensureTitles();
    }

    protected ensureTitles(): void {
        if (this.titlesLoaded) {
            return;
        }
        this.titlesLoaded = true;
        void this.catalog.list().then(sessions => {
            for (const session of sessions) {
                this.titles.set(session.id, session.title || session.id);
            }
            this.syncChrome();
        }).catch(() => undefined);
    }
}

/** App module shared by every routed page. */
export function createAgentWebShellModule(config: AgentWebConfig, initialUrl: string) {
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
