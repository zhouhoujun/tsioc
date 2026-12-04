import { Component, OnInit } from '@tsdi/components';
import { AgentWebWorkspaceService, type AgentWebWorkspaceInfo } from '../../web-console/workspace-service';
import { createAgentWebTranslator, type AgentWebTranslator } from '../web-i18n';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';
import { Inject } from '@tsdi/ioc';

/** Workspace-scoped project settings backed by the gateway, not browser storage. */
@Component({
    selector: 'agent-web-project-settings-page',
    template: `
    <div class="agent-web-settings-page agent-web-route-page">
        <div class="console-panel agent-web-project-settings-panel">
            <header class="agent-web-settings-heading"><div><h1>{{webText('projectSettings')}}</h1><p>{{info.workspace || webText('workspaceUnavailable')}}</p></div><button type="button" @click="save" [disabled]="busy">{{busy ? webText('saving') : webText('save')}}</button></header>
            <div class="agent-web-project-settings-form" v-if="!error">
                <label><span>{{webText('projectName')}}</span><input type="text" [value]="name" @input="setName($event)" /></label>
                <label><span>{{webText('projectColor')}}</span><input type="text" [value]="color" placeholder="#RRGGBB" @input="setColor($event)" /></label>
                <label><span>{{webText('projectIcon')}}</span><input type="text" [value]="icon" :placeholder="webText('projectIconPlaceholder')" @input="setIcon($event)" /></label>
                <label><span>{{webText('projectStartup')}}</span><textarea rows="6" [value]="startup" @input="setStartup($event)"></textarea></label>
                <p class="agent-web-settings-hint">{{webText('projectSettingsScope')}}</p>
                <p class="agent-web-settings-error" v-if="saveError">{{saveError}}</p>
                <p class="agent-web-settings-success" v-if="saved">{{webText('saved')}}</p>
            </div>
            <p class="agent-web-settings-error" v-if="error">{{error}}</p>
        </div>
    </div>`
})
export class AgentWebProjectSettingsPageComponent implements OnInit {
    info: AgentWebWorkspaceInfo = { workspace: '', git: { available: false, modified: 0 }, metadata: {} };
    name = ''; color = ''; icon = ''; startup = '';
    busy = false; saved = false; error = ''; saveError = '';
    readonly webTranslator: AgentWebTranslator;
    private workspace = '';

    constructor(private workspaceService: AgentWebWorkspaceService, @Inject(AGENT_WEB_CONFIG) private config: AgentWebConfig) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
        this.workspace = resolveProjectWorkspace(config.workspace || '');
    }
    webText(key: string): string { return this.webTranslator.text(key); }
    setName(event: Event): void { this.name = (event.target as HTMLInputElement).value; this.saved = false; }
    setColor(event: Event): void { this.color = (event.target as HTMLInputElement).value; this.saved = false; }
    setIcon(event: Event): void { this.icon = (event.target as HTMLInputElement).value; this.saved = false; }
    setStartup(event: Event): void { this.startup = (event.target as HTMLTextAreaElement).value; this.saved = false; }

    async onInit(): Promise<void> {
        try {
            this.info = await this.workspaceService.info(this.workspace || undefined);
            this.name = this.info.metadata.name || '';
            this.color = this.info.metadata.color || '';
            this.icon = this.info.metadata.icon || '';
            this.startup = this.info.metadata.startup || '';
        } catch (error) { this.error = error instanceof Error ? error.message : String(error); }
    }
    async save(): Promise<void> {
        this.busy = true; this.saveError = ''; this.saved = false;
        try {
            const metadata = await this.workspaceService.saveProjectMetadata(
                { name: this.name, color: this.color, icon: this.icon, startup: this.startup },
                this.workspace || undefined
            );
            this.name = metadata.name || ''; this.color = metadata.color || ''; this.icon = metadata.icon || ''; this.startup = metadata.startup || ''; this.saved = true;
        } catch (error) { this.saveError = error instanceof Error ? error.message : String(error); }
        finally { this.busy = false; }
    }
}

/** The project settings route is workspace-scoped; unknown values fall back to the host workspace. */
export function resolveProjectWorkspace(defaultWorkspace: string, search = typeof location === 'undefined' ? '' : location.search): string {
    try {
        return new URLSearchParams(search).get('workspace') || defaultWorkspace || '';
    } catch {
        return defaultWorkspace || '';
    }
}
