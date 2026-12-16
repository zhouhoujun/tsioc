import { Component } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { formatAgentUiLabel } from './agent-ui.i18n';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';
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
    template: `
    <section class="ui-card settings-page-diagnostics" v-if="visible" data-settings-diagnostics="true">
        <header class="ui-card-header">
            <div class="ui-card-heading">
                <h3 class="ui-card-title" role="heading" aria-level="3">{{title}}</h3>
                <p class="ui-card-subtitle">{{hint}}</p>
            </div>
            <span class="ui-card-meta">{{rows.length}}</span>
        </header>
        <div class="ui-card-body">
            <dl class="settings-diagnostics-list" v-if="rows.length">
                <div class="settings-diagnostics-row" v-for="row in rows" trackBy="key" data-diagnostic-key="{{row.key}}">
                    <dt class="settings-diagnostics-label">{{row.label}}</dt>
                    <dd class="settings-diagnostics-value">{{row.value}}</dd>
                </div>
            </dl>
            <p class="settings-integration-empty" v-else>{{emptyLabel}}</p>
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
}
