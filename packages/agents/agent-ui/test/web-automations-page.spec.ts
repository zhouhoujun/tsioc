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
        async create(input: any) { calls.push(['create', JSON.stringify(input)]); return undefined; },
        async update(taskId: string, input: any) { calls.push(['update', `${taskId}:${JSON.stringify(input)}`]); return undefined; },
        ...overrides
    };
    return { service, calls };
}

async function mountPage(service: any, catalog: any, dom: any, locale = 'en') {
    return Application.run(AgentWebAutomationsPageComponent, {
        deps: [ComponentsModule, HtmlTemplateModule],
        providers: [
            { provide: DOCUMENT, useValue: dom.window.document },
            { provide: Router, useValue: { navigateByUrl: async () => true } },
            { provide: AgentWebAutomationsService, useValue: service },
            { provide: AgentWebSessionCatalogService, useValue: catalog },
            { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale } } }
        ]
    });
}

async function settle(): Promise<void> {
    for (let index = 0; index < 40; index++) {
        await Promise.resolve();
    }
}

function rowsOf(root: HTMLElement): HTMLElement[] {
    return [...root.querySelectorAll('.agent-web-automation')] as HTMLElement[];
}

function detailButtons(root: HTMLElement): HTMLElement[] {
    return [...root.querySelectorAll('.agent-web-automation-detail .agent-web-automation-action')] as HTMLElement[];
}

function detailText(root: HTMLElement): string {
    return (root.querySelector('.agent-web-automation-detail')?.textContent || '').replace(/\s+/g, ' ');
}

@Suite('web automations page')
export class AgentWebAutomationsPageTest {

    @Test('lists gateway jobs and opens the selected job in the inspector')
    async listsJobs() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const { service } = serviceStub();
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
            expect(rowsOf(root).length).toEqual(3);
            const text = (root.textContent || '').replace(/\s+/g, ' ');
            expect(text).toContain('ping status');
            expect(text).toContain('at minute 5, 35 of every hour');
            expect(text).toContain('every 1h');
            expect(text).toContain('paused');
            expect(text).toContain('2 runs');
            expect(text).toContain('in Seed');
            expect(listOptions[0]).toEqual({ includeArchived: true });

            // Attention comes first: the failing job leads the list, then active
            // jobs by next run, then paused ones; the inspector follows the
            // selection (defaults to the first row).
            const ids = rowsOf(root).map(row => row.getAttribute('data-automation-id'));
            expect(ids).toEqual(['job-3', 'job-1', 'job-2']);
            expect(root.querySelector('.agent-web-automation-detail')?.getAttribute('data-automation-detail')).toEqual('job-3');
            expect(detailText(root)).toContain('boom');
            expect(detailText(root)).toContain('cron 0 * * * *');
            expect(detailText(root)).toContain('Needs attention');

            // Selecting another job moves the inspector and keeps the list intact.
            rowsOf(root)[1].click();
            await settle();
            expect(root.querySelector('.agent-web-automation-detail')?.getAttribute('data-automation-detail')).toEqual('job-1');
            expect(detailText(root)).toContain('ping status');
            expect(detailText(root)).toContain('cron 5,35 * * * *');
            expect(detailText(root)).toContain('Active');
            expect(detailText(root)).toContain('Seed (s1)');

