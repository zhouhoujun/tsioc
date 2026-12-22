import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { Component } from '@tsdi/components';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { AgentWebContextPanelComponent } from '../web/context-panel';
import { buildAgentWebContextView, formatContextPercent, formatContextTokens } from '../web/context-panel-model';
import { buildAgentWebContextBreakdown, buildAgentWebContextStats } from '../web/context-panel-stats';
import { buildAgentWebContextRawMessages, buildAgentWebContextSystemPrompt, formatAgentWebRawMessageJson } from '../web/context-panel-messages';
import { buildAgentWebContextAddedChartOptions, buildAgentWebContextBreakdownChartOptions, buildAgentWebContextMapChartOptions, buildAgentWebContextUsedChartOptions } from '../web/context-panel-options';
import { resolveAgentWebContextTheme } from '../web/context-panel-theme';
import { createAgentWebTranslator } from '../web/web-i18n';
import { AgentWebWorkspaceService } from '../web-console/workspace-service';
import { AGENT_WEB_CONFIG } from '../web-console/web-config';

const DOM_GLOBAL_KEYS = [
    'window', 'document', 'navigator', 'MutationObserver', 'getComputedStyle',
    'HTMLElement', 'Element', 'Node', 'Text', 'Event', 'MouseEvent'
];

function installDomGlobals(dom: any): () => void {
    const saved: Array<[string, PropertyDescriptor | undefined]> = [];
    for (const key of DOM_GLOBAL_KEYS) {
        const value = key === 'window' ? dom.window : dom.window[key];
        if (value === undefined) continue;
        saved.push([key, Object.getOwnPropertyDescriptor(globalThis, key)]);
        try {
            Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
        } catch {
            (globalThis as any)[key] = value;
        }
    }
    return () => {
        for (const [key, descriptor] of saved) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else delete (globalThis as any)[key];
        }
    };
}

function sampleState(): any {
    return {
        sessionId: 'session-one',
        provider: 'openai',
        model: 'gpt-4.1',
        modelContextWindow: 4000,
        sessions: [{ id: 'session-one', current: true, title: 'Context audit', createdAt: 1700000000000 }],
        tools: [{ name: 'terminal' }, { name: 'read_file' }],
        toolSchemaReport: { estimatedTokens: 200, count: 2, chars: 800, total: 2 },
        messages: [
            { id: 'u1', role: 'user', content: 'u'.repeat(400), createdAt: 1 },
            {
                id: 'a1',
                role: 'assistant',
                content: 'a'.repeat(800),
                createdAt: 2,
                metadata: {
                    provider: 'openai',
                    model: 'gpt-4.1',
                    reasoningContent: 't'.repeat(400),
                    toolCalls: [{ id: 'c1', name: 'terminal', input: { command: 'ls' } }],
                    usage: { promptTokens: 1000, completionTokens: 100, totalTokens: 1100, cachedPromptTokens: 900 }
                }
            },
            { id: 't1', role: 'tool', name: 'terminal', content: 'o'.repeat(1200), createdAt: 3 },
            { id: 't2', role: 'tool', name: 'read_file', content: 'f'.repeat(800), createdAt: 4 },
            { id: 'm1', role: 'user', content: '', parts: [{ type: 'image', imageUrl: 'data:image/png;base64,AA' }], createdAt: 5 },
            { id: 'sys-1', role: 'system', content: '  You are a careful coding agent.  ', createdAt: 6 }
        ]
    };
}

@Component({
    selector: 'context-panel-test-host',
    imports: [AgentWebContextPanelComponent],
    template: `<agent-web-context-panel :state="state" workspacePath="/ws"></agent-web-context-panel>`
})
class ContextPanelTestHost {
    state = sampleState();
}

