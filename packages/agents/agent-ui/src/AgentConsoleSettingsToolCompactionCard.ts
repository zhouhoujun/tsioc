import { Component } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { SwitchModule } from '@tsdi/components/ui/switch';
import { TranslatorService } from '@tsdi/i18n';
import { formatAgentUiLabel } from './agent-ui.i18n';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';
import type { AgentConsoleSettingsToolCompactionRow, AgentConsoleSettingsToolCompactionToolRow } from './AgentConsoleToolCompaction';

interface AgentConsoleSettingsToolCompactionRowView extends AgentConsoleSettingsToolCompactionRow {
    toggle: () => void;
}

interface AgentConsoleSettingsToolCompactionToolRowView extends AgentConsoleSettingsToolCompactionToolRow {
    toggle: () => void;
}

/**
 * Web settings page Data section: per-toolset schema compaction switches.
 *
 * MCP schemas are compacted by default; this card lets the browser opt extra
 * deferred local toolsets (web, browser, git, …) into the same `[schema via
 * tool_search]` treatment so they stop inflating every model request. Rows
 * are rebuilt with the settings schema and after each toggle.
 */
@Component({
    selector: 'agent-console-settings-tool-compaction',
    imports: [SwitchModule],
    template: `
    <section class="ui-card settings-page-tool-compaction" v-if="visible" data-settings-tool-compaction="true">
        <header class="ui-card-header">
            <div class="ui-card-heading">
                <h3 class="ui-card-title" role="heading" aria-level="3">{{title}}</h3>
                <p class="ui-card-subtitle">{{hint}}</p>
            </div>
            <span class="ui-card-meta">{{rows.length}}</span>
        </header>
        <div class="ui-card-body">
            <ul class="settings-integration-list" v-if="rows.length">
                <li class="settings-integration-row has-controls settings-tool-compaction-row" v-for="row in rows" trackBy="toolset">
                    <span class="settings-integration-name">{{row.toolset}}</span>
                    <span class="settings-integration-detail">{{countLabel(row.count)}}</span>
                    <span class="settings-integration-controls">
                        <span class="ui-badge settings-tool-compaction-state" v-if="row.compacted">{{compactedLabel}}</span>
                        <span class="ui-badge settings-tool-compaction-state" v-else>{{nativeLabel}}</span>
                        <ui-switch :checked="row.compacted" :onLabel="onLabel" :offLabel="offLabel"
                            @changeAction="row.toggle"></ui-switch>
                    </span>
                </li>
            </ul>
            <ul class="settings-integration-list settings-tool-compaction-tools" v-if="toolRows.length">
                <li class="settings-integration-row has-controls settings-tool-compaction-tool-row" v-for="row in toolRows" trackBy="name">
                    <span class="settings-integration-name">{{row.name}}</span>
                    <span class="settings-integration-detail">{{row.toolset || '—'}}</span>
                    <span class="settings-integration-controls">
                        <span class="ui-badge settings-tool-compaction-state" v-if="row.compacted">{{compactedLabel}}</span>
                        <span class="ui-badge settings-tool-compaction-state" v-else>{{nativeLabel}}</span>
                        <ui-switch :checked="row.compacted" :disabled="row.locked" :onLabel="onLabel" :offLabel="offLabel"
                            @changeAction="row.toggle"></ui-switch>
                    </span>
                </li>
            </ul>
            <p class="settings-integration-empty" v-if="!rows.length && !toolRows.length">{{emptyLabel}}</p>
        </div>
    </section>
    `
})
export class AgentConsoleSettingsToolCompactionCardComponent {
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

    get rows(): AgentConsoleSettingsToolCompactionRowView[] {
        return (this.state.settingsToolCompaction || []).map(row => ({
            ...row,
            toggle: () => {
                void this.state.settingsPageToolsetCompactAction?.(row.toolset, !row.compacted);
            }
        }));
    }

    get toolRows(): AgentConsoleSettingsToolCompactionToolRowView[] {
        return (this.state.settingsToolCompactionTools || []).map(row => ({
            ...row,
            toggle: () => {
                if (row.locked) return;
                void this.state.settingsPageToolCompactAction?.(row.name, !row.compacted);
            }
        }));
    }

    get title(): string {
        return this.label('agent.menu.settings.toolCompactionTitle', 'Tool schema compaction');
    }

    get hint(): string {
        return this.label(
            'agent.menu.settings.toolCompactionHint',
            'Deferred local toolsets whose input schemas stay out of model requests until activated via tool_search; MCP tools are compacted by default.'
        );
    }

    get emptyLabel(): string {
        return this.label('agent.menu.settings.toolCompactionEmpty', 'No deferred local toolsets are loaded.');
    }

    get compactedLabel(): string {
        return this.label('agent.menu.settings.toolCompactionCompacted', 'compact');
    }

    get nativeLabel(): string {
        return this.label('agent.menu.settings.toolCompactionNative', 'native');
    }

    get onLabel(): string {
        return this.label('agent.menu.settings.switchOn', 'ON');
    }

    get offLabel(): string {
        return this.label('agent.menu.settings.switchOff', 'OFF');
    }

    countLabel(count: number): string {
        return this.label('agent.menu.settings.toolCompactionCount', '{count} deferred', { count });
    }
}
