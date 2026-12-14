import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { Router } from '@tsdi/components/router';
import { AgentWebTeamsPageComponent } from '../web/pages/teams.page';
import { createAgentWebTranslator, setAgentWebDocumentTitle } from '../web/web-i18n';
import { AgentWebTeamsService, type AgentWebCrossSessionMessage } from '../web-console/teams-data';
import { AgentWebSessionCatalogService } from '../web-console/session-catalog';
import { AGENT_WEB_CONFIG } from '../web-console/web-config';

const BASE_TIME = new Date(2026, 11, 13, 10, 0, 0).getTime();

const MESSAGES: AgentWebCrossSessionMessage[] = [
    { messageId: 'm1', sessionId: 's1', fromSessionId: 's2', content: 'Handoff: parity review passed', createdAt: BASE_TIME + 3000 },
    { messageId: 'm2', sessionId: 's1', fromSessionId: 's3', content: 'Second note from a sibling', createdAt: BASE_TIME + 2000 },
    { messageId: 'm3', sessionId: 's2', content: 'Standalone team note', createdAt: BASE_TIME + 1000 }
];

const SESSIONS = [
    { id: 's1', projectId: 'p1', title: 'Alpha workspace' },
    { id: 's2', projectId: 'p2', title: 'Second project session' },
    // Archived sessions still send and receive cross-session messages.
    { id: 's3', projectId: 'p1', title: 'Archived sibling', archived: true }
];

function serviceStub(overrides: Record<string, any> = {}) {
    const service = {
        listWithStats: async () => ({ messages: MESSAGES.map(message => ({ ...message })), scannedSessions: 7 }),
        list: async () => MESSAGES.map(message => ({ ...message })),
        ...overrides
    };
    return { service };
}

