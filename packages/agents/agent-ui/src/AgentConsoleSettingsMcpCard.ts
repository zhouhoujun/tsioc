import { Component } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { ButtonModule } from '@tsdi/components/ui/button';
import { TranslatorService } from '@tsdi/i18n';
import { formatAgentUiLabel } from './agent-ui.i18n';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';
import type { AgentConsoleSettingsMcpServer } from './AgentConsoleSettingsIntegrations';
import type { AgentConsoleSettingsMcpServerDraft } from './AgentConsoleSettingsIntegrationActions';

/** Row + the per-row closures the card binds to component `action` inputs. */
interface AgentConsoleSettingsMcpServerRow extends AgentConsoleSettingsMcpServer {
    authLabel: string;
    edit: () => void;
    reconnect: () => void;
    remove: () => void;
}

interface AgentConsoleSettingsMcpDraftView {
    id: string;
    title: string;
    transport: 'http' | 'stdio';
    target: string;
    allowedTools: string;
    bearerToken: string;
}

/**
 * Web settings page Integrations: configured MCP servers plus the runtime MCP
 * tool list.
 *
 * Server config lives in `settings.json` under the CLI root; the card edits it
 * through `mcp.server.list/save/remove/reconnect` (safe projection, no
 * secrets echoed). Saving/removing applies live when the gateway runtime has
 * an MCP registry and otherwise asks for a restart; Reconnect only drops the
 * live client/tool caches so the next call reconnects.
 */
@Component({
    selector: 'agent-console-settings-mcp',
    imports: [ButtonModule],
    template: `
    <div class="settings-integration-group" data-integration-group="mcp">
        <div class="settings-integration-heading-row">
            <h4 class="settings-integration-heading">{{serversTitle}}</h4>
            <ui-button v-if="rows.length" className="settings-mcp-reconnect-all" size="sm" variant="ghost"
                :label="reconnectAllLabel" @action="reconnectAll"></ui-button>
        </div>
        <p class="settings-integration-hint" v-if="rows.length">{{serversHint}}</p>
        <ul class="settings-integration-list settings-mcp-servers" v-if="rows.length">
            <li class="settings-integration-row settings-mcp-row" v-for="server in rows" trackBy="id">
                <span class="settings-integration-name">{{server.id}}</span>
                <span class="settings-integration-detail">{{server.target}}</span>
                <span class="ui-badge settings-integration-meta settings-mcp-auth" v-if="server.auth !== 'none'">{{server.authLabel}}</span>
                <span class="ui-badge settings-integration-meta settings-mcp-static" v-if="server.hasStaticTools">{{staticLabel}}</span>
                <span class="settings-integration-controls">
                    <ui-button size="sm" variant="ghost" :label="editLabel" @action="server.edit"></ui-button>
                    <ui-button size="sm" variant="ghost" :label="reconnectLabel" @action="server.reconnect"></ui-button>
                    <ui-button size="sm" variant="outline" tone="danger" :label="removeLabel"
                        :dangerConfirm="true" :dangerConfirmLabel="removeConfirmLabel" @action="server.remove"></ui-button>
                </span>
            </li>
        </ul>
        <p class="settings-integration-empty" v-else>{{serversEmpty}}</p>
        <div class="settings-mcp-editor" data-mcp-editor="true">
            <input class="settings-page-input settings-mcp-id" type="text" autocomplete="off" spellcheck="false"
                :value="draft.id" [attr.placeholder]="idLabel" [attr.aria-label]="idLabel"
                [readonly]="editing" @input="onId($event)" />
            <input class="settings-page-input settings-mcp-title" type="text" autocomplete="off" spellcheck="false"
                :value="draft.title" [attr.placeholder]="titleLabel" [attr.aria-label]="titleLabel"
                @input="onTitle($event)" />
            <select class="settings-page-select settings-mcp-transport" :value="draft.transport"
                [attr.aria-label]="transportLabel" @change="onTransport($event)">
                <option v-for="transport in transports" [value]="transport"
                    [selected]="transport === draft.transport">{{transport}}</option>
            </select>
            <input class="settings-page-input settings-mcp-target" type="text" autocomplete="off" spellcheck="false"
                :value="draft.target" [attr.placeholder]="targetLabel" [attr.aria-label]="targetLabel"
                @input="onTarget($event)" />
            <input class="settings-page-input settings-mcp-allowed" type="text" autocomplete="off" spellcheck="false"
                :value="draft.allowedTools" [attr.placeholder]="allowedLabel" [attr.aria-label]="allowedLabel"
                @input="onAllowed($event)" />
            <input class="settings-page-input settings-mcp-bearer" type="password" autocomplete="new-password" spellcheck="false"
                :value="draft.bearerToken" [attr.placeholder]="bearerLabel" [attr.aria-label]="bearerLabel"
                @input="onBearer($event)" />
            <ui-button size="sm" variant="outline" tone="accent" :label="submitLabel" :disabled="!canSubmit"
                @action="submit"></ui-button>
            <ui-button size="sm" variant="ghost" :label="resetLabel" @action="reset"></ui-button>
        </div>
        <h4 class="settings-integration-heading settings-mcp-tools-heading">{{toolsTitle}}</h4>
        <ul class="settings-integration-list" v-if="tools.length">
            <li class="settings-integration-row" v-for="tool in tools" trackBy="name">
                <span class="settings-integration-name">{{tool.name}}</span>
                <span class="ui-badge settings-integration-meta {{tool.active ? 'is-active' : ''}}">{{tool.active ? activeLabel : inactiveLabel}}</span>
            </li>
        </ul>
        <p class="settings-integration-empty" v-else>{{toolsEmpty}}</p>
    </div>
    `
})
export class AgentConsoleSettingsMcpCardComponent {
    transports = ['http', 'stdio'];
    editing = false;
    draft: AgentConsoleSettingsMcpDraftView = {
        id: '',
        title: '',
        transport: 'http',
        target: '',
        allowedTools: '',
        bearerToken: ''
    };

