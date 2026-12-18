import { AfterViewInit, Component, ElementRef, OnDestroy } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { AgentWebConsoleHostService } from '../../web-console/console-host';
import { AgentWebSessionCatalogService } from '../../web-console/session-catalog';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';
import { createAgentWebTranslator, setAgentWebDocumentTitle, type AgentWebTranslator } from '../web-i18n';
import { AGENT_CONSOLE_SETTINGS_SECTIONS } from '../../src/AgentConsoleSettingsSchema';

/** Settings route: mounts the console (lazy) and opens its settings page. */
@Component({
    selector: 'agent-web-settings-page',
    template: '<div class="agent-web-console-host"></div>'
})
export class AgentWebSettingsPageComponent implements AfterViewInit, OnDestroy {
    private consoleContainer?: HTMLElement;
    private readonly webTranslator: AgentWebTranslator;

    constructor(
        private elementRef: ElementRef,
        private host: AgentWebConsoleHostService,
        private catalog: AgentWebSessionCatalogService,
        @Inject(AGENT_WEB_CONFIG) private config: AgentWebConfig
    ) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
    }

    async onAfterViewInit(): Promise<void> {
        const container = (this.elementRef.nativeElement as HTMLElement).querySelector('.agent-web-console-host') as HTMLElement | null;
        if (!container) return;
        this.consoleContainer = container;
        const session = await this.catalog.ensure();
        await this.host.mount(container, { sessionId: session?.id, settings: true });
        const search = (this.elementRef?.nativeElement as { ownerDocument?: { defaultView?: { location?: { search?: string } } } } | undefined)
            ?.ownerDocument?.defaultView?.location?.search || '';
        const params = new URLSearchParams(search);
        const section = params.get('section');
        const extension = params.get('extension') || undefined;
        const validSection = (id: string | null | undefined): string =>
            id && AGENT_CONSOLE_SETTINGS_SECTIONS.some(item => item.id === id) ? id : '';
        const targetSection = validSection(section) || validSection(extension);
        if (targetSection) {
            await this.host.state?.settingsPageSectionAction?.(targetSection);
        } else if (section || extension) {
            await this.host.state?.settingsPageSectionAction?.('mcp');
        }
        // The mounted console writes its dynamic session title during bootstrap;
        // the routed settings page owns a stable localized tab title afterwards
        // (the console's title sync skips page-surface settings while open).
        setAgentWebDocumentTitle(this.webTranslator, 'settings');
    }

    async onDestroy(): Promise<void> {
        await this.host.dispose(this.consoleContainer);
    }
}
