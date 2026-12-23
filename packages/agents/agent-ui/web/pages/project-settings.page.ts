import { Component, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { WebWorkspaceService, type WebWorkspaceInfo } from '../../web-console/workspace-service';
import { createWebTranslator, setWebDocumentTitle, type WebTranslator } from '../web-i18n';
import { WEB_CONFIG, WebConfig } from '../../web-console/web-config';
import {
    describeProjectSettings,
    loadProjectSettings,
    saveProjectSettings,
    type ProjectSettingsValues
} from '../../src/ProjectSettings';
import { ProjectSettingsFormComponent } from '../../src/ProjectSettingsForm';

/**
 * Workspace-scoped project settings backed by the gateway, not browser
 * storage. The form itself is the shared `AgentProjectSettingsForm`
 * component; this route only supplies the workspace scope and the RPC calls
 * shared with the terminal `/project` command.
 */
@Component({
    selector: 'agent-web-project-settings-page',
    imports: [ProjectSettingsFormComponent],
    template: `
    <div class="agent-web-settings-page agent-web-route-page">
        <agent-project-settings-form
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
            @saveAction="saveFor()"></agent-project-settings-form>
    </div>`
})
export class WebProjectSettingsPageComponent implements OnInit {
    info: WebWorkspaceInfo = { workspace: '', git: { available: false, modified: 0 }, metadata: {} };
    values: ProjectSettingsValues = { name: '', color: '', icon: '', startup: '' };
    busy = false; saved = false; error = ''; saveError = '';
    readonly webTranslator: WebTranslator;
    private workspace = '';

    constructor(private workspaceService: WebWorkspaceService, @Inject(WEB_CONFIG) private config: WebConfig) {
        this.webTranslator = createWebTranslator(config.localeState || config.locale);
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
        return describeProjectSettings(this.values, (key, fallback) => this.label(key, fallback));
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
        setWebDocumentTitle(this.webTranslator, 'projectSettings');
        try {
            const snapshot = await loadProjectSettings(this.workspaceService, this.workspace || undefined);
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
            const metadata = await saveProjectSettings(this.workspaceService, this.values, this.workspace || undefined);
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
