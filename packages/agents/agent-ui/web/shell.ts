import { Component, OnDestroy, OnInit } from '@tsdi/components';
import { Module } from '@tsdi/ioc';
import { Router, RouterModule, RouterOutlet } from '@tsdi/components/router';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../web-console/web-config';
import { AgentWebSessionCatalogService } from '../web-console/session-catalog';
import { AgentWebTeamsService } from '../web-console/teams-data';
import { AgentWebConsoleHostService } from '../web-console/console-host';
import { AGENT_WEB_ROUTES } from './routes';

/** Browser root: routing owns which page is shown through this outlet. */
@Component({
    selector: 'agent-web-shell',
    imports: [RouterOutlet],
    template: '<router-outlet></router-outlet>'
})
export class AgentWebShellComponent implements OnInit, OnDestroy {
    private subscription?: { unsubscribe(): void };
    private firstSync = true;
    private readonly popHandler = (): void => {
        void this.router.navigateByUrl(location.pathname || '/');
    };

    constructor(readonly router: Router) { }

    async onInit(): Promise<void> {
        this.subscription = this.router.events.subscribe(event => {
            if (event?.type !== 'NavigationEnd') {
                return;
            }
            const url = this.router.url;
            if (url === location.pathname) {
                return;
            }
            if (this.firstSync) {
                history.replaceState(null, '', url);
            } else {
                history.pushState(null, '', url);
            }
            this.firstSync = false;
        });
        window.addEventListener('popstate', this.popHandler);
        if (!this.router.navigated) {
            const url = typeof location === 'undefined' ? '/' : location.pathname || '/';
            await this.router.navigateByUrl(url);
        }
    }

    onDestroy(): void {
        this.subscription?.unsubscribe();
        window.removeEventListener('popstate', this.popHandler);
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
