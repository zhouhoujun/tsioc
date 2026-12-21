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
import {
    buildAgentWebContextBreakdown,
    buildAgentWebContextStats,
    type AgentWebContextBreakdownSegment,
    type AgentWebContextStats
} from './context-panel-stats';
import {
    buildAgentWebContextRawMessages,
    buildAgentWebContextSystemPrompt,
    formatAgentWebRawMessageJson,
    type AgentWebContextRawMessageRow,
    type AgentWebContextSystemPrompt
} from './context-panel-messages';
import {
    buildAgentWebContextAddedChartOptions,
    buildAgentWebContextBreakdownChartOptions,
    buildAgentWebContextMapChartOptions,
    buildAgentWebContextUsedChartOptions
} from './context-panel-options';
import { resolveAgentWebContextTheme, type AgentWebContextTheme } from './context-panel-theme';
import { agentWebContextBreakdownIcon, agentWebContextCategoryIcon } from './context-panel-icons';

/**
 * Browser Context workbench view: prompt-budget summary, ECharts usage and
 * growth charts, and the latest opencode Session / Setup-and-rules ledger.
 */
@Component({
    selector: 'agent-web-context-panel',
    imports: [AgentWebContextChartComponent, IconDirective],
    styleUrls: ['./context-panel.scss'],
    template: `
    <section class="agent-web-context-panel" data-context-view="true" [attr.aria-label]="webText('context')"
        [attr.data-context-selected]="activeCategoryId || ''" [attr.data-context-selected-breakdown]="activeBreakdownId || ''">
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
        <div class="agent-web-context-raw-body" v-if="rawMode"><pre>{{rawText}}</pre></div>
        <div class="agent-web-context-body" v-else>
            <div class="agent-web-context-stats" data-context-stats="true">
                <div class="agent-web-context-stat" v-for="row in statRows" trackBy="id" [attr.data-context-stat]="row.id">
                    <span class="agent-web-context-stat-label">{{row.label}}</span>
                    <span class="agent-web-context-stat-value" [attr.title]="row.value">{{row.value}}</span>
                </div>
            </div>
            <div class="agent-web-context-section agent-web-context-system" data-context-system-prompt="true">
                <div class="agent-web-context-section-head">
                    <h3 class="agent-web-context-section-title">{{webText('contextSystemPrompt')}}</h3>
                    <span class="agent-web-context-estimated">{{webText('contextSystemPromptNote')}}</span>
                </div>
                <pre class="agent-web-context-system-body" v-if="systemPrompt">{{systemPrompt.text}}</pre>
                <div class="agent-web-context-empty" v-else>{{webText('contextSystemPromptEmpty')}}</div>
            </div>
            <div class="agent-web-context-used-block" v-if="view.hasData">
                <div class="agent-web-context-card agent-web-context-used-card">
                    <div class="agent-web-context-section-head">
                        <h3 class="agent-web-context-section-title">{{webText('contextUsed')}}</h3>
                        <span class="agent-web-context-estimated">{{webText('contextEstimated')}}</span>
                    </div>
                    <agent-web-context-chart class="agent-web-context-used-chart" :options="usedChartOptions" :ariaLabel="webText('contextUsed')" @selectAction="onChartSelect"></agent-web-context-chart>
                    <div class="agent-web-context-legend" v-if="legendRows.length">
                        <button type="button" class="agent-web-context-legend-item{{categoryClass(item.id)}}" v-for="item in legendRows" trackBy="id" @click="toggleCategory(item.id)">
                            <span class="agent-web-context-row-icon" :style="'color:' + item.color"><icon [name]="categoryIcon(item.id)" size="xs" aria-hidden="true"></icon></span>
                            <span class="agent-web-context-legend-label">{{item.label}}</span>
                            <span class="agent-web-context-legend-tokens">{{formatTokens(item.tokens)}}</span>
                            <span class="agent-web-context-legend-value">{{formatPercent(item.percent)}}</span>
                        </button>
                    </div>
                </div>
                <div class="agent-web-context-card agent-web-context-breakdown" data-context-breakdown="true" v-if="breakdownRows.length">
                    <div class="agent-web-context-section-head">
                        <h3 class="agent-web-context-section-title">{{webText('contextBreakdown')}}</h3>
                    </div>
                    <div class="agent-web-context-breakdown-grid">
                        <agent-web-context-chart class="agent-web-context-breakdown-chart" :options="breakdownChartOptions" :ariaLabel="webText('contextBreakdown')" @selectAction="onChartSelect"></agent-web-context-chart>
                        <div class="agent-web-context-breakdown-legend">
                            <button type="button" class="agent-web-context-breakdown-row{{breakdownClass(row.id)}}" v-for="row in breakdownRows" trackBy="id" @click="toggleBreakdown(row.id)">
                                <span class="agent-web-context-row-icon" :style="'color:' + row.color"><icon [name]="breakdownIcon(row.id)" size="xs" aria-hidden="true"></icon></span>
                                <span class="agent-web-context-legend-label">{{row.label}}</span>
                                <span class="agent-web-context-legend-tokens">{{formatTokens(row.tokens)}}</span>
                                <span class="agent-web-context-legend-value">{{formatPercent(row.percent)}}</span>
                            </button>
                        </div>
                    </div>
                    <span class="agent-web-context-breakdown-note">{{webText('contextBreakdownNote')}}</span>
                </div>
                <div class="agent-web-context-section agent-web-context-map" data-context-map="true" v-if="legendRows.length">
                    <div class="agent-web-context-section-head">
                        <h3 class="agent-web-context-section-title">{{webText('contextMap')}}</h3>
                        <span class="agent-web-context-estimated">{{webText('contextMapNote')}}</span>
                    </div>
                    <agent-web-context-chart class="agent-web-context-map-chart" :options="mapChartOptions" :ariaLabel="webText('contextMap')" @selectAction="onChartSelect"></agent-web-context-chart>
                </div>
                <div class="agent-web-context-card agent-web-context-temporal-card">
                    <div class="agent-web-context-section-head">
                        <h3 class="agent-web-context-section-title">{{temporalTitle}}</h3>
                        <div class="agent-web-context-modes" role="group" :aria-label="temporalTitle">
                            <button type="button" v-for="mode in addedModes" trackBy="id" class="{{addedMode === mode.id ? 'is-active' : ''}}"
                                :aria-pressed="addedMode === mode.id ? 'true' : 'false'" @click="setAddedMode(mode.id)">{{mode.label}}</button>
                        </div>
                    </div>
                    <agent-web-context-chart class="agent-web-context-added-chart" :options="addedChartOptions" :ariaLabel="temporalTitle" @selectAction="onChartSelect"></agent-web-context-chart>
                    <div class="agent-web-context-chart-meta">
                        <span class="agent-web-context-chart-meta-left">{{chartMetaLeft}}</span>
                        <span class="agent-web-context-chart-meta-mid">{{chartMetaMiddle}}</span>
                        <span class="agent-web-context-chart-meta-right">{{chartMetaRight}}</span>
                    </div>
                </div>
                <div class="agent-web-context-section" v-if="view.categories.length">
                    <div class="agent-web-context-section-head">
                        <h3 class="agent-web-context-section-title">{{webText('contextSession')}}</h3>
                        <span class="agent-web-context-section-total">{{formatTokens(sessionTotal)}}</span>
                    </div>
                    <button type="button" class="agent-web-context-row{{categoryClass(cat.id)}}" v-for="cat in view.categories" trackBy="id" [attr.data-context-category]="cat.id" @click="toggleCategory(cat.id)">
                        <span class="agent-web-context-row-icon" :style="'color:' + cat.color"><icon [name]="categoryIcon(cat.id)" size="xs" aria-hidden="true"></icon></span>
                        <span class="agent-web-context-row-label">{{cat.label}}</span>
                        <span class="agent-web-context-row-track"><span class="agent-web-context-row-fill" :style="'width:' + cat.percent + '%;background:' + cat.color"></span></span>
                        <span class="agent-web-context-row-tokens">{{formatTokens(cat.tokens)}}</span>
                        <span class="agent-web-context-row-percent">{{formatPercent(cat.percent)}}</span>
                    </button>
                </div>
                <div class="agent-web-context-section" v-if="view.setupRows.length">
                    <div class="agent-web-context-section-head">
                        <h3 class="agent-web-context-section-title">{{webText('contextSetupRules')}}</h3>
                        <span class="agent-web-context-section-total">{{formatTokens(setupTotal)}}</span>
                    </div>
                    <button type="button" class="agent-web-context-row{{categoryClass(row.id)}}" v-for="row in view.setupRows" trackBy="id" [attr.data-context-setup]="row.id" @click="toggleCategory(row.id)">
                        <span class="agent-web-context-row-icon" :style="'color:' + row.color"><icon [name]="categoryIcon(row.id)" size="xs" aria-hidden="true"></icon></span>
                        <span class="agent-web-context-row-label">{{row.label}}</span>
                        <span class="agent-web-context-row-track"><span class="agent-web-context-row-fill is-setup" :style="'width:' + row.percent + '%;background:' + row.color"></span></span>
                        <span class="agent-web-context-row-tokens">{{formatTokens(row.tokens)}}</span>
                        <span class="agent-web-context-row-percent">{{formatPercent(row.percent)}}</span>
                    </button>
                </div>
            </div>
            <div class="agent-web-context-empty" v-else>{{webText('contextEmpty')}}</div>
            <div class="agent-web-context-section agent-web-context-raw-messages" data-context-raw-messages="true" v-if="rawMessages.length">
                <div class="agent-web-context-section-head">
                    <h3 class="agent-web-context-section-title">{{webText('contextRawMessages')}}</h3>
                    <span class="agent-web-context-section-total">{{rawMessages.length}}</span>
                </div>
                <div class="agent-web-context-raw-list">
                    <div class="agent-web-context-raw-message" v-for="row in rawMessages" trackBy="key" [attr.data-context-raw-message]="row.kind">
                        <button type="button" class="agent-web-context-raw-row" [attr.aria-expanded]="isRawExpanded(row.key)" @click="toggleRawMessage(row.key)">
                            <span class="agent-web-context-raw-kind">{{row.kind}}</span>
                            <span class="agent-web-context-raw-id" v-if="row.id">• {{row.id}}</span>
                            <span class="agent-web-context-raw-time">{{formatTime(row.createdAt)}}</span>
                            <span class="agent-web-context-raw-chevron" aria-hidden="true">{{isRawExpanded(row.key) ? '▾' : '▸'}}</span>
                        </button>
                        <pre class="agent-web-context-raw-message-body" v-if="isRawExpanded(row.key)">{{rawMessageJson(row)}}</pre>
                    </div>
                </div>
            </div>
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
    agentsGlobalText = '';
    expandedRawMessages: Record<string, boolean> = {};
    selectedCategoryId: string | null = null;
    selectedBreakdownId: string | null = null;
    selectedSessionId = '';
    categoryIcon = agentWebContextCategoryIcon;
    breakdownIcon = agentWebContextBreakdownIcon;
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

    get chartTheme(): AgentWebContextTheme {
        const themeName = String(this.state?.theme || '');
        const doc = (globalThis as { document?: Document }).document || null;
        return resolveAgentWebContextTheme({ themeName, document: doc });
    }

    private get currentSessionKey(): string {
        return String(this.state?.sessionId || '');
    }

    get activeCategoryId(): string | null {
        return this.selectedSessionId === this.currentSessionKey ? this.selectedCategoryId : null;
    }

    get activeBreakdownId(): string | null {
        return this.selectedSessionId === this.currentSessionKey ? this.selectedBreakdownId : null;
    }

    categoryClass(id: string): string {
        const selected = this.activeCategoryId;
        if (!selected) return '';
        return selected === id ? ' is-selected' : ' is-dimmed';
    }

    breakdownClass(id: string): string {
        const selected = this.activeBreakdownId;
        if (!selected) return '';
        return selected === id ? ' is-selected' : ' is-dimmed';
    }

    toggleCategory(id: string): void {
        if (!id) return;
        const sessionKey = this.currentSessionKey;
        const current = sessionKey === this.selectedSessionId ? this.selectedCategoryId : null;
        this.selectedSessionId = sessionKey;
        this.selectedBreakdownId = null;
        this.selectedCategoryId = current === id ? null : id;
    }

    toggleBreakdown(id: string): void {
        if (!id) return;
        const sessionKey = this.currentSessionKey;
        const current = sessionKey === this.selectedSessionId ? this.selectedBreakdownId : null;
        this.selectedSessionId = sessionKey;
        this.selectedCategoryId = null;
        this.selectedBreakdownId = current === id ? null : id;
    }

    onChartSelect(id: string): void {
        if (!id) return;
        if (id === 'system' || id === 'user' || id === 'assistant' || id === 'tool' || id === 'other') {
            this.toggleBreakdown(id);
            return;
        }
        this.toggleCategory(id);
    }

    get view(): AgentWebContextView {
        return buildAgentWebContextView(
            this.state,
            (key, fallback) => this.webText(key) || fallback,
            this.agentsDocText,
            this.agentsGlobalText,
            { categoryColors: this.chartTheme.categoryColors }
        );
    }

    get contextStats(): AgentWebContextStats {
        return buildAgentWebContextStats(this.state, this.view);
    }

    get systemPrompt(): AgentWebContextSystemPrompt | null {
        return buildAgentWebContextSystemPrompt(this.state);
    }

    get rawMessages(): AgentWebContextRawMessageRow[] {
        return buildAgentWebContextRawMessages(this.state);
    }

    isRawExpanded(key: string): boolean {
        return this.expandedRawMessages[key] === true;
    }

    toggleRawMessage(key: string): void {
        this.expandedRawMessages = {
            ...this.expandedRawMessages,
            [key]: !this.expandedRawMessages[key]
        };
    }

    rawMessageJson(row: AgentWebContextRawMessageRow): string {
        return formatAgentWebRawMessageJson(row.message);
    }

    formatTime(value: number | null): string {
        return this.formatStatTime(value);
    }

    private get numberLocale(): string {
        return this.translator.locale === 'zh-CN' ? 'zh-CN' : 'en-US';
    }

    private formatStatNumber(value: number | null): string {
        if (value == null || !Number.isFinite(value)) {
            return '—';
        }
        try {
            return new Intl.NumberFormat(this.numberLocale).format(value);
        } catch {
            return String(value);
        }
    }

    private formatStatPercent(value: number | null): string {
        if (value == null || !Number.isFinite(value)) {
            return '—';
        }
        try {
            return `${new Intl.NumberFormat(this.numberLocale, { maximumFractionDigits: 1 }).format(value)}%`;
        } catch {
            return `${value}%`;
        }
    }

    private formatStatCurrency(value: number): string {
        try {
            return new Intl.NumberFormat(this.numberLocale, { style: 'currency', currency: 'USD' }).format(value);
        } catch {
            return `$${value.toFixed(2)}`;
        }
    }

    private formatStatTime(value: number | null): string {
        if (!value || !Number.isFinite(value)) {
            return '—';
        }
        try {
            return new Intl.DateTimeFormat(this.numberLocale, {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: 'numeric'
            }).format(value);
        } catch {
            return new Date(value).toLocaleString();
        }
    }

    get statRows(): Array<{ id: string; label: string; value: string }> {
        const stats = this.contextStats;
        const cache = stats.cacheReadTokens == null && stats.cacheWriteTokens == null
            ? '—'
            : `${this.formatStatNumber(stats.cacheReadTokens ?? 0)} / ${this.formatStatNumber(stats.cacheWriteTokens ?? 0)}`;
        return [
            { id: 'session', label: this.webText('contextStatSession'), value: stats.session || '—' },
            { id: 'messages', label: this.webText('contextStatMessages'), value: this.formatStatNumber(stats.messageCount) },
            { id: 'provider', label: this.webText('contextStatProvider'), value: stats.provider || '—' },
            { id: 'model', label: this.webText('contextStatModel'), value: stats.model || '—' },
            { id: 'limit', label: this.webText('contextStatLimit'), value: this.formatStatNumber(stats.limit) },
            { id: 'total-tokens', label: this.webText('contextStatTotalTokens'), value: this.formatStatNumber(stats.totalTokens) },
            { id: 'usage', label: this.webText('contextStatUsage'), value: this.formatStatPercent(stats.usage) },
            { id: 'input-tokens', label: this.webText('contextStatInputTokens'), value: this.formatStatNumber(stats.inputTokens) },
            { id: 'output-tokens', label: this.webText('contextStatOutputTokens'), value: this.formatStatNumber(stats.outputTokens) },
            { id: 'reasoning-tokens', label: this.webText('contextStatReasoningTokens'), value: this.formatStatNumber(stats.reasoningTokens) },
            { id: 'cache-tokens', label: this.webText('contextStatCacheTokens'), value: cache },
            { id: 'user-messages', label: this.webText('contextStatUserMessages'), value: this.formatStatNumber(stats.userMessages) },
            { id: 'assistant-messages', label: this.webText('contextStatAssistantMessages'), value: this.formatStatNumber(stats.assistantMessages) },
            { id: 'total-cost', label: this.webText('contextStatTotalCost'), value: stats.totalCost == null ? '—' : this.formatStatCurrency(stats.totalCost) },
            { id: 'session-created', label: this.webText('contextStatSessionCreated'), value: this.formatStatTime(stats.sessionCreated) },
            { id: 'last-activity', label: this.webText('contextStatLastActivity'), value: this.formatStatTime(stats.lastActivity) }
        ];
    }

    get breakdownRows(): AgentWebContextBreakdownSegment[] {
        const theme = this.chartTheme;
        return buildAgentWebContextBreakdown(
            this.state,
            this.view,
            (key, fallback) => this.webText(key) || fallback,
            { breakdownColors: theme.breakdownColors }
        );
    }

    get breakdownChartOptions(): any {
        return buildAgentWebContextBreakdownChartOptions(this.breakdownRows, {
            theme: this.chartTheme,
            selectedId: this.activeBreakdownId
        });
    }

    get mapChartOptions(): any {
        return buildAgentWebContextMapChartOptions(this.legendRows, {
            theme: this.chartTheme,
            selectedId: this.activeCategoryId
        });
    }

    get categoryLabels(): Record<string, string> {
        const labels: Record<string, string> = {};
        for (const row of this.view.categories) labels[row.id] = row.label;
        for (const row of this.view.setupRows) labels[row.id] = row.label;
        return labels;
    }

    get rawReport(): Record<string, any> {
        const stats = this.contextStats;
        return {
            ...this.view.raw,
            systemPrompt: this.systemPrompt?.text ?? null,
            stats: {
                session: stats.session,
                messages: stats.messageCount,
                provider: stats.provider,
                model: stats.model,
                limit: stats.limit,
                totalTokens: stats.totalTokens,
                usage: stats.usage,
                inputTokens: stats.inputTokens,
                outputTokens: stats.outputTokens,
                reasoningTokens: stats.reasoningTokens,
                cacheReadTokens: stats.cacheReadTokens,
                cacheWriteTokens: stats.cacheWriteTokens,
                userMessages: stats.userMessages,
                assistantMessages: stats.assistantMessages,
                totalCost: stats.totalCost,
                sessionCreated: stats.sessionCreated,
                lastActivity: stats.lastActivity
            },
            breakdown: this.breakdownRows.map(row => ({
                id: row.id,
                tokens: row.tokens,
                percent: row.percent
            }))
        };
    }

    get rawText(): string {
        return JSON.stringify(this.rawReport, null, 2);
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
        return `${this.webText('contextCacheHit')} ${String(Math.round(percent * 100) / 100).replace(/\.0+$/, '')}%`;
    }

    get legendRows(): Array<{ id: string; label: string; tokens: number; percent: number; color: string }> {
        const view = this.view;
        return [
            ...view.categories.map(item => ({ id: item.id, label: item.label, tokens: item.tokens, percent: item.percent, color: item.color })),
            ...view.setupRows.map(row => ({ id: row.id, label: row.label, tokens: row.tokens, percent: row.percent, color: row.color }))
        ].filter(item => item.tokens > 0);
    }

    get sessionTotal(): number {
        return this.view.categories.reduce((sum, row) => sum + row.tokens, 0);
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

    get temporalTitle(): string {
        if (this.addedMode === 'total') {
            return this.webText('contextCumulative');
        }
        if (this.addedMode === 'cache') {
            return this.webText('contextCacheHitRate');
        }
        return this.webText('contextAddedOverTime');
    }

    get chartMetaLeft(): string {
        const points = this.view.history;
        if (!points.length) {
            return '';
        }
        if (this.addedMode === 'cache') {
            return '0–100%';
        }
        return `#${points[0].index} · ${formatContextTokens(points[0].total)}`;
    }

    get chartMetaMiddle(): string {
        const view = this.view;
        if (!view.history.length) {
            return '';
        }
        if (this.addedMode === 'cache') {
            const pct = view.cacheHitPercent == null ? '0%' : `${String(Math.round(view.cacheHitPercent * 100) / 100).replace(/\.0+$/, '')}%`;
            return view.cacheMissCount > 0 ? `${pct} · ${this.webText('contextMisses', { count: view.cacheMissCount })}` : pct;
        }
        if (this.addedMode === 'total') {
            return '';
        }
        return `${this.webText('contextPeak')} +${formatContextTokens(view.peakAdded)}`;
    }

    get chartMetaRight(): string {
        const points = this.view.history;
        if (!points.length) {
            return '';
        }
        const last = points[points.length - 1];
        if (this.addedMode === 'cache') {
            const pct = last.cachePct == null ? '0%' : `${String(Math.round(last.cachePct * 100) / 100).replace(/\.0+$/, '')}%`;
            return this.webText('contextLastCache', { percent: pct });
        }
        return `#${last.index} · ${formatContextTokens(last.total)}`;
    }

    get usedChartOptions(): any {
        return buildAgentWebContextUsedChartOptions(
            this.view,
            this.legendRows.map(row => ({ id: row.id, name: row.label, value: row.tokens, color: row.color })),
            { theme: this.chartTheme, selectedId: this.activeCategoryId }
        );
    }

    get addedChartOptions(): any {
        return buildAgentWebContextAddedChartOptions(this.view, this.addedMode, {
            theme: this.chartTheme,
            selectedId: this.activeCategoryId,
            categoryLabels: this.categoryLabels
        });
    }

    toggleRaw(): void {
        this.rawMode = !this.rawMode;
    }

    setAddedMode(mode: AgentWebContextAddedMode): void {
        this.addedMode = mode;
    }

    download(): void {
        try {
            downloadAgentWebFile('context-report.json', this.rawText, 'application/json');
        } catch {
            // Downloads are unavailable in test or detached hosts.
        }
    }
}
