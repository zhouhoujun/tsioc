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

    @Test('untitled sessions use the human fallback label instead of truncated ids')
    async untitledSessionLabels() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const messages = [
            { messageId: 'm1', sessionId: 'fork-abcdefghij', fromSessionId: 'fork-sender-123456', content: 'hello from a fork', createdAt: BASE_TIME }
        ];
        const { service } = serviceStub({
            listWithStats: async () => ({ messages, scannedSessions: 2 })
        });
        const catalog = {
            list: async () => [
                { id: 'fork-abcdefghij', projectId: 'p1', title: '' },
                { id: 'fork-sender-123456', projectId: 'p1', title: '   ' }
            ],
            route: (project: string, id: string) => `/server/${project}/session/${id}`
        };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebTeamsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            const target = root.querySelector('.agent-web-teams-target') as HTMLSelectElement;
            const optionLabels = Array.from(target.options).map(option => (option.textContent || '').trim());
            expect(optionLabels[0].startsWith('Choose a session')).toEqual(true);
            expect(optionLabels.slice(1)).toEqual(['New session', 'New session']);
            const groupTitle = root.querySelector('.agent-web-team-group-head .agent-web-team-group-title') as HTMLElement;
            expect((groupTitle.textContent || '').trim()).toEqual('New session');
            const from = root.querySelector('.agent-web-team-from') as HTMLElement;
            expect((from.textContent || '').trim()).toContain('New session');
            const text = pageText(root);
            expect(text).not.toContain('fork-');
            expect(text).not.toContain('fork-abc…');
        } finally {
            await ctx.close();
            dom.window.close();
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

    @Test('the composer sends cross-session messages and refreshes the list')
    async composerSends() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const sent: Array<{ sessionId: string; text: string; options: any }> = [];
        let lists = 0;
        const { service } = serviceStub({
            listWithStats: async () => {
                lists += 1;
                return { messages: MESSAGES.map(message => ({ ...message })), scannedSessions: 7 };
            },
            send: async (sessionId: string, text: string, options: any) => {
                sent.push({ sessionId, text, options });
                return { sessionId, messageId: 'm-new', woken: options?.wake === true };
            }
        });
        const catalog = {
            list: async () => SESSIONS.map(session => ({ ...session })),
            route: (project: string, id: string) => `/server/${project}/session/${id}`
        };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebTeamsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            const target = root.querySelector('.agent-web-teams-target') as HTMLSelectElement;
            expect(!!target).toEqual(true);
            expect(target.options[0].textContent || '').toContain('Choose a session');
            expect(target.options.length).toEqual(SESSIONS.length + 1);

            // A target is required: the button stays disabled and Enter reports it.
            const sendButton = root.querySelector('.agent-web-teams-send-button') as HTMLButtonElement;
            expect(sendButton.disabled).toEqual(true);
            const emptyDraft = root.querySelector('.agent-web-teams-draft') as HTMLInputElement;
            emptyDraft.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            await settle();
            expect(pageText(root)).toContain('Choose a session first.');
            expect(sent.length).toEqual(0);

            target.value = 's2';
            target.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
            const draft = root.querySelector('.agent-web-teams-draft') as HTMLInputElement;
            draft.value = 'Ping from the web console';
            draft.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            await settle();
            (root.querySelector('.agent-web-teams-send-button') as HTMLButtonElement).click();
            await settle();
            expect(sent[0]).toEqual({ sessionId: 's2', text: 'Ping from the web console', options: { wake: false } });
            expect(pageText(root)).toContain('Sent to Second project session.');
            expect(lists).toBeGreaterThan(1);
            expect((root.querySelector('.agent-web-teams-draft') as HTMLInputElement).value).toEqual('');

            // Enter sends too, and the wake flag travels with the request.
            (root.querySelector('.agent-web-teams-target') as HTMLSelectElement).value = 's1';
            (root.querySelector('.agent-web-teams-target') as HTMLSelectElement).dispatchEvent(new dom.window.Event('change', { bubbles: true }));
            const wake = root.querySelector('.agent-web-teams-wake input') as HTMLInputElement;
            wake.checked = true;
            wake.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
            const nextDraft = root.querySelector('.agent-web-teams-draft') as HTMLInputElement;
            nextDraft.value = 'Wake them up';
            nextDraft.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            nextDraft.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            await settle();
            expect(sent[1]).toEqual({ sessionId: 's1', text: 'Wake them up', options: { wake: true } });
            expect(pageText(root)).toContain('Sent to Alpha workspace and started a turn.');
        } finally {
            await ctx.close();
        }
    }

    @Test('loads older messages page by page when the gateway reports more')
    async paginatesMessages() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const all = Array.from({ length: 105 }, (_value, index) => ({
            messageId: `p${index}`,
            sessionId: 's1',
            content: `paged message ${index}`,
            createdAt: BASE_TIME + index * 1000
        }));
        const calls: Array<{ limit: number; offset: number }> = [];
        const service = {
            listWithStats: async (limit: number, offset = 0) => {
                calls.push({ limit, offset });
                return {
                    messages: all.slice().reverse().slice(offset, offset + limit).map(message => ({ ...message })),
                    scannedSessions: 2,
                    total: all.length
                };
            },
            send: async () => ({ sessionId: 's1', messageId: '', woken: false })
        };
        const catalog = { list: async () => [{ id: 's1', projectId: 'p1', title: 'Alpha workspace' }], route: () => '/' };
        const ctx = await mountPage(service, catalog, dom);
        try {
            const ref = ctx.runners.getRef(AgentWebTeamsPageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            expect(rowsOf(root).length).toEqual(100);
            const loadMore = root.querySelector('.agent-web-teams-load-more') as HTMLButtonElement;
            expect(!!loadMore).toEqual(true);
            expect((loadMore.textContent || '')).toContain('Load older messages (100 / 105)');
            expect(pageText(root)).toContain('105 messages · 2 sessions scanned');

            loadMore.click();
            await settle();
            expect(calls.map(call => ({ limit: call.limit, offset: call.offset }))).toEqual([
                { limit: 100, offset: 0 },
                { limit: 100, offset: 100 }
            ]);
            expect(rowsOf(root).length).toEqual(105);
            expect(root.querySelector('.agent-web-teams-load-more')).toBeFalsy();
            expect(pageText(root)).toContain('paged message 0');
        } finally {
            await ctx.close();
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
                        scannedSessions: '4',
                        total: '9'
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
            expect(page.total).toEqual(9);
            expect(calls[0]).toEqual({ method: 'session.message.list', params: { limit: 200 } });
            await service.listWithStats(50, 25);
            expect(calls[1]).toEqual({ method: 'session.message.list', params: { limit: 50, offset: 25 } });
            expect((await service.list()).map(message => message.messageId)).toEqual(['m1']);
            const delivered = await service.send('s2', '  ping  ', { wake: true });
            expect(delivered).toEqual({ sessionId: 's2', messageId: '', woken: false });
            expect(calls[calls.length - 1]).toEqual({
                method: 'session.message.send',
                params: { sessionId: 's2', text: 'ping', wake: true }
            });
        } finally {
            (globalThis as any).fetch = originalFetch;
        }
    }
}
