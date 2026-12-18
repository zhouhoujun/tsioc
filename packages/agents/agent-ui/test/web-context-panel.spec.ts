import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { Component } from '@tsdi/components';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { AgentWebContextPanelComponent } from '../web/context-panel';
import { buildAgentWebContextView, formatContextPercent, formatContextTokens } from '../web/context-panel-model';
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
        modelContextWindow: 4000,
        tools: [{ name: 'terminal' }, { name: 'read_file' }],
        toolSchemaReport: { estimatedTokens: 200, count: 2, chars: 800, total: 2 },
        messages: [
            { role: 'user', content: 'u'.repeat(400), createdAt: 1 },
            {
                role: 'assistant',
                content: 'a'.repeat(800),
                createdAt: 2,
                metadata: {
                    reasoningContent: 't'.repeat(400),
                    toolCalls: [{ id: 'c1', name: 'terminal', input: { command: 'ls' } }],
                    usage: { promptTokens: 1000, completionTokens: 100, totalTokens: 1100, cachedPromptTokens: 900 }
                }
            },
            { role: 'tool', name: 'terminal', content: 'o'.repeat(1200), createdAt: 3 },
            { role: 'tool', name: 'read_file', content: 'f'.repeat(800), createdAt: 4 },
            { role: 'user', content: '', parts: [{ type: 'image', imageUrl: 'data:image/png;base64,AA' }], createdAt: 5 }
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
        expect(view.estimated).toEqual(true);
        expect(view.hasData).toEqual(true);
        const ids = view.categories.map(category => category.id);
        expect(ids).toContain('shell');
        expect(ids).toContain('reasoning');
        expect(ids).toContain('files');
        expect(ids).toContain('media');
        expect(ids).toContain('chat');
        const setup = view.setupRows.map(row => row.id);
        expect(setup).toContain('cm_catalog');
        expect(setup).toContain('agents_local');
        expect(view.history.length).toEqual(2);
        expect(view.history[0].total).toEqual(1000);
        expect(view.history[0].cached).toEqual(900);
        expect(view.peakAdded).toBeGreaterThan(0);
        const raw = JSON.parse(view.rawText);
        expect(raw.usedTokens).toEqual(1000);
        expect(raw.estimated).toEqual(true);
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

    @Test('renders ECharts usage and growth charts with raw toggle in real DOM')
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
            expect(panel.querySelectorAll('.agent-web-context-chart svg').length).toEqual(2);
            expect(panel.querySelector('[data-context-category="shell"]')?.textContent).toContain('Shell');
            expect(panel.querySelector('[data-context-setup="cm_catalog"]')?.textContent).toContain('Tool catalog');
            expect(panel.querySelector('[data-context-setup="agents_local"]')?.textContent).toContain('AGENTS.md');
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
            rawToggle.click();
            await settle();
            expect(panel.querySelector('.agent-web-context-raw-body')).toEqual(null);
        } finally {
            await ctx.close();
            restore();
            dom.window.close();
        }
    }
}