@Suite('web context panel')
export class WebContextPanelTest {
    @Test('projects token usage, cache hit, setup rows and growth history')
    contextModel() {
        const view = buildAgentWebContextView(sampleState(), (key, fallback) => fallback, '# Project rules\n'.repeat(20));
        expect(view.usedTokens).toEqual(1000);
        expect(view.windowTokens).toEqual(4000);
        expect(view.usedPercent).toEqual(25);
        expect(view.cacheHitPercent).toEqual(90);
        expect(view.cacheTokens).toEqual(900);
        expect(view.cacheReadTokens).toEqual(900);
        expect(view.cacheFreshTokens).toEqual(100);
        expect(view.cacheWriteTokens).toEqual(0);
        expect(view.cacheStepCount).toEqual(1);
        expect(view.cacheMissCount).toEqual(0);
        expect(view.cacheLow).toEqual(false);
        expect(view.coldStart).toEqual(false);
        expect(view.lastCachePct).toEqual(90);
        expect(view.compacted).toEqual(false);
        expect(view.overLimit).toEqual(false);
        expect(view.estimated).toEqual(false);
        expect(view.hasData).toEqual(true);
        expect(view.reconcile.kind).toEqual('mismatch');
        const ids = view.categories.map(category => category.id);
        expect(ids).toContain('shell');
        expect(ids).toContain('reasoning');
        expect(ids).toContain('files');
        expect(ids).toContain('media');
        expect(ids).toContain('chat');
        const shellCategory = view.categories.find(category => category.id === 'shell');
        expect(shellCategory?.count).toEqual(2);
        expect(shellCategory?.items.length).toEqual(2);
        expect(shellCategory?.items[0].label).toContain('terminal');
        const setup = view.setupRows.map(row => row.id);
        expect(setup).toContain('cm_catalog');
        expect(setup).toContain('agents_local');
        expect(view.history.length).toEqual(1);
        expect(view.history[0].total).toEqual(1000);
        expect(view.history[0].cached).toEqual(900);
        expect(view.peakAdded).toEqual(1000);
        const raw = JSON.parse(view.rawText);
        expect(raw.usedTokens).toEqual(1000);
        expect(raw.estimated).toEqual(false);
        expect(raw.reconcile.kind).toEqual('mismatch');
        expect(raw.steps.length).toEqual(1);
        expect(raw.categories.find((item: any) => item.id === 'shell').items.length).toEqual(2);
        expect(formatContextTokens(1200)).toEqual('1.2k');
        expect(formatContextTokens(1050000)).toEqual('1.05M');
        expect(formatContextPercent(0.04)).toEqual('<0.1%');
        expect(formatContextPercent(25)).toEqual('25%');
    }

    @Test('falls back to estimated totals when the provider reported no prompt usage')
    modelFallback() {
        const state = { messages: [{ role: 'user', content: 'x'.repeat(400) }], modelContextWindow: 0 };
        const view = buildAgentWebContextView(state, (_key, fallback) => fallback);
        expect(view.usedTokens).toBeGreaterThan(0);
        expect(view.usedPercent).toEqual(0);
        expect(view.cacheHitPercent).toEqual(null);
        expect(view.categories.map(category => category.id)).toEqual(['chat']);
    }

    @Test('uses the latest measured prompt after compaction and exposes reconciliation')
    compactionReconcile() {
        const state = {
            modelContextWindow: 1000,
            messages: [
                { role: 'user', content: 'x'.repeat(4000), createdAt: 1 },
                { role: 'system', content: '[Context Summary] compacted history', metadata: { compactionSummary: true }, createdAt: 2 },
                { role: 'assistant', content: 'a'.repeat(400), metadata: { usage: { promptTokens: 250 } }, createdAt: 3 }
            ]
        };
        const view = buildAgentWebContextView(state, (_key, fallback) => fallback);
        expect(view.compacted).toEqual(true);
        expect(view.usedTokens).toEqual(250);
        expect(view.usedPercent).toEqual(25);
        expect(view.categories.map(category => category.id)).toContain('compaction');
        expect(view.categories.find(category => category.id === 'chat')?.tokens).toEqual(100);
        expect(view.reconcile.kind).toEqual('under');
        expect(view.unattributedTokens).toEqual(141);
        expect(view.setupRows.find(row => row.id === 'unattributed')?.tokens).toEqual(141);
        expect(view.history.length).toEqual(1);
        expect(view.history[0].total).toEqual(250);
    }