    constructor(
        private state: AgentConsoleSessionState,
        @Optional() private translator?: TranslatorService
    ) {
    }

    protected label(key: string, fallback: string, params?: Record<string, any>): string {
        void this.state.localeRevision;
        const locale = String(this.state.localeState?.locale || this.state.translator?.currentLocale || '').trim();
        if (locale && this.translator && typeof this.translator.availableLocales?.includes === 'function'
            && this.translator.availableLocales.includes(locale)
            && this.translator.currentLocale !== locale) {
            this.translator.setLocale?.(locale);
        }
        return formatAgentUiLabel(this.translator, key, fallback, params);
    }

    get rows(): AgentConsoleSettingsMcpServerRow[] {
        return (this.state.settingsMcpServers || []).map(server => ({
            ...server,
            authLabel: server.auth === 'oauth'
                ? (server.authenticated ? this.authorizedLabel : this.needsAuthLabel)
                : this.bearerLabel2,
            edit: () => this.edit(server),
            reconnect: () => this.reconnect(server.id),
            remove: () => this.remove(server.id)
        }));
    }

    get tools(): Array<{ name: string; active: boolean }> {
        return (this.state.tools || [])
            .filter((tool: any) => String(tool?.name || '').startsWith('mcp.'))
            .map((tool: any) => ({ name: String(tool.name), active: tool.active === true }));
    }

    get canSubmit(): boolean {
        return !!String(this.draft.id || '').trim() && !!String(this.draft.target || '').trim();
    }

    get submitLabel(): string {
        return this.editing
            ? this.label('agent.menu.settings.mcpServerSave', 'Save server')
            : this.label('agent.menu.settings.mcpServerAdd', 'Add server');
    }

    get targetLabel(): string {
        return this.draft.transport === 'stdio'
            ? this.label('agent.menu.settings.mcpServerCommand', 'Command')
            : this.label('agent.menu.settings.mcpServerUrl', 'URL');
    }

    get idLabel(): string {
        return this.label('agent.menu.settings.mcpServerId', 'Server id');
    }

    get titleLabel(): string {
        return this.label('agent.menu.settings.mcpServerTitleLabel', 'Title (optional)');
    }

    get transportLabel(): string {
        return this.label('agent.menu.settings.mcpServerTransport', 'Transport');
    }

    get allowedLabel(): string {
        return this.label('agent.menu.settings.mcpServerAllowed', 'Allowed tools (comma separated, optional)');
    }

    get bearerLabel(): string {
        return this.label('agent.menu.settings.mcpServerBearer', 'Bearer token (optional; blank keeps stored)');
    }

    get serversTitle(): string {
        return this.label('agent.menu.settings.mcpServersTitle', 'MCP servers');
    }

