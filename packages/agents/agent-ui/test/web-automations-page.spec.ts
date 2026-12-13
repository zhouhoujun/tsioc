import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { Router } from '@tsdi/components/router';
import { AgentWebAutomationsPageComponent } from '../web/pages/automations.page';
import { createAgentWebTranslator, setAgentWebDocumentTitle } from '../web/web-i18n';
import { AgentWebAutomationsService, type AgentWebAutomation } from '../web-console/automations-data';
import { AgentWebSessionCatalogService } from '../web-console/session-catalog';
import { AGENT_WEB_CONFIG } from '../web-console/web-config';

const TASKS: AgentWebAutomation[] = [
    {
        id: 'job-1', sessionId: 's1', prompt: 'ping status', cronExpr: '5,35 * * * *', scheduleType: 'cron',
        nextRunAt: new Date(2026, 11, 13, 14, 5, 0).getTime(), runCount: 2
    },
    { id: 'job-2', sessionId: 's2', prompt: 'nightly report', intervalMs: 3_600_000, paused: true, scheduleType: 'interval' },
    { id: 'job-3', sessionId: 's3', prompt: 'flaky sync', cronExpr: '0 * * * *', scheduleType: 'cron', manualRecoveryRequired: true, lastError: 'boom' }
];

function serviceStub(overrides: Record<string, any> = {}) {
    const calls: Array<[string, string]> = [];
    const list = async () => TASKS.map(task => ({ ...task }));
    const service = {
        list,
        async pause(id: string) { calls.push(['pause', id]); },
        async resume(id: string) { calls.push(['resume', id]); },
        async runNow(id: string) { calls.push(['runNow', id]); },
        async recover(id: string) { calls.push(['recover', id]); },
        async cancel(id: string) { calls.push(['cancel', id]); },
        ...overrides
    };
    return { service, calls };
}

async function mountPage(service: any, catalog: any, dom: any) {
    return Application.run(AgentWebAutomationsPageComponent, {
        deps: [ComponentsModule, HtmlTemplateModule],
        providers: [
            { provide: DOCUMENT, useValue: dom.window.document },
            { provide: Router, useValue: { navigateByUrl: async () => true } },
            { provide: AgentWebAutomationsService, useValue: service },
            { provide: AgentWebSessionCatalogService, useValue: catalog },
            { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale: 'en' } } }
        ]
    });
}

async function settle(): Promise<void> {
    for (let index = 0; index < 40; index++) {
        await Promise.resolve();
    }
}

@Suite('web automations page')
export class AgentWebAutomationsPageTest {

    @Test('lists gateway jobs with the shared schedule wording and actions')
    async listsJobs() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const { service, calls } = serviceStub();
        const listOptions: any[] = [];
        const catalog = {
            list: async (options?: any) => {
                listOptions.push(options);
                // Archived sessions keep owning jobs; their titles still load.
                return [
                    { id: 's1', projectId: 'ws', title: 'Seed' },
                    { id: 's2', projectId: 'ws', title: 'Archived seed', archived: true }
                ];
            },
            route: (project: string, id: string) => `/server/${project}/session/${id}`
        };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebAutomationsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            expect(root.querySelectorAll('.agent-web-automation').length).toEqual(3);
            const text = (root.textContent || '').replace(/\s+/g, ' ');
            expect(text).toContain('ping status');
            expect(text).toContain('at minute 5, 35 of every hour');
            expect(text).toContain('every 1h');
            expect(text).toContain('paused');
            expect(text).toContain('2 runs');
            expect(text).toContain('in Seed');
            expect(listOptions[0]).toEqual({ includeArchived: true });

            // Pause the first job, resume the second, run the first now.
            (root.querySelectorAll('.agent-web-automation')[0].querySelectorAll('button')[0] as HTMLElement).click();
            await settle();
            (root.querySelectorAll('.agent-web-automation')[1].querySelectorAll('button')[0] as HTMLElement).click();
            await settle();
            (root.querySelectorAll('.agent-web-automation')[0].querySelectorAll('button')[1] as HTMLElement).click();
            await settle();
            expect(calls).toEqual([['pause', 'job-1'], ['resume', 'job-2'], ['runNow', 'job-1']]);