    @Test('reconciles tolerance/drift and exposes cache warnings and over-limit state')
    reconcileAndCacheWarnings() {
        const label = (_key: string, fallback: string) => fallback;
        const tolerance = buildAgentWebContextView({
            messages: [{ role: 'assistant', content: 'a'.repeat(420), metadata: { usage: { promptTokens: 102 } } }]
        }, label);
        expect(tolerance.reconcile.kind).toEqual('tolerance');
        expect(tolerance.categories.find(category => category.id === 'chat')?.tokens).toEqual(102);
        const drift = buildAgentWebContextView({
            messages: [{ role: 'assistant', content: 'a'.repeat(480), metadata: { usage: { promptTokens: 105 } } }]
        }, label);
        expect(drift.reconcile.kind).toEqual('drift');
        expect(drift.categories.find(category => category.id === 'chat')?.tokens).toEqual(105);
        const mismatch = buildAgentWebContextView({
            messages: [{ role: 'assistant', content: 'a'.repeat(600), metadata: { usage: { promptTokens: 100 } } }]
        }, label);
        expect(mismatch.reconcile.kind).toEqual('mismatch');
        expect(mismatch.reconcile.overPct).toEqual(50);
        expect(mismatch.categories.find(category => category.id === 'chat')?.tokens).toEqual(150);

        const cache = buildAgentWebContextView({
            modelContextWindow: 100,
            messages: [
                { role: 'assistant', content: 'a', metadata: { usage: { promptTokens: 100, cachedPromptTokens: 0 } } },
                { role: 'assistant', content: 'b', metadata: { usage: { promptTokens: 110, cachedPromptTokens: 0 } } },
                { role: 'assistant', content: 'c', metadata: { usage: { promptTokens: 120, cachedPromptTokens: 0 } } }
            ]
        }, label);
        expect(cache.cacheStepCount).toEqual(3);
        expect(cache.cacheHitPercent).toEqual(0);
        expect(cache.cacheLow).toEqual(true);
        expect(cache.coldStart).toEqual(true);
        expect(cache.overLimit).toEqual(true);
        expect(cache.usedPercent).toEqual(120);
    }

    @Test('exposes bucket drilldown items with show-more state')
    drilldownItems() {
        const state = {
            messages: Array.from({ length: 10 }, (_, index) => ({
                role: 'user',
                content: `message-${index}-${'x'.repeat(40)}`
            }))
        };
        const component = new AgentWebContextPanelComponent(
            { locale: 'en', localeState: { locale: 'en' } } as any,
            { read: async () => ({ binary: true }) } as any
        );
        component.state = state;
        const chat = component.view.categories.find(category => category.id === 'chat')!;
        expect(chat.count).toEqual(10);
        expect(chat.items.length).toEqual(10);
        component.toggleCategory('chat');
        expect(component.isBucketExpanded(chat)).toEqual(true);
        expect(component.visibleBucketItems(chat).length).toEqual(8);
        expect(component.hiddenBucketItemCount(chat)).toEqual(2);
        component.showAllBucketItems('chat');
        expect(component.visibleBucketItems(chat).length).toEqual(10);
        expect(component.hiddenBucketItemCount(chat)).toEqual(0);
    }