            // The selected row is the only one marked as such.
            expect(rowsOf(root).filter(row => row.classList.contains('is-selected')).length).toEqual(1);
            expect(rowsOf(root)[1].classList.contains('is-selected')).toEqual(true);
        } finally {
            await ctx.close();
        }
    }

    @Test('prefers the explicit job name for titles and search')
    async namedJobs() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const tasks = [{ ...TASKS[0], name: 'Ping watcher' }, { ...TASKS[1] }];
        const { service } = serviceStub({ list: async () => tasks.map(task => ({ ...task })) });
        const catalog = { list: async () => [{ id: 's1', projectId: 'ws', title: 'Seed' }], route: () => '/' };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebAutomationsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            const row = rowsOf(root).find(item => item.getAttribute('data-automation-id') === 'job-1')!;
            expect((row.querySelector('.agent-web-automation-prompt')?.textContent || '')).toEqual('Ping watcher');
            const detail = root.querySelector('.agent-web-automation-detail') as HTMLElement;
            expect(detail.getAttribute('data-automation-detail')).toEqual('job-1');
            expect((detail.textContent || '')).toContain('Ping watcher');
            expect((detail.textContent || '')).toContain('ping status');

            const search = root.querySelector('.agent-web-automations-search') as HTMLInputElement;
            search.value = 'watcher';
            search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            await settle();
            expect(rowsOf(root).length).toEqual(1);
            expect(rowsOf(root)[0].getAttribute('data-automation-id')).toEqual('job-1');
        } finally {
            await ctx.close();
        }
    }

    @Test('inspector actions pause, resume and run the selected job')
    async inspectorActions() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const { service, calls } = serviceStub();
        const catalog = { list: async () => [], route: () => '/' };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebAutomationsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();

            // job-3 leads (needs attention); its actions include Recover.
            expect(detailButtons(root).map(button => (button.textContent || '').trim()))
                .toEqual(['Pause', 'Run now', 'Recover', 'Edit', 'Cancel', 'Open session']);

            // Select the active job and pause it.
            rowsOf(root)[1].click();
            await settle();
            expect(detailButtons(root).map(button => (button.textContent || '').trim()))
                .toEqual(['Pause', 'Run now', 'Edit', 'Cancel', 'Open session']);
            detailButtons(root)[0].click();
            await settle();
            expect(calls).toEqual([['pause', 'job-1']]);

            // Select the paused job and resume it.
            rowsOf(root)[2].click();
            await settle();
            expect(detailButtons(root)[0].textContent?.trim()).toEqual('Resume');
            detailButtons(root)[0].click();
            await settle();
            expect(calls).toEqual([['pause', 'job-1'], ['resume', 'job-2']]);

            // Run the first job now.
            rowsOf(root)[1].click();
            await settle();
            detailButtons(root)[1].click();
            await settle();
            expect(calls).toEqual([['pause', 'job-1'], ['resume', 'job-2'], ['runNow', 'job-1']]);

            // Recover is only exposed for a job that asked for manual recovery.
            rowsOf(root)[0].click();
            await settle();
            detailButtons(root)[2].click();
            await settle();
            expect(calls).toEqual([['pause', 'job-1'], ['resume', 'job-2'], ['runNow', 'job-1'], ['recover', 'job-3']]);
        } finally {
            await ctx.close();
        }
    }

    @Test('search filters rows and keeps the inspector on a visible job')
    async searchFilter() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const { service } = serviceStub();
        const catalog = { list: async () => [{ id: 's2', projectId: 'ws', title: 'Night shift' }], route: () => '/' };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebAutomationsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            const search = root.querySelector('.agent-web-automations-search') as HTMLInputElement;
            expect(!!search).toEqual(true);

            search.value = 'nightly';
            search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            await settle();
            expect(rowsOf(root).length).toEqual(1);
            expect(rowsOf(root)[0].getAttribute('data-automation-id')).toEqual('job-2');
            expect(root.querySelector('.agent-web-automation-detail')?.getAttribute('data-automation-detail')).toEqual('job-2');
            expect((root.textContent || '')).toContain('1 / 3');

            // Session titles are searchable too, not just the prompt.
            search.value = 'Night shift';
            search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            await settle();
            expect(rowsOf(root).length).toEqual(1);

            search.value = 'no-such-job';
            search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            await settle();
            expect(rowsOf(root).length).toEqual(0);
            expect((root.textContent || '')).toContain('No automations match this search.');
        } finally {
            await ctx.close();
        }
    }

    @Test('inspector sections use the locale catalog')
    async localizedInspector() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const { service } = serviceStub();
        const catalog = { list: async () => [], route: () => '/' };
        const ctx = await mountPage(service, catalog, dom, 'zh-CN');
        try {
            const ref = ctx.runners.getRef(AgentWebAutomationsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            const text = detailText(root);
            expect(text).toContain('提示词');
            expect(text).toContain('调度');
            expect(text).toContain('时间');
            expect(text).toContain('需要处理');
            expect(text).toContain('最近错误');
            expect((root.querySelector('.agent-web-automations-search') as HTMLInputElement)
                .getAttribute('placeholder')).toEqual('搜索定时任务');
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
            rowsOf(root)[1].click();
            await settle();
            const pause = detailButtons(root)[0];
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
            rowsOf(root)[2].click();
            await settle();
            const pausedRun = detailButtons(root)[1];
            expect(pausedRun.hasAttribute('disabled')).toEqual(true);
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
            rowsOf(root)[1].click();
            await settle();
            const cancel = detailButtons(root).find(button => (button.textContent || '').trim() === 'Cancel')!;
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
            expect(text).toContain('Create one with New automation');
            expect(text).toContain('New automation');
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
                : body.method === 'tools.invoke'
                    ? { sessionId: body.params.sessionId, name: body.params.name, output: { scheduled: true, task: { id: 'job-new', sessionId: body.params.sessionId, prompt: body.params.input.prompt, cronExpr: body.params.input.cronExpr } } }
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

    @Test('creates a job through the schedule tool and selects it')
    async createAutomation() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const createdTasks: AgentWebAutomation[] = [];
        const createInputs: any[] = [];
        const service = {
            list: async () => [...TASKS, ...createdTasks].map(task => ({ ...task })),
            create: async (input: any) => {
                createInputs.push(input);
                const task: AgentWebAutomation = input.cronExpr
                    ? { id: 'job-new', sessionId: input.sessionId, name: input.name || undefined, prompt: input.prompt, cronExpr: input.cronExpr, scheduleType: 'cron' }
                    : input.intervalMinutes !== undefined
                        ? { id: 'job-new', sessionId: input.sessionId, name: input.name || undefined, prompt: input.prompt, intervalMs: input.intervalMinutes * 60_000, scheduleType: 'interval' }
                        : { id: 'job-new', sessionId: input.sessionId, name: input.name || undefined, prompt: input.prompt, runAt: Date.now() + input.delayMinutes * 60_000, scheduleType: 'once' };
                createdTasks.push(task);
                return task;
            },
            pause: async () => undefined,
            resume: async () => undefined,
            runNow: async () => undefined,
            recover: async () => undefined,
            cancel: async () => undefined
        };
        const catalog = {
            list: async () => [
                { id: 's1', projectId: 'ws', title: 'Seed' },
                { id: 's2', projectId: 'ws', title: '' }
            ],
            route: () => '/'
        };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebAutomationsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            (root.querySelector('.agent-web-automation-new') as HTMLElement).click();
            await settle();
            const form = root.querySelector('.agent-web-automation-create') as HTMLElement;
            expect(!!form).toEqual(true);

            // Session choices use human titles (with fallback) and default to the newest.
            const select = form.querySelector('select') as HTMLSelectElement;
            const options = [...select.querySelectorAll('option')] as HTMLOptionElement[];
            expect(options.map(option => option.textContent)).toEqual(['Choose a session…', 'Seed', 'New session']);
            expect(select.value).toEqual('s1');

            // Empty prompt is rejected before any RPC.
            (form.querySelector('button.is-primary') as HTMLElement).click();
            await settle();
            expect(createInputs).toEqual([]);
            expect((form.textContent || '')).toContain('Enter a prompt to run on schedule.');

            const kind = form.querySelectorAll('select')[1] as HTMLSelectElement;
            const nameInput = form.querySelector('.agent-web-automation-name-input') as HTMLInputElement;
            nameInput.value = 'Nightly cleanup job';
            nameInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            const promptInput = form.querySelector('textarea') as HTMLTextAreaElement;
            promptInput.value = 'Nightly cleanup';
            promptInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            kind.value = 'interval';
            kind.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
            await settle();
            const intervalInput = form.querySelector('input[type="number"]') as HTMLInputElement;
            intervalInput.value = '45';
            intervalInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            await settle();
            (form.querySelector('button.is-primary') as HTMLElement).click();
            await settle();
            expect(createInputs).toEqual([{ sessionId: 's1', name: 'Nightly cleanup job', prompt: 'Nightly cleanup', intervalMinutes: 45 }]);
            expect(!!root.querySelector('.agent-web-automation-create')).toEqual(false);
            expect(root.querySelector('.agent-web-automation-detail')?.getAttribute('data-automation-detail')).toEqual('job-new');
            const createdRow = rowsOf(root).find(row => row.getAttribute('data-automation-id') === 'job-new')!;
            expect((createdRow.querySelector('.agent-web-automation-prompt')?.textContent || '')).toEqual('Nightly cleanup job');
            const detailText = (root.querySelector('.agent-web-automation-detail')?.textContent || '');
            expect(detailText).toContain('Nightly cleanup job');
            expect(detailText).toContain('Nightly cleanup');
        } finally {
            await ctx.close();
        }
    }

    @Test('reports schedule-tool failures inside the create form')
    async createFailure() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const createCalls: any[] = [];
        const { service } = serviceStub({
            create: async (input: any) => {
                createCalls.push(input);
                throw new Error('Invalid schedule create prompt: must not exceed 4000 characters.');
            }
        });
        const catalog = { list: async () => [{ id: 's1', projectId: 'ws', title: 'Seed' }], route: () => '/' };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebAutomationsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            (root.querySelector('.agent-web-automation-new') as HTMLElement).click();
            await settle();
            const form = root.querySelector('.agent-web-automation-create') as HTMLElement;
            const promptInput = form.querySelector('textarea') as HTMLTextAreaElement;
            promptInput.value = 'too long';
            promptInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            const kind = form.querySelectorAll('select')[1] as HTMLSelectElement;
            kind.value = 'cron';
            kind.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
            await settle();
            const cronInput = form.querySelector('input[type="text"]:not(.agent-web-automation-name-input)') as HTMLInputElement;
            cronInput.value = 'not a cron';
            cronInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            await settle();
            (form.querySelector('button.is-primary') as HTMLElement).click();
            await settle();
            expect(createCalls).toEqual([{ sessionId: 's1', name: '', prompt: 'too long', cronExpr: 'not a cron' }]);
            // Failure keeps the form open with the tool's actionable message.
            expect(!!root.querySelector('.agent-web-automation-create')).toEqual(true);
            expect((form.textContent || '')).toContain('must not exceed 4000 characters');
        } finally {
            await ctx.close();
        }
    }

    @Test('edits the selected job with a prefilled form and updates it through the service')
    async editAutomation() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const tasks = TASKS.map(task => ({ ...task }));
        tasks[0].name = 'Ping watcher';
        const updates: any[] = [];
        const service = {
            list: async () => tasks.map(task => ({ ...task })),
            create: async () => undefined,
            async update(taskId: string, input: any) {
                updates.push({ taskId, input });
                const index = tasks.findIndex(task => task.id === taskId);
                if (index >= 0) {
                    tasks[index] = {
                        ...tasks[index],
                        name: input.name || undefined,
                        prompt: input.prompt,
                        cronExpr: input.cronExpr,
                        intervalMs: input.intervalMinutes ? input.intervalMinutes * 60_000 : undefined,
                        scheduleType: input.cronExpr ? 'cron' : input.intervalMinutes ? 'interval' : 'once'
                    };
                }
                return tasks[index];
            },
            pause: async () => undefined,
            resume: async () => undefined,
            runNow: async () => undefined,
            recover: async () => undefined,
            cancel: async () => undefined
        };
        const catalog = { list: async () => [{ id: 's1', projectId: 'ws', title: 'Seed' }, { id: 's2', projectId: 'ws', title: 'Night shift' }], route: () => '/' };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebAutomationsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            const button = (label: string) => detailButtons(root).find(item => (item.textContent || '').trim() === label)!;

            // Editing job-1 prefills prompt/schedule and locks its session.
            rowsOf(root).find(row => row.getAttribute('data-automation-id') === 'job-1')!.click();
            await settle();
            button('Edit').click();
            await settle();
            const form = root.querySelector('.agent-web-automation-create') as HTMLElement;
            expect(!!form).toEqual(true);
            expect((form.textContent || '')).toContain('Edit automation');
            const sessionSelect = form.querySelector('select') as HTMLSelectElement;
            expect(sessionSelect.value).toEqual('s1');
            expect(sessionSelect.disabled).toEqual(true);
            expect((form.querySelector('.agent-web-automation-name-input') as HTMLInputElement).value).toEqual('Ping watcher');
            const promptInput = form.querySelector('textarea') as HTMLTextAreaElement;
            expect(promptInput.value).toEqual('ping status');
            const kind = form.querySelectorAll('select')[1] as HTMLSelectElement;
            expect(kind.value).toEqual('cron');
            const cronInput = form.querySelector('input[type="text"]:not(.agent-web-automation-name-input)') as HTMLInputElement;
            expect(cronInput.value).toEqual('5,35 * * * *');

            // Selecting another job closes the edit form instead of editing a hidden row.
            rowsOf(root).find(row => row.getAttribute('data-automation-id') === 'job-2')!.click();
            await settle();
            expect(!!root.querySelector('.agent-web-automation-create')).toEqual(false);

            // Reopen job-1, change prompt + cron, and save.
            rowsOf(root).find(row => row.getAttribute('data-automation-id') === 'job-1')!.click();
            await settle();
            button('Edit').click();
            await settle();
            const form2 = root.querySelector('.agent-web-automation-create') as HTMLElement;
            const prompt2 = form2.querySelector('textarea') as HTMLTextAreaElement;
            prompt2.value = 'ping status updated';
            prompt2.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            const cron2 = form2.querySelector('input[type="text"]:not(.agent-web-automation-name-input)') as HTMLInputElement;
            cron2.value = '0 9 * * *';
            cron2.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            await settle();
            (form2.querySelector('button.is-primary') as HTMLElement).click();
            await settle();
            expect(updates).toEqual([{ taskId: 'job-1', input: { sessionId: 's1', name: 'Ping watcher', prompt: 'ping status updated', cronExpr: '0 9 * * *' } }]);
            expect(!!root.querySelector('.agent-web-automation-create')).toEqual(false);
            expect(detailText(root)).toContain('Ping watcher');
            expect(detailText(root)).toContain('ping status updated');
            expect(detailText(root)).toContain('cron 0 9 * * *');

            // Interval jobs prefill minutes and keep their kind; Save sends minutes.
            rowsOf(root).find(row => row.getAttribute('data-automation-id') === 'job-2')!.click();
            await settle();
            button('Edit').click();
            await settle();
            const form3 = root.querySelector('.agent-web-automation-create') as HTMLElement;
            const kind3 = form3.querySelectorAll('select')[1] as HTMLSelectElement;
            expect(kind3.value).toEqual('interval');
            const intervalInput = form3.querySelector('input[type="number"]') as HTMLInputElement;
            expect(intervalInput.value).toEqual('60');
            expect((form3.querySelector('textarea') as HTMLTextAreaElement).value).toEqual('nightly report');
            expect((form3.querySelector('.agent-web-automation-name-input') as HTMLInputElement).value).toEqual('');
            (form3.querySelector('button.is-primary') as HTMLElement).click();
            await settle();
            expect(updates[1]).toEqual({ taskId: 'job-2', input: { sessionId: 's2', name: '', prompt: 'nightly report', intervalMinutes: 60 } });
        } finally {
            await ctx.close();
        }
    }

    @Test('the data service updates jobs through tools.invoke schedule')
    async dataServiceUpdate() {
        const originalFetch = (globalThis as any).fetch;
        const calls: Array<{ method: string; params: any }> = [];
        (globalThis as any).fetch = async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            calls.push({ method: body.method, params: body.params });
            return {
                ok: true, status: 200,
                json: async () => ({
                    jsonrpc: '2.0', id: body.id,
                    result: {
                        sessionId: body.params.sessionId,
                        name: body.params.name,
                        output: { updated: true, task: { id: body.params.input.id, sessionId: body.params.sessionId, ...(body.params.input.name ? { name: body.params.input.name } : {}), prompt: body.params.input.prompt, cronExpr: body.params.input.cronExpr } }
                    }
                })
            };
        };
        try {
            const service = new AgentWebAutomationsService({ baseUrl: 'http://gateway' } as any);
            const cron = await service.update('job-9', { sessionId: 's1', name: ' Cron edited ', prompt: 'cron edited', cronExpr: ' 0 9 * * * ' });
            await service.update('job-9', { sessionId: 's1', prompt: 'interval edited', intervalMinutes: 45 });
            expect(calls.map(call => call.method)).toEqual(['tools.invoke', 'tools.invoke']);
            expect(calls[0].params).toEqual({ sessionId: 's1', name: 'schedule', input: { action: 'update', id: 'job-9', name: 'Cron edited', prompt: 'cron edited', cronExpr: '0 9 * * *' } });
            expect(calls[1].params.input).toEqual({ action: 'update', id: 'job-9', prompt: 'interval edited', intervalMs: 2_700_000, delayMs: 2_700_000 });
            expect(cron?.id).toEqual('job-9');
            expect(cron?.name).toEqual('Cron edited');
            expect(cron?.cronExpr).toEqual('0 9 * * *');
        } finally {
            (globalThis as any).fetch = originalFetch;
        }
    }

    @Test('the data service creates jobs through tools.invoke schedule')
    async dataServiceCreate() {
        const originalFetch = (globalThis as any).fetch;
        const calls: Array<{ method: string; params: any }> = [];
        (globalThis as any).fetch = async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            calls.push({ method: body.method, params: body.params });
            return {
                ok: true, status: 200,
                json: async () => ({
                    jsonrpc: '2.0', id: body.id,
                    result: {
                        sessionId: body.params.sessionId,
                        name: body.params.name,
                        output: { scheduled: true, task: { id: 'job-9', sessionId: body.params.sessionId, ...(body.params.input.name ? { name: body.params.input.name } : {}), prompt: body.params.input.prompt, intervalMs: body.params.input.intervalMs, scheduleType: 'interval' } }
                    }
                })
            };
        };
        try {
            const service = new AgentWebAutomationsService({ baseUrl: 'http://gateway' } as any);
            const interval = await service.create({ sessionId: 's1', prompt: 'nightly', intervalMinutes: 30 });
            await service.create({ sessionId: 's1', prompt: 'soon', delayMinutes: 5 });
            await service.create({ sessionId: 's1', prompt: 'cron', cronExpr: ' 0 9 * * * ' });
            const named = await service.create({ sessionId: 's1', name: ' Nightly named ', prompt: 'named', intervalMinutes: 30 });
            expect(calls.map(call => call.method)).toEqual(['tools.invoke', 'tools.invoke', 'tools.invoke', 'tools.invoke']);
            expect(calls[0].params).toEqual({ sessionId: 's1', name: 'schedule', input: { action: 'create', prompt: 'nightly', intervalMs: 1_800_000, delayMs: 1_800_000 } });
            expect(calls[1].params.input).toEqual({ action: 'create', prompt: 'soon', delayMs: 300_000 });
            expect(calls[2].params.input).toEqual({ action: 'create', prompt: 'cron', cronExpr: '0 9 * * *' });
            expect(calls[3].params.input).toEqual({ action: 'create', name: 'Nightly named', prompt: 'named', intervalMs: 1_800_000, delayMs: 1_800_000 });
            expect(interval?.id).toEqual('job-9');
            expect(interval?.intervalMs).toEqual(1800000);
            expect(named?.name).toEqual('Nightly named');
        } finally {
            (globalThis as any).fetch = originalFetch;
        }
    }
}