async function mountPage(service: any, catalog: any, dom: any, locale = 'en') {
    return Application.run(AgentWebTeamsPageComponent, {
        deps: [ComponentsModule, HtmlTemplateModule],
        providers: [
            { provide: DOCUMENT, useValue: dom.window.document },
            { provide: Router, useValue: { navigateByUrl: async () => true } },
            { provide: AgentWebTeamsService, useValue: service },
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
    return [...root.querySelectorAll('.agent-web-team-message')] as HTMLElement[];
}

function groupsOf(root: HTMLElement): HTMLElement[] {
    return [...root.querySelectorAll('.agent-web-team-group')] as HTMLElement[];
}

function pageText(root: HTMLElement): string {
    return (root.textContent || '').replace(/\s+/g, ' ');
}

@Suite('web teams page')
export class AgentWebTeamsPageTest {

    @Test('groups cross-session messages by target session with human titles')
    async groupsMessages() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const { service } = serviceStub();
        const listOptions: any[] = [];
        const navigated: string[] = [];
        const catalog = {
            list: async (options?: any) => {
                listOptions.push(options);
                return SESSIONS.map(session => ({ ...session }));
            },
            route: (project: string, id: string) => `/server/${project}/session/${id}`
        };
        const ctx = await Application.run(AgentWebTeamsPageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                {
                    provide: Router,
                    useValue: { navigateByUrl: async (url: string) => { navigated.push(url); return true; } }
                },
                { provide: AgentWebTeamsService, useValue: service },
                { provide: AgentWebSessionCatalogService, useValue: catalog },
                { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale: 'en' } } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebTeamsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();

            // Newest target session leads; the gateway's scanned count is shown
            // instead of being inferred from the returned rows.
            expect(groupsOf(root).map(group => group.getAttribute('data-team-session'))).toEqual(['s1', 's2']);
            expect(pageText(root)).toContain('Alpha workspace');
            expect(pageText(root)).toContain('Second project session');
            expect(pageText(root)).toContain('2 messages');
            expect(pageText(root)).toContain('1 message');
            expect(pageText(root)).toContain('3 messages · 7 sessions scanned');
            expect(listOptions[0]).toEqual({ includeArchived: true });

            // Sender labels use session titles, including archived siblings.
            expect(rowsOf(root).length).toEqual(3);
            expect(rowsOf(root)[0].textContent || '').toContain('from Second project session');
            expect(rowsOf(root)[1].textContent || '').toContain('from Archived sibling');
            expect(rowsOf(root)[2].textContent || '').toContain('Standalone team note');

            // Clicking a message opens its target session in the right project.
            rowsOf(root)[2].click();
            await settle();
            expect(navigated).toEqual(['/server/p2/session/s2']);

            // The group header is a second navigation affordance.
            groupsOf(root)[0].querySelector('.agent-web-team-group-open')?.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
            await settle();
            expect(navigated).toEqual(['/server/p2/session/s2', '/server/p1/session/s1']);
        } finally {
            await ctx.close();
        }
    }

    @Test('search filters by content, sender title and target session')
    async searchFilter() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const { service } = serviceStub();
        const catalog = {
            list: async () => SESSIONS.map(session => ({ ...session })),
            route: () => '/'
        };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebTeamsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            const search = root.querySelector('.agent-web-teams-search') as HTMLInputElement;
            expect(!!search).toEqual(true);

            search.value = 'archived sibling';
            search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            await settle();
            expect(rowsOf(root).length).toEqual(1);
            expect(groupsOf(root).map(group => group.getAttribute('data-team-session'))).toEqual(['s1']);
            expect(pageText(root)).toContain('1 / 3');

            search.value = 'standalone';
            search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            await settle();
            expect(rowsOf(root).length).toEqual(1);
            expect(groupsOf(root).map(group => group.getAttribute('data-team-session'))).toEqual(['s2']);

            search.value = 'no-such-message';
            search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            await settle();
            expect(rowsOf(root).length).toEqual(0);
            expect(pageText(root)).toContain('No cross-session messages match this search.');
        } finally {
            await ctx.close();
        }
    }

    @Test('sessions missing from the catalog fall back to a short id')
    async unknownSessionFallback() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const { service } = serviceStub({
            listWithStats: async () => ({
                messages: [
                    { messageId: 'm9', sessionId: 'session-without-title', fromSessionId: 'deleted-sibling', content: 'orphan note', createdAt: BASE_TIME }
                ],
                scannedSessions: 1
            })
        });
        const catalog = { list: async () => [], route: () => '/' };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebTeamsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            const text = pageText(root);
            // Long ids are shortened, never hidden behind a fake title.
            expect(text).toContain('session-…');
            expect(text).toContain('from deleted-…');
        } finally {
            await ctx.close();
        }
    }

    @Test('empty and error states are distinct')
    async emptyAndError() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const catalog = { list: async () => [], route: () => '/' };
        const empty = serviceStub({ listWithStats: async () => ({ messages: [], scannedSessions: 0 }) });
        const ctx = await mountPage(empty.service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebTeamsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            expect(pageText(root)).toContain('No cross-session messages yet.');
            expect(root.querySelector('.agent-web-teams-search')).toBeNull();
        } finally {
            await ctx.close();
        }

        const failing = serviceStub({ listWithStats: async () => { throw new Error('Cross-session messaging is disabled'); } });
        const ctx2 = await mountPage(failing.service, catalog, new JSDOM('<!doctype html><html><body></body></html>'));
        try {
            const ref2 = ctx2.runners.getRef(AgentWebTeamsPageComponent) as any;
            const root2 = ref2.hostView.rootNodes[0] as HTMLElement;
            await settle();
            expect(pageText(root2)).toContain('Cross-session messaging is disabled');
            // An error is not presented as an empty inbox.
            expect(pageText(root2)).not.toContain('No cross-session messages yet.');
        } finally {
            await ctx2.close();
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
            expect(dom.window.document.title).toEqual('Teams · TSDI Agent');
            setAgentWebDocumentTitle(createAgentWebTranslator('zh-CN'), 'teams');
            expect(dom.window.document.title).toEqual('协作 · TSDI Agent');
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
        const { service } = serviceStub({
            listWithStats: async () => {
                calls += 1;
                return { messages: MESSAGES.map(message => ({ ...message })), scannedSessions: 7 };
            }
        });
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

    @Test('the data service maps RPC rows and clamps the limit')
    async dataService() {
        const originalFetch = (globalThis as any).fetch;
        const calls: Array<{ method: string; params: any }> = [];
        (globalThis as any).fetch = async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            calls.push({ method: body.method, params: body.params });
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    jsonrpc: '2.0',
                    id: body.id,
                    result: {
                        messages: [{ messageId: 'm1', sessionId: 's1', fromSessionId: 's2', content: 'ping', createdAt: '5' }],
                        scannedSessions: '4'
                    }
                })
            };
        };
        try {
            const service = new AgentWebTeamsService({ baseUrl: 'http://gateway' } as any);
            const page = await service.listWithStats(1000);
            expect(page.messages.map(message => message.messageId)).toEqual(['m1']);
            expect(page.messages[0].createdAt).toEqual(5);
            expect(page.scannedSessions).toEqual(4);
            expect(calls[0]).toEqual({ method: 'session.message.list', params: { limit: 200 } });
            expect((await service.list()).map(message => message.messageId)).toEqual(['m1']);
        } finally {
            (globalThis as any).fetch = originalFetch;
        }
    }
}