            // Recover is offered only for jobs that asked for manual recovery.
            const rows = root.querySelectorAll('.agent-web-automation');
            const firstLabels = [...rows[0].querySelectorAll('button')].map(node => (node.textContent || '').trim());
            const thirdLabels = [...rows[2].querySelectorAll('button')].map(node => (node.textContent || '').trim());
            expect(firstLabels).not.toContain('Recover');
            expect(thirdLabels).toContain('Recover');
            (rows[2].querySelectorAll('button')[2] as HTMLElement).click();
            await settle();
            expect(calls).toEqual([['pause', 'job-1'], ['resume', 'job-2'], ['runNow', 'job-1'], ['recover', 'job-3']]);
        } finally {
            await ctx.close();
        }
    }

    @Test('ignores a second action click while the first is in flight')
    async busyGuard() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        let release: () => void = () => undefined;
        const pending = new Promise<void>(resolve => { release = resolve; });
        const pauses: string[] = [];
        const service = {
            list: async () => TASKS.map(task => ({ ...task })),
            pause: async (id: string) => { pauses.push(id); await pending; },
            resume: async () => undefined,
            runNow: async () => undefined,
            recover: async () => undefined,
            cancel: async () => undefined
        };
        const catalog = { list: async () => [], route: () => '/' };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebAutomationsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            const pause = root.querySelectorAll('.agent-web-automation')[0].querySelectorAll('button')[0] as HTMLElement;
            pause.click();
            pause.click();
            await settle();
            expect(pauses).toEqual(['job-1']);
            release();
            await settle();
        } finally {
            await ctx.close();
        }
    }

    @Test('run now is disabled for paused or running jobs')
    async runNowDisabled() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const { service, calls } = serviceStub();
        const catalog = { list: async () => [], route: () => '/' };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebAutomationsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            const pausedRun = root.querySelectorAll('.agent-web-automation')[1].querySelectorAll('button')[1] as HTMLElement;
            expect(pausedRun.getAttribute('disabled')).toEqual('disabled');
            pausedRun.click();
            await settle();
            expect(calls).toEqual([]);
        } finally {
            await ctx.close();
        }
    }

    @Test('cancel needs a confirmation click and reports an actionable error')
    async cancelAndError() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const { service, calls } = serviceStub();
        const catalog = { list: async () => [], route: () => '/' };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebAutomationsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            const cancel = root.querySelectorAll('.agent-web-automation')[0].querySelectorAll('button')[2] as HTMLElement;
            cancel.click();
            await settle();
            expect(calls).toEqual([]);
            expect((root.textContent || '')).toContain('Confirm cancel');
            cancel.click();
            await settle();
            expect(calls).toEqual([['cancel', 'job-1']]);

            // A failing list is surfaced instead of looking like "no jobs".
            const failing = serviceStub({ list: async () => { throw new Error('Scheduler is not configured'); } });
            const ctx2 = await mountPage(failing.service, catalog, new JSDOM('<!doctype html><html><body></body></html>'));
            try {
                const ref2 = ctx2.runners.getRef(AgentWebAutomationsPageComponent) as any;
                const root2 = ref2.hostView.rootNodes[0] as HTMLElement;
                await settle();
                expect((root2.textContent || '')).toContain('Scheduler is not configured');
            } finally {
                await ctx2.close();
            }
        } finally {
            await ctx.close();
        }
    }

    @Test('empty state points at the agent instead of an internal API')
    async emptyState() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const { service } = serviceStub({ list: async () => [] });
        const catalog = { list: async () => [], route: () => '/' };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebAutomationsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            const text = (root.textContent || '').replace(/\s+/g, ' ');
            expect(text).toContain('No automations yet');
            expect(text).toContain('Ask the agent to schedule a prompt');
        } finally {
            await ctx.close();
        }
    }

    @Test('sets a distinguishable browser tab title for the route')
    async documentTitle() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><head><title>TSDI Agent Web Console</title></head><body></body></html>');
        const { service } = serviceStub();
        const catalog = { list: async () => [], route: () => '/' };
        const previousDocument = (globalThis as any).document;
        (globalThis as any).document = dom.window.document;
        const ctx = await mountPage(service, catalog, dom);
        try {
            await settle();
            expect(dom.window.document.title).toEqual('Automations · TSDI Agent');
            setAgentWebDocumentTitle(createAgentWebTranslator('zh-CN'), 'automations');
            expect(dom.window.document.title).toEqual('定时任务 · TSDI Agent');
        } finally {
            await ctx.close();
            (globalThis as any).document = previousDocument;
        }
    }

    @Test('refreshes when the window regains focus')
    async refreshOnFocus() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        let calls = 0;
        const { service } = serviceStub({ list: async () => { calls += 1; return TASKS.map(task => ({ ...task })); } });
        const catalog = { list: async () => [], route: () => '/' };
        const previousDocument = (globalThis as any).document;
        const previousWindow = (globalThis as any).window;
        (globalThis as any).document = dom.window.document;
        (globalThis as any).window = dom.window;
        const ctx = await mountPage(service, catalog, dom);
        try {
            await settle();
            expect(calls).toEqual(1);
            dom.window.dispatchEvent(new dom.window.Event('focus'));
            await settle();
            expect(calls).toEqual(2);
        } finally {
            await ctx.close();
            (globalThis as any).document = previousDocument;
            (globalThis as any).window = previousWindow;
        }
    }

    @Test('the data service maps scheduler RPCs and normalizes tasks')
    async dataService() {
        const originalFetch = (globalThis as any).fetch;
        const calls: Array<{ method: string; params: any }> = [];
        (globalThis as any).fetch = async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            calls.push({ method: body.method, params: body.params });
            const result = body.method === 'scheduler.list'
                ? { tasks: [{ id: 'job-1', sessionId: 's1', prompt: 'ping', cronExpr: '5,35 * * * *', paused: false, runCount: '3' }] }
                : { task: { id: body.params.taskId } };
            return { ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: body.id, result }) };
        };
        try {
            const service = new AgentWebAutomationsService({ baseUrl: 'http://gateway' } as any);
            const tasks = await service.list();
            expect(tasks.map(task => task.id)).toEqual(['job-1']);
            expect(tasks[0].runCount).toEqual(3);
            expect(tasks[0].paused).toEqual(false);
            await service.pause('job-1');
            await service.resume('job-1');
            await service.runNow('job-1');
            await service.recover('job-1');
            await service.cancel('job-1');
            expect(calls.map(call => call.method)).toEqual([
                'scheduler.list', 'scheduler.pause', 'scheduler.resume', 'scheduler.run_now', 'scheduler.recover', 'scheduler.cancel'
            ]);
            expect(calls.slice(1).every(call => call.params.taskId === 'job-1')).toEqual(true);
        } finally {
            (globalThis as any).fetch = originalFetch;
        }
    }
}