    get serversHint(): string {
        return this.label(
            'agent.menu.settings.mcpServersHint',
            'Configured in settings.json under the CLI root; edits apply to the running gateway when possible.'
        );
    }

    get serversEmpty(): string {
        return this.label('agent.menu.settings.mcpServersEmpty', 'No MCP servers are configured.');
    }

    get toolsTitle(): string {
        return this.label('agent.menu.settings.integrationsMcpTools', 'MCP tools');
    }

    get toolsEmpty(): string {
        return this.label('agent.menu.settings.integrationsMcpEmpty', 'No MCP tools are registered.');
    }

    get activeLabel(): string {
        return this.label('agent.menu.settings.mcpToolActive', 'active');
    }

    get inactiveLabel(): string {
        return this.label('agent.menu.settings.mcpToolInactive', 'inactive');
    }

    get editLabel(): string {
        return this.label('agent.menu.settings.mcpServerEdit', 'Edit');
    }

    get removeLabel(): string {
        return this.label('agent.menu.settings.mcpServerRemove', 'Remove');
    }

    get removeConfirmLabel(): string {
        return this.label('agent.menu.settings.mcpServerRemoveConfirm', 'Confirm remove');
    }

    get reconnectLabel(): string {
        return this.label('agent.menu.settings.mcpServerReconnect', 'Reconnect');
    }

    get reconnectAllLabel(): string {
        return this.label('agent.menu.settings.mcpServerReconnectAll', 'Reconnect all');
    }

    get resetLabel(): string {
        return this.label('agent.menu.settings.mcpServerReset', 'New server');
    }

    get authorizedLabel(): string {
        return this.label('agent.menu.settings.mcpServerAuthorized', 'authorized');
    }

    get needsAuthLabel(): string {
        return this.label('agent.menu.settings.mcpServerNeedsAuth', 'needs auth');
    }

    get bearerLabel2(): string {
        return this.label('agent.menu.settings.mcpServerAuthBearer', 'bearer');
    }

    get staticLabel(): string {
        return this.label('agent.menu.settings.mcpServerStatic', 'static tools');
    }

    onId(event: any): void {
        this.draft.id = String(event?.target?.value ?? '');
    }

    onTitle(event: any): void {
        this.draft.title = String(event?.target?.value ?? '');
    }

    onTransport(event: any): void {
        this.draft.transport = String(event?.target?.value || 'http') === 'stdio' ? 'stdio' : 'http';
    }

    onTarget(event: any): void {
        this.draft.target = String(event?.target?.value ?? '');
    }

    onAllowed(event: any): void {
        this.draft.allowedTools = String(event?.target?.value ?? '');
    }

    onBearer(event: any): void {
        this.draft.bearerToken = String(event?.target?.value ?? '');
    }

    submit(): void {
        const id = String(this.draft.id || '').trim();
        const target = String(this.draft.target || '').trim();
        if (!id || !target) return;
        const input: AgentConsoleSettingsMcpServerDraft = {
            id,
            title: String(this.draft.title || '').trim(),
            transport: this.draft.transport,
            target,
            allowedTools: String(this.draft.allowedTools || '').split(',').map(item => item.trim()).filter(Boolean),
            bearerToken: String(this.draft.bearerToken || '').trim()
        };
        void Promise.resolve(this.state.settingsPageMcpSaveAction?.(input)).then(saved => {
            if (saved !== false) {
                this.reset();
            }
        });
    }

    reset(): void {
        this.editing = false;
        this.draft = {
            id: '',
            title: '',
            transport: this.draft.transport,
            target: '',
            allowedTools: '',
            bearerToken: ''
        };
    }

    reconnectAll(): void {
        void this.state.settingsPageMcpReconnectAction?.();
    }

    protected edit(server: AgentConsoleSettingsMcpServer): void {
        this.editing = true;
        this.draft = {
            id: server.id,
            title: server.title || '',
            transport: server.transport,
            target: server.target,
            allowedTools: (server.allowedTools || []).join(', '),
            bearerToken: ''
        };
    }

    protected reconnect(id: string): void {
        void this.state.settingsPageMcpReconnectAction?.(id);
    }

    protected remove(id: string): void {
        void this.state.settingsPageMcpRemoveAction?.(id);
        if (this.editing && this.draft.id === id) {
            this.reset();
        }
    }
}