    @Test('projects opencode-style context stats and a reconciling role breakdown')
    opencodeStats() {
        const state = sampleState();
        const view = buildAgentWebContextView(state, (_key, fallback) => fallback);
        const stats = buildAgentWebContextStats(state, view);
        expect(stats.session).toEqual('Context audit');
        expect(stats.messageCount).toEqual(6);
        expect(stats.userMessages).toEqual(2);
        expect(stats.assistantMessages).toEqual(1);
        expect(stats.provider).toEqual('openai');
        expect(stats.model).toEqual('gpt-4.1');
        expect(stats.limit).toEqual(4000);
        expect(stats.usage).toEqual(25);
        expect(stats.totalTokens).toEqual(1100);
        expect(stats.inputTokens).toEqual(1000);
        expect(stats.outputTokens).toEqual(100);
        expect(stats.reasoningTokens).toEqual(null);
        expect(stats.cacheReadTokens).toEqual(900);
        expect(stats.cacheWriteTokens).toEqual(null);
        expect(stats.totalCost).toEqual(null);
        expect(stats.sessionCreated).toEqual(1700000000000);
        expect(stats.lastActivity).toEqual(2);

        const zh = createAgentWebTranslator('zh-CN');
        expect(zh.text('contextStatLimit')).toEqual('上下文限制');
        expect(zh.text('contextStatCacheTokens')).toEqual('缓存 token（读/写）');
        expect(zh.text('contextBreakdown')).toEqual('上下文拆分');
        expect(zh.text('contextBreakdownTool')).toEqual('工具调用');

        const breakdown = buildAgentWebContextBreakdown(
            state,
            view,
            (key, fallback) => createAgentWebTranslator('en').text(key) || fallback
        );
        const total = breakdown.reduce((sum, row) => sum + row.tokens, 0);
        expect(total).toEqual(view.usedTokens);
        const ids = breakdown.map(row => row.id);
        expect(ids).toContain('system');
        expect(ids).toContain('user');
        expect(ids).toContain('assistant');
        expect(ids).toContain('tool');
        expect(breakdown.find(row => row.id === 'user')?.label).toEqual('User');
        expect(breakdown.find(row => row.id === 'tool')?.label).toEqual('Tool Calls');
        const fallbackState = { ...state, messages: [] };
        const fallbackView = buildAgentWebContextView(fallbackState, (_key, fallback) => fallback);
        const fallbackBreakdown = buildAgentWebContextBreakdown(fallbackState, fallbackView, (_key, fallback) => fallback);
        expect(fallbackBreakdown.reduce((sum, row) => sum + row.tokens, 0)).toEqual(fallbackView.usedTokens);
    }

    @Test('projects the latest system-role message and collapsible raw message rows')
    messagesProjection() {
        const state = sampleState();
        const prompt = buildAgentWebContextSystemPrompt(state);
        expect(prompt?.text).toEqual('You are a careful coding agent.');
        expect(prompt?.id).toEqual('sys-1');
        expect(prompt?.createdAt).toEqual(6);
        expect(buildAgentWebContextSystemPrompt({ messages: [{ role: 'system', content: '   ' }] })).toEqual(null);
        const empty = { messages: [{ id: 'u1', role: 'user', content: 'hello', createdAt: 10 }] };
        expect(buildAgentWebContextSystemPrompt(empty)).toEqual(null);
        const rows = buildAgentWebContextRawMessages(state);
        expect(rows.length).toEqual(6);
        expect(rows[0].kind).toEqual('user');
        expect(rows[0].createdAt).toEqual(1);
        expect(rows[5].kind).toEqual('system');
        expect(rows[5].id).toEqual('sys-1');
        expect(formatAgentWebRawMessageJson(rows[5].message)).toContain('"role": "system"');
        expect(formatAgentWebRawMessageJson(rows[5].message)).toContain('"id": "sys-1"');
        const duplicateIds = buildAgentWebContextRawMessages({
            messages: [
                { id: 'dup', role: 'user', content: 'a' },
                { id: 'dup', role: 'user', content: 'b' },
                { role: 'assistant', content: 'c' }
            ]
        });
        expect(new Set(duplicateIds.map(row => row.key)).size).toEqual(3);
        expect(duplicateIds[2].kind).toEqual('assistant');
    }

