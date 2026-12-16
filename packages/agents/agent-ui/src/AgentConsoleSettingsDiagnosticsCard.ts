import { Component } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { ButtonModule } from '@tsdi/components/ui/button';
import { TranslatorService } from '@tsdi/i18n';
import { formatAgentUiLabel } from './agent-ui.i18n';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';
import type { AgentConsoleHealthItem } from './AgentConsoleStateTypes';
import type { AgentConsoleSettingsDiagnosticRow } from './AgentConsoleSettingsDiagnosticsView';

/**
 * Web settings page Data section: resolved runtime configuration.
 *
 * Renders the same projection `/debug-config` prints (model, provider,
 * profile, UI options, session/workspace) inline so the browser no longer has
 * to open the terminal command output panel to inspect the effective config.
 * Rows are rebuilt by `buildAgentConsoleSettingsRows`, so any setting change
 * applied on the page refreshes this card too.
 */
@Component({
    selector: 'agent-console-settings-diagnostics',
    imports: [ButtonModule],
    template: `
    <section class="ui-card settings-page-diagnostics" v-if="visible" data-settings-diagnostics="true">
        <header class="ui-card-header">
            <div class="ui-card-heading">
                <h3 class="ui-card-title" role="heading" aria-level="3">{{title}}</h3>
                <p class="ui-card-subtitle">{{hint}}</p>
            </div>
            <span class="settings-diagnostics-actions">
                <span class="ui-card-meta">{{rows.length}}</span>
                <ui-button size="sm" variant="ghost" className="settings-diagnostics-refresh" :label="refreshLabel"
                    @action="refresh"></ui-button>
            </span>
        </header>
        <div class="ui-card-body">
            <dl class="settings-diagnostics-list" v-if="rows.length">
                <div class="settings-diagnostics-row" v-for="row in rows" trackBy="key" data-diagnostic-key="{{row.key}}">
                    <dt class="settings-diagnostics-label">{{row.label}}</dt>
                    <dd class="settings-diagnostics-value">{{row.value}}</dd>
                </div>
            </dl>
            <p class="settings-integration-empty" v-else>{{emptyLabel}}</p>
            <h4 class="settings-integration-heading settings-diagnostics-subhead">{{healthTitle}}</h4>
            <ul class="settings-integration-list" v-if="healthItems.length" data-diagnostics-health="true">
                <li class="settings-integration-row settings-health-row" v-for="item in healthItems" trackBy="id">
                    <span class="settings-integration-name">{{item.label}}</span>
                    <span class="settings-integration-detail">{{item.detail}}</span>
                    <span class="ui-badge settings-health-status is-{{item.status}}" v-if="item.status">{{statusLabel(item.status)}}</span>
                </li>
            </ul>
            <p class="settings-integration-empty" v-else>{{healthEmptyLabel}}</p>
            <h4 class="settings-integration-heading settings-diagnostics-subhead">{{turnTitle}}</h4>
            <ul class="settings-diagnostics-lines" v-if="turnLines.length" data-diagnostics-turns="true">
                <li class="settings-diagnostics-line" v-for="line in turnLines">{{line}}</li>
            </ul>
            <p class="settings-integration-empty" v-else>{{turnEmptyLabel}}</p>
        </div>
    </section>
    `
})
export class AgentConsoleSettingsDiagnosticsCardComponent {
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

    get visible(): boolean {
        return this.state.settingsPageOpen === true
            && this.state.settingsCenterSection === 'data'
            && !this.state.settingsCenterQuery;
    }

    get rows(): AgentConsoleSettingsDiagnosticRow[] {
        return this.state.settingsDiagnostics || [];
    }

    get title(): string {
        return this.label('agent.menu.settings.diagnosticsTitle', 'Resolved runtime config');
    }

    get hint(): string {
        return this.label(
            'agent.menu.settings.diagnosticsHint',
            'Effective model, profile, UI and session values (same projection as /debug-config).'
        );
    }

    get emptyLabel(): string {
        return this.label('agent.menu.settings.diagnosticsEmpty', 'No resolved configuration available.');
    }

    get healthItems(): AgentConsoleHealthItem[] {
        return this.state.settingsHealthItems || [];
    }

    get turnLines(): string[] {
        return this.state.settingsTurnDiagnostics || [];
    }

    get healthTitle(): string {
        return this.label('agent.menu.settings.diagnosticsHealthTitle', 'Health checks');
    }

    get healthEmptyLabel(): string {
        return this.label('agent.menu.settings.diagnosticsHealthEmpty', 'No health checks available.');
    }

    get turnTitle(): string {
        return this.label('agent.menu.settings.diagnosticsTurnTitle', 'Turn diagnostics');
    }

    get turnEmptyLabel(): string {
        return this.label('agent.menu.settings.diagnosticsTurnEmpty', 'No turn diagnostics for this session yet.');
    }

    get refreshLabel(): string {
        return this.label('agent.menu.settings.diagnosticsRefresh', 'Refresh');
    }

    statusLabel(status: string): string {
        switch (status) {
            case 'ok': return this.label('agent.menu.settings.diagnosticsStatusOk', 'ok');
            case 'warn': return this.label('agent.menu.settings.diagnosticsStatusWarn', 'warn');
            case 'error': return this.label('agent.menu.settings.diagnosticsStatusError', 'error');
            default: return this.label('agent.menu.settings.diagnosticsStatusUnknown', 'unknown');
        }
    }

    refresh(): void {
        void this.state.settingsPageDiagnosticsRefreshAction?.();
    }
}
