import { Component, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { AgentWebWorkspaceService, type AgentWebWorkspaceInfo } from '../../web-console/workspace-service';
import { createAgentWebTranslator, setAgentWebDocumentTitle, type AgentWebTranslator } from '../web-i18n';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';
import {
    describeAgentConsoleProjectSettings,
    loadAgentConsoleProjectSettings,
    saveAgentConsoleProjectSettings,
    type AgentConsoleProjectSettingsValues
} from '../../src/AgentConsoleProjectSettings';
import { AgentConsoleProjectSettingsFormComponent } from '../../src/AgentConsoleProjectSettingsForm';

/**
 * Workspace-scoped project settings backed by the gateway, not browser
 * storage. The form itself is the shared `AgentConsoleProjectSettingsForm`
 * component; this route only supplies the workspace scope and the RPC calls
 * shared with the terminal `/project` command.
 */
@Component({
    selector: 'agent-web-project-settings-page',
    imports: [AgentConsoleProjectSettingsFormComponent],
    template: `
    <div class="agent-web-settings-page agent-web-route-page">
        <agent-console-project-settings-form
            :title="webText('projectSettings')"
            :workspace="info.workspace"
            :workspaceUnavailable="webText('workspaceUnavailable')"
            :rows="rows"
            :saveLabel="webText('save')"
            :savingLabel="webText('saving')"
            :savedLabel="webText('saved')"
            :scopeHint="webText('projectSettingsScope')"
            :busy="busy"
            :saved="saved"
            :error="error"
            :saveError="saveError"
            @changeAction="changeFor()"
            @saveAction="saveFor()"></agent-console-project-settings-form>
    </div>`
})
export class AgentWebProjectSettingsPageComponent implements OnInit {
    info: AgentWebWorkspaceInfo = { workspace: '', git: { available: false, modified: 0 }, metadata: {} };
    values: AgentConsoleProjectSettingsValues = { name: '', color: '', icon: '', startup: '' };
    busy = false; saved = false; error = ''; saveError = '';
    readonly webTranslator: AgentWebTranslator;
    private workspace = '';

    constructor(private workspaceService: AgentWebWorkspaceService, @Inject(AGENT_WEB_CONFIG) private config: AgentWebConfig) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
        this.workspace = resolveProjectWorkspace(config.workspace || '');
    }
    webText(key: string): string { return this.webTranslator.text(key); }

    /** Keep the shared schema keys (`agent.web.*`) resolved by the Web translator. */
    protected label(key: string, fallback: string): string {
        const webKey = key.replace(/^agent\.web\./, '');
        const value = this.webTranslator.text(webKey);
        return value && value !== webKey ? value : fallback;
    }

    get rows() {
        return describeAgentConsoleProjectSettings(this.values, (key, fallback) => this.label(key, fallback));
    }

    change(id: string, value: string): void {
        this.values = { ...this.values, [id]: value };
        this.saved = false;
    }

    /** Bound callbacks for the shared form (function attributes are not auto-bound). */
    changeFor(): (change: [string, string]) => void {
        return ([id, value]) => this.change(id, value);
    }

    saveFor(): () => Promise<void> {
        return () => this.save();
    }

    async onInit(): Promise<void> {
        setAgentWebDocumentTitle(this.webTranslator, 'projectSettings');
        try {
            const snapshot = await loadAgentConsoleProjectSettings(this.workspaceService, this.workspace || undefined);
            this.info = { workspace: snapshot.workspace || this.workspace, git: snapshot.git, metadata: snapshot.metadata };
            this.values = {
                name: snapshot.metadata.name || '',
                color: snapshot.metadata.color || '',
                icon: snapshot.metadata.icon || '',
                startup: snapshot.metadata.startup || ''
            };
        } catch (error) { this.error = error instanceof Error ? error.message : String(error); }
    }

    async save(): Promise<void> {
        this.busy = true; this.saveError = ''; this.saved = false;
        try {
            const metadata = await saveAgentConsoleProjectSettings(this.workspaceService, this.values, this.workspace || undefined);
            this.values = {
                name: metadata.name || '', color: metadata.color || '',
                icon: metadata.icon || '', startup: metadata.startup || ''
            };
            this.info = { ...this.info, metadata };
            this.saved = true;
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