    @Test('builds the proportional context map and the 85% auto-compact threshold marker')
    chartOptions() {
        const state = sampleState();
        const view = buildAgentWebContextView(state, (_key, fallback) => fallback);
        const rows = [
            ...view.categories.map(item => ({ id: item.id, label: item.label, tokens: item.tokens, color: item.color })),
            ...view.setupRows.map(row => ({ id: row.id, label: row.label, tokens: row.tokens, color: row.color }))
        ];
        const theme = resolveAgentWebContextTheme({ themeName: 'dark' });
        const used = buildAgentWebContextUsedChartOptions(view, rows.map(row => ({ id: row.id, name: row.label, value: row.tokens, color: row.color })), { theme, selectedId: 'shell' });
        expect(used.xAxis.max).toEqual(4000);
        expect(used.series[0].markLine.data[0].xAxis).toEqual(3400);
        expect(used.series[0].markLine.label.formatter).toEqual('85%');
        expect(used.tooltip.appendTo).toEqual('body');
        expect(used.tooltip.confine).toEqual(false);
        expect(used.tooltip.className).toEqual('agent-web-context-tooltip');
        const shellSeries = used.series.find((item: any) => item.name === 'Shell');
        const filesSeries = used.series.find((item: any) => item.name === 'Files');
        expect(shellSeries.data[0].categoryId).toEqual('shell');
        expect(shellSeries.itemStyle.opacity).toEqual(1);
        expect(filesSeries.itemStyle.opacity).toBeLessThan(0.5);
        const map = buildAgentWebContextMapChartOptions(rows, { theme, selectedId: 'shell' });
        expect(map.series[0].type).toEqual('treemap');
        expect(map.series[0].breadcrumb.show).toEqual(false);
        expect(map.series[0].data.length).toEqual(rows.length);
        expect(map.series[0].data.map((item: any) => item.name)).toContain('Shell');
        expect(map.series[0].data.find((item: any) => item.categoryId === 'shell').itemStyle.opacity).toEqual(1);
        expect(map.series[0].data.find((item: any) => item.categoryId === 'files').itemStyle.opacity).toBeLessThan(0.5);
        expect(map.tooltip.appendTo).toEqual('body');
        const breakdown = buildAgentWebContextBreakdown(state, view, (_key, fallback) => fallback);
        const pie = buildAgentWebContextBreakdownChartOptions(breakdown, { theme, selectedId: 'user' });
        expect(pie.series[0].type).toEqual('pie');
        expect(pie.series[0].data.find((item: any) => item.categoryId === 'user').itemStyle.opacity).toEqual(1);
        expect(pie.series[0].data.find((item: any) => item.categoryId === 'assistant').itemStyle.opacity).toBeLessThan(0.5);
        const added = buildAgentWebContextAddedChartOptions(view, 'cache', { theme });
        expect(added.yAxis.max).toEqual(100);
        expect(added.tooltip.appendTo).toEqual('body');
        expect(buildAgentWebContextMapChartOptions([]).series[0].data).toEqual([]);
    }

