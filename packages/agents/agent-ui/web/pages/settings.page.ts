import { AfterViewInit, Component, ElementRef, OnDestroy } from '@tsdi/components';
import { AgentWebConsoleHostService } from '../../web-console/console-host';
import { AgentWebSessionCatalogService } from '../../web-console/session-catalog';

/** Settings route: mounts the console (lazy) and opens its settings page. */
@Component({
    selector: 'agent-web-settings-page',
    template: '<div class="agent-web-console-host"></div>'
})
export class AgentWebSettingsPageComponent implements AfterViewInit, OnDestroy {
    private consoleContainer?: HTMLElement;

    constructor(
        private elementRef: ElementRef,
        private host: AgentWebConsoleHostService,
        private catalog: AgentWebSessionCatalogService
    ) { }

    async onAfterViewInit(): Promise<void> {
        const container = (this.elementRef.nativeElement as HTMLElement).querySelector('.agent-web-console-host') as HTMLElement | null;
        if (!container) return;
        this.consoleContainer = container;
        const session = await this.catalog.ensure();
        await this.host.mount(container, { sessionId: session?.id, settings: true });
    }

    async onDestroy(): Promise<void> {
        await this.host.dispose(this.consoleContainer);
    }
}
