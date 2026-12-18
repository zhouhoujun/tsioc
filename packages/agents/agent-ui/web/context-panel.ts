import { Attribute, Component, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { IconDirective } from '@tsdi/components/ui/icon';
import { AGENT_WEB_CONFIG, type AgentWebConfig } from '../web-console/web-config';
import { AgentWebWorkspaceService } from '../web-console/workspace-service';
import { downloadAgentWebFile } from '../web-console/download';
import { createAgentWebTranslator, type AgentWebTranslator } from './web-i18n';
import { AgentWebContextChartComponent } from './context-panel-chart';
import {
    buildAgentWebContextView,
    formatContextPercent,
    formatContextTokens,
    type AgentWebContextAddedMode,
    type AgentWebContextView
} from './context-panel-model';

/**
 * Browser Context workbench view: prompt-budget summary, ECharts usage and
 * growth charts, and the session / setup-and-rules breakdown.
 */
@Component({
    selector: 'agent-web-context-panel',
    imports: [AgentWebContextChartComponent, IconDirective],
    template: `
    <section class="agent-web-context-panel" data-context-view="true" [attr.aria-label]="webText('context')">
        <header class="agent-web-context-head">
            <div class="agent-web-context-headline">
                <span class="agent-web-context-percent">{{usedPercentLabel}}</span>
                <span class="agent-web-context-sep" aria-hidden="true">·</span>
                <span class="agent-web-context-tokens">{{tokensLabel}}</span>
                <span class="agent-web-context-cache" v-if="cacheHitLabel">{{cacheHitLabel}}</span>
            </div>
            <div class="agent-web-context-tools">
                <button type="button" class="agent-web-context-raw-toggle" [class]="rawMode ? 'is-active' : ''"
                    :aria-pressed="rawMode ? 'true' : 'false'" @click="toggleRaw">{{webText('contextRaw')}}</button>
                <button type="button" class="agent-web-context-download" [attr.aria-label]="webText('contextDownload')"
                    [attr.title]="webText('contextDownload')" @click="download"><icon name="export" size="sm"></icon></button>
            </div>
        </header>
        <div class="agent-web-context-raw-body" v-if="rawMode"><pre>{{view.rawText}}</pre></div>
        <div class="agent-web-context-body" v-else>
            <div class="agent-web-context-used-block" v-if="view.hasData">
                <div class="agent-web-context-section-head">
                    <h3 class="agent-web-context-section-title">{{webText('contextUsed')}}</h3>
                    <span class="agent-web-context-estimated">{{webText('contextEstimated')}}</span>
                </div>
                <agent-web-context-chart class="agent-web-context-used-chart" :options="usedChartOptions" :ariaLabel="webText('contextUsed')"></agent-web-context-chart>
                <div class="agent-web-context-legend" v-if="view.categories.length">
                    <span class="agent-web-context-legend-item" v-for="cat in view.categories" trackBy="id">
                        <span class="agent-web-context-dot" :style="'background:' + cat.color"></span>
                        <span class="agent-web-context-legend-label">{{cat.label}}</span>
                        <span class="agent-web-context-legend-tokens">{{formatTokens(cat.tokens)}}</span>
                        <span class="agent-web-context-legend-value">{{formatPercent(cat.percent)}}</span>
                    </span>
                </div>
                <div class="agent-web-context-section-head">
                    <h3 class="agent-web-context-section-title">{{webText('contextAddedOverTime')}}</h3>
                    <div class="agent-web-context-modes" role="group" :aria-label="webText('contextAddedOverTime')">
                        <button type="button" v-for="mode in addedModes" trackBy="id" [class]="addedMode === mode.id ? 'is-active' : ''"
                            :aria-pressed="addedMode === mode.id ? 'true' : 'false'" @click="setAddedMode(mode.id)">{{mode.label}}</button>
                    </div>
                </div>
                <agent-web-context-chart class="agent-web-context-added-chart" :options="addedChartOptions" :ariaLabel="webText('contextAddedOverTime')"></agent-web-context-chart>
                <div class="agent-web-context-chart-meta">
                    <span>{{webText('contextPeak')}} +{{formatTokens(view.peakAdded)}}</span>
                    <span>#{{view.history.length}}</span>
                </div>
                <div class="agent-web-context-section" v-if="view.categories.length">
                    <div class="agent-web-context-section-head">
                        <h3 class="agent-web-context-section-title">{{webText('contextSession')}}</h3>
                        <span class="agent-web-context-section-total">{{formatTokens(view.usedTokens)}}</span>
                    </div>
                    <div class="agent-web-context-row" v-for="cat in view.categories" trackBy="id" [attr.data-context-category]="cat.id">
                        <span class="agent-web-context-row-icon" :style="'background:' + cat.color"></span>
                        <span class="agent-web-context-row-label">{{cat.label}}</span>
                        <span class="agent-web-context-row-track"><span class="agent-web-context-row-fill" :style="'width:' + cat.percent + '%;background:' + cat.color"></span></span>
                        <span class="agent-web-context-row-tokens">{{formatTokens(cat.tokens)}}</span>
                        <span class="agent-web-context-row-percent">{{formatPercent(cat.percent)}}</span>
                    </div>
                </div>
                <div class="agent-web-context-section" v-if="view.setupRows.length">
                    <div class="agent-web-context-section-head">
                        <h3 class="agent-web-context-section-title">{{webText('contextSetupRules')}}</h3>
                        <span class="agent-web-context-section-total">{{formatTokens(setupTotal)}}</span>
                    </div>
                    <div class="agent-web-context-row" v-for="row in view.setupRows" trackBy="id" [attr.data-context-setup]="row.id">
                        <span class="agent-web-context-row-icon is-setup"></span>
                        <span class="agent-web-context-row-label">{{row.label}}</span>
                        <span class="agent-web-context-row-track"><span class="agent-web-context-row-fill is-setup" :style="'width:' + row.percent + '%'"></span></span>
                        <span class="agent-web-context-row-tokens">{{formatTokens(row.tokens)}}</span>
                        <span class="agent-web-context-row-percent">{{formatPercent(row.percent)}}</span>
                    </div>
                </div>
            </div>
            <div class="agent-web-context-empty" v-else>{{webText('contextEmpty')}}</div>
        </div>
    </section>
    `
})
export class AgentWebContextPanelComponent implements OnInit {
    @Attribute() state?: any;
    @Attribute() workspacePath = '';

    rawMode = false;
    addedMode: AgentWebContextAddedMode = 'added';
    agentsDocText = '';
    private readonly translator: AgentWebTranslator;

    constructor(
        @Inject(AGENT_WEB_CONFIG) config: AgentWebConfig,
        private readonly workspaceService: AgentWebWorkspaceService
    ) {
        this.translator = createAgentWebTranslator(config.localeState || config.locale);
    }

    async onInit(): Promise<void> {
        const workspace = String(this.workspacePath || this.state?.workspace || '').trim();
        if (!workspace) {
            return;
        }
        const path = `${workspace.replace(/[\\/]+$/, '')}/AGENTS.md`;
        try {
            const file = await this.workspaceService.read(path);
            if (!file.binary && file.content) {
                this.agentsDocText = file.content;
            }
        } catch {
            this.agentsDocText = '';
        }
    }

    webText(key: string, params?: Record<string, unknown>): string {
        return this.translator.text(key, params);
    }

    get view(): AgentWebContextView {
        return buildAgentWebContextView(this.state, (key, fallback) => this.webText(key) || fallback, this.agentsDocText);
    }

    get formatTokens(): (value: number) => string {
        return formatContextTokens;
    }

    get formatPercent(): (value: number) => string {
        return formatContextPercent;
    }

    get usedPercentLabel(): string {
        return formatContextPercent(this.view.usedPercent);
    }

    get tokensLabel(): string {
        const view = this.view;
        return view.windowTokens > 0
            ? `${formatContextTokens(view.usedTokens)} / ${formatContextTokens(view.windowTokens)}`
            : formatContextTokens(view.usedTokens);
    }

    get cacheHitLabel(): string {
        const percent = this.view.cacheHitPercent;
        if (percent == null) {
            return '';
        }
        return `${this.webText('contextCacheHit')} ${String(Math.round(percent * 100) / 100).replace(/\\.0+$/, '')}%`;
    }

    get setupTotal(): number {
        return this.view.setupRows.reduce((sum, row) => sum + row.tokens, 0);
    }

    get addedModes(): Array<{ id: AgentWebContextAddedMode; label: string }> {
        return [
            { id: 'added', label: this.webText('contextAdded') },
            { id: 'total', label: this.webText('contextTotal') },
            { id: 'cache', label: this.webText('contextCache') }
        ];
    }

    get usedChartOptions(): any {
        const view = this.view;
        const rows: Array<{ name: string; value: number; color: string }> = [
            ...view.categories.map(item => ({ name: item.label, value: item.tokens, color: item.color })),
            ...view.setupRows.map(row => ({ name: row.label, value: row.tokens, color: '#6f7d8f' }))
        ].filter(row => row.value > 0);
        const total = rows.reduce((sum, row) => sum + row.value, 0) || 1;
        return {
            animation: false,
            grid: { left: 0, right: 0, top: 4, bottom: 4 },
            tooltip: {
                trigger: 'item',
                formatter: (params: any) => `${params?.seriesName || ''}: ${formatContextTokens(Number(params?.value || 0))}`
            },
            xAxis: { type: 'value', max: total, show: false },
            yAxis: { type: 'category', data: ['context'], show: false },
            series: rows.map(row => ({
                name: row.name,
                type: 'bar',
                stack: 'context',
                data: [row.value],
                barWidth: 26,
                itemStyle: { color: row.color, borderRadius: 2 }
            }))
        };
    }

    get addedChartOptions(): any {
        const view = this.view;
        const points = view.history;
        const mode = this.addedMode;
        const values = points.map(point => mode === 'total' ? point.total : mode === 'cache' ? point.cached : point.added);
        const color = mode === 'cache' ? '#7f9fc9' : mode === 'total' ? '#c49a5a' : '#7fb89a';
        return {
            animation: false,
            grid: { left: 2, right: 2, top: 8, bottom: 20 },
            tooltip: {
                trigger: 'axis',
                formatter: (params: any) => {
                    const entry = Array.isArray(params) ? params[0] : params;
                    const value = Number(entry?.value || 0);
                    return `${entry?.axisValue || ''}: ${formatContextTokens(value)}`;
                }
            },
            xAxis: {
                type: 'category',
                data: points.map(point => point.label),
                axisLine: { lineStyle: { color: '#343434' } },
                axisTick: { show: false },
                axisLabel: {
                    color: '#8a8a8a',
                    fontSize: 10,
                    interval: points.length > 6 ? Math.floor(points.length / 4) : 0
                }
            },
            yAxis: { type: 'value', show: false },
            series: [{
                type: 'bar',
                data: values,
                barMaxWidth: 10,
                itemStyle: { color, borderRadius: [2, 2, 0, 0] }
            }]
        };
    }

    toggleRaw(): void {
        this.rawMode = !this.rawMode;
    }

    setAddedMode(mode: AgentWebContextAddedMode): void {
        this.addedMode = mode;
    }

    download(): void {
        try {
            downloadAgentWebFile('context-report.json', this.view.rawText, 'application/json');
        } catch {
            // Downloads are unavailable in test or detached hosts.
        }
    }
}