    @Test('resolves theme-aware context palettes and colors temporal bars by primary category')
    themePalette() {
        const dark = resolveAgentWebContextTheme({ themeName: 'dark' });
        const light = resolveAgentWebContextTheme({ themeName: 'light' });
        const solarized = resolveAgentWebContextTheme({ themeName: 'solarized' });
        const highContrast = resolveAgentWebContextTheme({ themeName: 'high-contrast' });
        expect(dark.dark).toEqual(true);
        expect(light.dark).toEqual(false);
        expect(dark.categoryColors.shell).not.toEqual(light.categoryColors.shell);
        expect(dark.breakdownColors.system).not.toEqual(light.breakdownColors.system);
        expect(solarized.categoryColors.shell).toEqual('#859900');
        expect(highContrast.categoryColors.shell).toEqual('#00ff66');
        const state = {
            messages: [
                { role: 'user', content: 'first' },
                { role: 'assistant', content: 'a'.repeat(400), metadata: { usage: { promptTokens: 300 } } },
                { role: 'user', content: 'second' },
                { role: 'tool', name: 'terminal', content: 'x'.repeat(400) },
                { role: 'assistant', content: '', metadata: { usage: { promptTokens: 400 } } }
            ]
        };
        const view = buildAgentWebContextView(state, (_key, fallback) => fallback, '', '', {
            categoryColors: light.categoryColors
        });
        expect(view.categories.find(item => item.id === 'shell')?.color).toEqual(light.categoryColors.shell);
        expect(view.history.map(point => point.primaryCategory)).toEqual(['chat', 'shell']);
        const added = buildAgentWebContextAddedChartOptions(view, 'added', { theme: light, selectedId: 'shell' });
        const bars = added.series[0].data;
        const matches = bars.filter((item: any) => item.categoryId === 'shell');
        const others = bars.filter((item: any) => item.categoryId !== 'shell');
        expect(matches.length).toEqual(1);
        expect(others.length).toEqual(1);
        expect(matches[0].itemStyle.opacity).toEqual(1);
        expect(others[0].itemStyle.opacity).toBeLessThan(0.5);
        expect(matches[0].itemStyle.color).toEqual(light.categoryColors.shell);
        expect(others[0].itemStyle.color).toEqual(light.categoryColors.chat);
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html data-agent-theme="ocean"><body></body></html>', { pretendToBeVisual: true });
        const html = dom.window.document.documentElement;
        html.style.setProperty('--agent-web-bg', '#001122');
        html.style.setProperty('--agent-web-panel-raised', '#07131a');
        html.style.setProperty('--agent-web-text', '#ddeeff');
        const custom = resolveAgentWebContextTheme({ document: dom.window.document });
        expect(custom.name).toEqual('ocean');
        expect(custom.bg).toEqual('#001122');
        expect(custom.text).toEqual('#ddeeff');
        expect(custom.dark).toEqual(true);
        dom.window.close();
    }

    @Test('renders ECharts usage, breakdown and growth charts with opencode stats and raw toggle in real DOM')
    async rendersChartsDom() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
        dom.window.HTMLCanvasElement.prototype.getContext = (() => null) as any;
        const restore = installDomGlobals(dom);
        const workspace = {
            read: async (path: string) => ({
                path,
                content: '# Project rules\n'.repeat(20),
                binary: false,
                truncated: false,
                size: 320,
                updatedAt: 1
            })
        };
        const ctx = await Application.run(ContextPanelTestHost, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: AgentWebWorkspaceService, useValue: workspace },
                { provide: AGENT_WEB_CONFIG, useValue: { locale: 'en', localeState: { locale: 'en' } } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(ContextPanelTestHost) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            dom.window.document.body.appendChild(root);
            const settle = async (): Promise<void> => {
                for (let index = 0; index < 60; index += 1) await Promise.resolve();
                await new Promise(resolve => setTimeout(resolve, 0));
                for (let index = 0; index < 30; index += 1) await Promise.resolve();
            };
            await settle();
            const panel = root.querySelector('[data-context-view="true"]') as HTMLElement;
            expect(!!panel).toEqual(true);
            expect(panel.textContent).toContain('25%');
            expect(panel.textContent).toContain('1k / 4k');
            expect(panel.textContent).toContain('Cache hit 90%');
            expect(panel.querySelector('.agent-web-context-used-card .agent-web-context-estimated')).toEqual(null);
            const cacheButton = panel.querySelector('.agent-web-context-cache') as HTMLElement;
            expect(cacheButton.getAttribute('title') || '').toContain('Share of input tokens served from cache');
            expect(cacheButton.getAttribute('title') || '').toContain('1 requests');
            const reconcileWarning = panel.querySelector('[data-context-reconcile-warning]') as HTMLElement;
            expect(!!reconcileWarning).toEqual(true);
            expect(reconcileWarning.textContent).toContain('Estimates exceed model total');
            const statRows = Array.from(panel.querySelectorAll('[data-context-stats="true"] [data-context-stat]'));
            expect(statRows.length).toEqual(16);
            expect(panel.querySelector('[data-context-stat="session"]')?.textContent).toContain('Context audit');
            expect(panel.querySelector('[data-context-stat="messages"]')?.textContent).toContain('Messages');
            expect(panel.querySelector('[data-context-stat="messages"]')?.textContent).toContain('6');
            expect(panel.querySelector('[data-context-stat="provider"]')?.textContent).toContain('openai');
            expect(panel.querySelector('[data-context-stat="model"]')?.textContent).toContain('gpt-4.1');
            expect(panel.querySelector('[data-context-stat="limit"]')?.textContent).toContain('4,000');
            expect(panel.querySelector('[data-context-stat="input-tokens"]')?.textContent).toContain('1,000');
            expect(panel.querySelector('[data-context-stat="cache-tokens"]')?.textContent).toContain('900 / 0');
            expect(panel.querySelector('[data-context-stat="user-messages"]')?.textContent).toContain('2');
            expect(panel.querySelector('[data-context-stat="assistant-messages"]')?.textContent).toContain('1');
            expect(panel.querySelector('[data-context-stat="total-cost"]')?.textContent).toContain('—');
            expect(panel.querySelectorAll('.agent-web-context-chart svg').length).toEqual(4);
            const breakdown = panel.querySelector('[data-context-breakdown="true"]') as HTMLElement;
            expect(!!breakdown).toEqual(true);
            expect(breakdown.textContent).toContain('Context Breakdown');
            expect(breakdown.textContent).toContain('User');
            expect(breakdown.textContent).toContain('Assistant');
            expect(breakdown.textContent).toContain('Tool Calls');
            const mapSection = panel.querySelector('[data-context-map="true"]') as HTMLElement;
            expect(!!mapSection).toEqual(true);
            expect(mapSection.textContent).toContain('Context Map');
            expect(!!mapSection.querySelector('.agent-web-context-chart svg')).toEqual(true);
            expect(panel.querySelector('[data-context-category="shell"]')?.textContent).toContain('Shell');
            expect(panel.querySelector('[data-context-setup="cm_catalog"]')?.textContent).toContain('Tool catalog');
            expect(panel.querySelector('[data-context-setup="agents_local"]')?.textContent).toContain('AGENTS.md');
            expect(panel.querySelector('[data-context-category="shell"] .tsdi-icon')?.getAttribute('data-icon')).toEqual('console');
            expect(panel.querySelector('[data-context-setup="cm_catalog"] .tsdi-icon')?.getAttribute('data-icon')).toEqual('bullet-list');
            expect(panel.querySelector('[data-context-breakdown="true"] .agent-web-context-breakdown-row .tsdi-icon')).toBeTruthy();
            const systemSection = panel.querySelector('[data-context-system-prompt="true"]') as HTMLElement;
            expect(!!systemSection).toEqual(true);
            expect(systemSection.textContent).toContain('System prompt');
            expect(systemSection.textContent).toContain('You are a careful coding agent.');
            const rawSection = panel.querySelector('[data-context-raw-messages="true"]') as HTMLElement;
            expect(!!rawSection).toEqual(true);
            expect(rawSection.textContent).toContain('Raw messages');
            const rawRows = Array.from(rawSection.querySelectorAll('.agent-web-context-raw-message')) as HTMLElement[];
            expect(rawRows.length).toEqual(6);
            expect(rawRows[0].getAttribute('data-context-raw-message')).toEqual('user');
            expect(rawRows[0].textContent).toContain('user');
            const firstRawToggle = rawRows[0].querySelector('.agent-web-context-raw-row') as HTMLElement;
            expect(firstRawToggle.getAttribute('aria-expanded')).toEqual('false');
            expect(rawRows[0].querySelector('.agent-web-context-raw-message-body')).toEqual(null);
            firstRawToggle.click();
            await settle();
            expect(firstRawToggle.getAttribute('aria-expanded')).toEqual('true');
            const firstRawBody = rawRows[0].querySelector('.agent-web-context-raw-message-body') as HTMLElement;
            expect(firstRawBody.textContent).toContain('"role": "user"');
            expect(firstRawBody.textContent).toContain('"content"');
            firstRawToggle.click();
            await settle();
            expect(firstRawToggle.getAttribute('aria-expanded')).toEqual('false');
            expect(rawRows[0].querySelector('.agent-web-context-raw-message-body')).toEqual(null);
            const modeButtons = Array.from(panel.querySelectorAll('.agent-web-context-modes button')) as HTMLElement[];
            expect(modeButtons.length).toEqual(3);
            modeButtons[1].click();
            await settle();
            expect(modeButtons[1].classList.contains('is-active')).toEqual(true);
            expect(panel.querySelector('.agent-web-context-section-title')?.textContent).toBeTruthy();
            expect(panel.textContent).toContain('Cumulative growth');
            const rawToggle = panel.querySelector('.agent-web-context-raw-toggle') as HTMLElement;
            rawToggle.click();
            await settle();
            expect(panel.querySelector('.agent-web-context-raw-body pre')?.textContent).toContain('"usedTokens": 1000');
            expect(panel.querySelector('.agent-web-context-raw-body pre')?.textContent).toContain('"stats"');
            expect(panel.querySelector('.agent-web-context-raw-body pre')?.textContent).toContain('"breakdown"');
            rawToggle.click();
            await settle();
            expect(panel.querySelector('.agent-web-context-raw-body')).toEqual(null);

            const shellRow = panel.querySelector('[data-context-category="shell"]') as HTMLElement;
            const filesRow = panel.querySelector('[data-context-category="files"]') as HTMLElement;
            shellRow.click();
            await settle();
            expect(panel.getAttribute('data-context-selected')).toEqual('shell');
            expect(shellRow.classList.contains('is-selected')).toEqual(true);
            expect(filesRow.classList.contains('is-dimmed')).toEqual(true);
            expect(panel.querySelector('[data-context-map="true"] .agent-web-context-chart svg')).toBeTruthy();
            const drilldown = panel.querySelector('[data-context-items="shell"]') as HTMLElement;
            expect(!!drilldown).toEqual(true);
            const drilldownItems = Array.from(drilldown.querySelectorAll('.agent-web-context-drilldown-item')) as HTMLElement[];
            expect(drilldownItems.length).toEqual(2);
            expect(drilldown.textContent).toContain('terminal');
            expect(drilldownItems[0].tagName).toEqual('BUTTON');
            expect(drilldownItems[0].getAttribute('title')).toEqual('View raw message');
            drilldownItems[0].click();
            await settle();
            const focusedRaw = panel.querySelector('[data-context-raw-key="assistant:a1"]') as HTMLElement;
            expect(!!focusedRaw).toEqual(true);
            expect(focusedRaw.classList.contains('is-focused')).toEqual(true);
            expect(focusedRaw.querySelector('.agent-web-context-raw-message-body')?.textContent).toContain('"toolCalls"');
            expect(panel.querySelector('.agent-web-context-raw-body')).toEqual(null);
            shellRow.click();
            await settle();
            expect(panel.getAttribute('data-context-selected')).toEqual('');
            expect(shellRow.classList.contains('is-selected')).toEqual(false);
            const breakdownRow = panel.querySelector('[data-context-breakdown="true"] .agent-web-context-breakdown-row') as HTMLElement;
            const breakdownId = breakdownRow.textContent?.trim() || '';
            breakdownRow.click();
            await settle();
            expect(panel.getAttribute('data-context-selected-breakdown')).toBeTruthy();
            expect(breakdownRow.classList.contains('is-selected')).toEqual(true);
            expect(panel.getAttribute('data-context-selected')).toEqual('');
            const contextChart = panel.querySelector('[data-context-map="true"] agent-web-context-chart') as any;
            expect(!!contextChart).toEqual(true);
            expect(breakdownId.length).toBeGreaterThan(0);
        } finally {
            await ctx.close();
            restore();
            dom.window.close();
        }
    }
}
