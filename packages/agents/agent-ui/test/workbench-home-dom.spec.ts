import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { Router } from '@tsdi/components/router';
import { AgentWebHomePageComponent } from '../web/pages/home.page';
import { AgentWebSessionCatalogService } from '../web-console/session-catalog';
import { AgentWebWorkspaceService } from '../web-console/workspace-service';
import { AGENT_WEB_CONFIG } from '../web-console/web-config';
import { AGENT_DIRECTORY_BROWSER } from '../src/AgentDirectoryBrowser';

@Suite('workbench home DOM')
export class WorkbenchHomeDomTest {
    @Test('renders projects, filters and routes from actual DOM events')
    async home() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const routes: string[] = [];
        const localeState = { locale: 'en' };
        const sessions = [
            { id: 'one', title: 'Alpha', projectId: '/first', lastActiveAt: Date.now(), pinned: false, archived: false },
            { id: 'two', title: 'Beta', projectId: '/second', lastActiveAt: Date.now(), pinned: false, archived: false }
        ];
        const pinned: Array<[string, boolean]> = [];
        const ctx = await Application.run(AgentWebHomePageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: Router, useValue: { navigateByUrl: async (url: string) => { routes.push(url); } } },
                { provide: AgentWebSessionCatalogService, useValue: {
                    list: async () => sessions,
                    route: (project: string, id: string) => `${project}/${id}`,
                    create: async () => sessions[0],
                    setPinned: async (id: string, value: boolean) => { pinned.push([id, value]); },
                    setArchived: async () => undefined,
                    setTitle: async () => undefined
                } },
                { provide: AGENT_WEB_CONFIG, useValue: { localeState } },
                { provide: AGENT_DIRECTORY_BROWSER, useValue: { roots: async () => [], browse: async () => ({ root: '', path: '', entries: [] }), addRoot: async () => [], removeRoot: async () => [] } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebHomePageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
            await settle();
            expect(root.textContent).toContain('Alpha');
            expect(root.querySelectorAll('.home-project').length).toBe(3);
            expect(root.querySelectorAll('.ui-truncated-text').length).toBeGreaterThan(0);
            const projectIcons = Array.from(root.querySelectorAll('.home-project-icon')) as HTMLElement[];
            expect(projectIcons[0].getAttribute('style')).toContain('hsl(');
            const hues = projectIcons.map(node => /hsl\((\d+)/.exec(node.getAttribute('style') || '')?.[1]);
            expect(new Set(hues).size).toBeGreaterThan(1);
            expect(root.querySelectorAll('.home-session-hover .ui-hover-card-content').length).toBeGreaterThan(0);
            const homeActionButtons = Array.from(root.querySelectorAll('.home-actions button')) as HTMLElement[];
            expect(homeActionButtons.length).toBeGreaterThan(0);
            for (const button of homeActionButtons) {
                const icon = button.querySelector('icon.tsdi-icon') as HTMLElement | null;
                expect(!!icon).toEqual(true);
                expect(!!icon?.getAttribute('data-icon')).toEqual(true);
                expect(icon?.querySelectorAll('svg.tsdi-icon-svg path').length).toBeGreaterThan(0);
            }
            expect(Array.from(root.querySelectorAll('.home-actions icon')).map(icon => icon.getAttribute('data-icon')))
                .toEqual(expect.arrayContaining(['settings', 'help', 'folder-plus', 'users', 'sessions', 'context']));
            expect((root.querySelector('.home-primary icon') as HTMLElement | null)?.getAttribute('data-icon')).toEqual('plus');

            const addProject = Array.from(root.querySelectorAll('.home-actions button'))
                .find(button => button.textContent?.includes('Add project')) as HTMLElement | undefined;
            addProject?.click();
            await settle();
            const addDialog = root.querySelector('.agent-web-dialog.dialog-panel') as HTMLElement;
            expect(!!addDialog).toEqual(true);
            expect(!!addDialog.querySelector('.agent-web-manage-input')).toEqual(true);
            (addDialog.querySelector('.dialog-close') as HTMLButtonElement).click();
            await settle();
            expect(root.querySelector('.agent-web-dialog')).toEqual(null);

            const firstSession = root.querySelector('.home-session') as HTMLElement;
            firstSession.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 30 }));
            await settle();
            const menu = root.querySelector('.ui-context-menu') as HTMLElement;
            expect(menu).toBeTruthy();
            expect(menu.hasAttribute('hidden')).toEqual(false);
            const menuItems = Array.from(menu.querySelectorAll('.ui-context-menu-item')) as HTMLElement[];
            expect(menuItems.map(item => item.textContent)).toEqual(['Pin', 'Rename', 'Archive']);
            menuItems[0].click();
            await settle();
            expect(pinned).toEqual([['one', true]]);
            expect((root.querySelector('.ui-context-menu') as HTMLElement).hasAttribute('hidden')).toEqual(true);
            const badgeBefore = (root.querySelector('.agent-web-home-badge') as HTMLElement | null)?.textContent || '';
            expect(badgeBefore).toContain('2 sessions');
            const search = root.querySelector('.home-search') as HTMLInputElement;
            search.value = 'Beta';
            search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            await settle();
            expect(root.textContent).not.toContain('Alpha');
            expect(root.textContent).toContain('Beta');
            const badgeAfter = (root.querySelector('.agent-web-home-badge') as HTMLElement | null)?.textContent || '';
            expect(badgeAfter).toContain('2 sessions');
            expect(badgeAfter).not.toContain('1 session');
            (root.querySelector('.home-session') as HTMLElement).click();
            await settle();
            expect(routes).toEqual(['/second/two']);
            const automationsButton = Array.from(root.querySelectorAll('.home-actions button'))
                .find(button => button.textContent?.includes('Automations')) as HTMLElement | undefined;
            automationsButton?.click();
            await settle();
            expect(routes).toEqual(['/second/two', '/automations']);
            const helpButton = Array.from(root.querySelectorAll('.home-actions button'))
                .find(button => button.textContent?.includes('Help')) as HTMLElement | undefined;
            helpButton?.click();
            await settle();
            expect(root.querySelectorAll('.agent-web-help ui-kbd').length).toBeGreaterThan(0);
            // The key cap already renders the shortcut; the description must
            // not repeat it ("Ctrl+K  Ctrl K — search…").
            const helpText = root.querySelector('.agent-web-help')?.textContent || '';
            expect(helpText).not.toContain('Ctrl K —');
            expect(helpText).toContain('Search sessions, messages and commands');
            ref.instance.config.localeState.locale = 'zh-CN';
            await settle();
            expect(root.textContent).toContain('新建会话');
            expect(root.textContent).toContain('添加项目');
            expect(root.textContent).toContain('定时任务');
            expect(root.textContent).not.toContain('Add project');
            expect(root.textContent).toContain('刚刚');
            expect(root.textContent).not.toContain('<1m');
        } finally {
            await ctx.close();
            dom.window.close();
        }
    }

    @Test('project context menu opens settings and creates a session in that workspace')
    async projectContextMenu() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const routes: string[] = [];
        const createdWorkspaces: Array<string | undefined> = [];
        const sessions = [
            { id: 'one', title: 'Alpha', projectId: 'workspace:/first', workspace: '/first', lastActiveAt: Date.now(), pinned: false, archived: false },
            { id: 'two', title: 'Beta', projectId: 'workspace:/second', workspace: '/second', lastActiveAt: Date.now() - 1000, pinned: false, archived: false }
        ];
        const ctx = await Application.run(AgentWebHomePageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: Router, useValue: { navigateByUrl: async (url: string) => { routes.push(url); } } },
                { provide: AgentWebSessionCatalogService, useValue: {
                    list: async () => sessions,
                    route: (project: string, id: string) => `${project}/${id}`,
                    create: async (workspace?: string) => {
                        createdWorkspaces.push(workspace);
                        return { id: 'fresh', title: 'Fresh', projectId: 'workspace:/first', workspace: '/first', lastActiveAt: Date.now() } as any;
                    },
                    setPinned: async () => undefined,
                    setArchived: async () => undefined,
                    setTitle: async () => undefined
                } },
                { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale: 'en' } } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebHomePageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
            await settle();
            const project = Array.from(root.querySelectorAll('.home-project'))
                .find(button => (button.textContent || '').includes('first')) as HTMLElement;
            expect(!!project).toEqual(true);
            project.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 20 }));
            await settle();
            const menu = root.querySelector('.ui-context-menu[aria-label="Projects"]') as HTMLElement;
            expect(!!menu).toEqual(true);
            expect(menu.hasAttribute('hidden')).toEqual(false);
            const items = Array.from(menu.querySelectorAll('.ui-context-menu-item')) as HTMLElement[];
            expect(items.map(item => item.textContent)).toEqual(['New session', 'Project settings']);
            items[1].click();
            await settle();
            expect(routes).toEqual(['/settings/project?workspace=%2Ffirst']);

            project.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 20 }));
            await settle();
            (Array.from(menu.querySelectorAll('.ui-context-menu-item')) as HTMLElement[])[0].click();
            await settle();
            expect(createdWorkspaces).toEqual(['/first']);
            expect(routes[routes.length - 1]).toEqual('workspace:/first/fresh');
        } finally {
            await ctx.close();
            dom.window.close();
        }
    }

    @Test('shows pending approvals per session and opens it from the attention chip')
    async pendingApprovals() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const routes: string[] = [];
        const sessions = [
            { id: 'one', title: 'Alpha', projectId: '/first', lastActiveAt: Date.now(), pinned: false, archived: false },
            { id: 'two', title: 'Beta', projectId: '/second', lastActiveAt: Date.now() - 1000, pinned: false, archived: false }
        ];
        const ctx = await Application.run(AgentWebHomePageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: Router, useValue: { navigateByUrl: async (url: string) => { routes.push(url); } } },
                { provide: AgentWebSessionCatalogService, useValue: {
                    list: async () => sessions,
                    route: (project: string, id: string) => `${project}/${id}`,
                    create: async () => sessions[0],
                    setPinned: async () => undefined,
                    setArchived: async () => undefined,
                    setTitle: async () => undefined,
                    pendingApprovals: async () => [{ id: 'req-1', sessionId: 'two', toolName: 'terminal', summary: 'run ls' }]
                } },
                { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale: 'en' } } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebHomePageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
            await settle();
            const badges = Array.from(root.querySelectorAll('.home-session-attention')) as HTMLElement[];
            expect(badges.length).toEqual(1);
            expect(badges[0].textContent).toEqual('1 approvals');
            expect((badges[0].closest('.home-session') as HTMLElement).textContent).toContain('Beta');
            const chip = root.querySelector('.home-signal.is-attention') as HTMLElement;
            expect(!!chip).toEqual(true);
            expect(chip.textContent).toContain('1 approvals');
            chip.click();
            await settle();
            expect(routes).toEqual(['/second/two']);
        } finally {
            await ctx.close();
            dom.window.close();
        }
    }

    @Test('renders persisted project names, colors and icons in Home and manage rows')
    async projectMetadataDom() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const sessions = [
            { id: 'one', title: 'Alpha', projectId: 'workspace:/first', workspace: '/first', lastActiveAt: Date.now(), pinned: false, archived: false },
            { id: 'two', title: 'Beta', projectId: 'workspace:/second', workspace: '/second', lastActiveAt: Date.now() - 1000, pinned: false, archived: false }
        ];
        const requests: string[] = [];
        const ctx = await Application.run(AgentWebHomePageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: Router, useValue: { navigateByUrl: async () => undefined } },
                { provide: AgentWebSessionCatalogService, useValue: {
                    list: async () => sessions,
                    route: (project: string, id: string) => `${project}/${id}`,
                    create: async () => sessions[0],
                    setPinned: async () => undefined,
                    setArchived: async () => undefined,
                    setTitle: async () => undefined
                } },
                { provide: AgentWebWorkspaceService, useValue: {
                    projectMetadata: async (workspace: string) => {
                        requests.push(workspace);
                        if (workspace === '/first') {
                            return { name: 'Acme', color: '#123456', icon: 'https://example.test/icon.png' };
                        }
                        return { name: 'Beta Renamed', color: '#abcdef', icon: '★' };
                    }
                } },
                { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale: 'en' } } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebHomePageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
            await settle();
            expect(requests.sort()).toEqual(['/first', '/second']);
            const labels = Array.from(root.querySelectorAll('.home-project-label .ui-truncated-text'))
                .map(node => (node.textContent || '').trim());
            expect(labels).toEqual(expect.arrayContaining(['Acme', 'Beta Renamed']));
            expect(root.textContent).not.toContain('workspace:');
            const projectButtons = Array.from(root.querySelectorAll('.home-project')) as HTMLElement[];
            const acme = projectButtons.find(button => (button.textContent || '').includes('Acme'))!;
            const acmeIcon = acme.querySelector('.home-project-icon') as HTMLElement;
            expect(acmeIcon.getAttribute('style')).toContain('background:#123456');
            const image = acme.querySelector('img.home-project-icon-image') as HTMLImageElement;
            expect(image.getAttribute('src')).toEqual('https://example.test/icon.png');
            const beta = projectButtons.find(button => (button.textContent || '').includes('Beta Renamed'))!;
            expect((beta.querySelector('.home-project-icon') as HTMLElement).textContent).toContain('★');
            expect((beta.querySelector('.home-project-icon') as HTMLElement).getAttribute('style')).toContain('background:#abcdef');
            // Session hover card exposes the named project, not the raw workspace path.
            expect(root.textContent).toContain('Acme');
            const manageButton = Array.from(root.querySelectorAll('.home-actions button'))
                .find(button => button.textContent?.includes('Manage sessions')) as HTMLElement | undefined;
            manageButton?.click();
            await settle();
            const metaLabels = Array.from(root.querySelectorAll('.agent-web-manage-meta')).map(node => (node.textContent || '').trim());
            expect(metaLabels).toEqual(expect.arrayContaining(['Acme', 'Beta Renamed']));
            const labelTexts = Array.from(root.querySelectorAll('.home-project-label'))
                .map(node => (node.textContent || '').trim());
            expect(labelTexts).toEqual(expect.arrayContaining(['Acme', 'Beta Renamed']));
            expect(labelTexts.join(' ')).not.toContain('/first');
            expect(labelTexts.join(' ')).not.toContain('/second');
        } finally {
            await ctx.close();
            dom.window.close();
        }
    }

    @Test('refreshes the session list when the window regains focus')
    async refreshOnFocus() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        let calls = 0;
        const sessions = [
            { id: 'one', title: 'Alpha', projectId: '/first', lastActiveAt: Date.now(), pinned: false, archived: false }
        ];
        const previousDocument = (globalThis as any).document;
        const previousWindow = (globalThis as any).window;
        (globalThis as any).document = dom.window.document;
        (globalThis as any).window = dom.window;
        const ctx = await Application.run(AgentWebHomePageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: Router, useValue: { navigateByUrl: async () => undefined } },
                { provide: AgentWebSessionCatalogService, useValue: {
                    list: async () => { calls += 1; return sessions.map(session => ({ ...session })); },
                    route: (project: string, id: string) => `${project}/${id}`,
                    create: async () => sessions[0],
                    setPinned: async () => undefined,
                    setArchived: async () => undefined,
                    setTitle: async () => undefined
                } },
                { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale: 'en' } } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebHomePageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
            await settle();
            expect(calls).toEqual(1);
            expect(root.textContent).not.toContain('Created elsewhere');
            sessions.push({ id: 'two', title: 'Created elsewhere', projectId: '/first', lastActiveAt: Date.now() + 1000, pinned: false, archived: false });
            dom.window.dispatchEvent(new dom.window.Event('focus'));
            await settle();
            expect(calls).toEqual(2);
            expect(root.textContent).toContain('Created elsewhere');
            expect(root.textContent).toContain('2 sessions');
        } finally {
            await ctx.close();
            (globalThis as any).document = previousDocument;
            (globalThis as any).window = previousWindow;
            dom.window.close();
        }
    }

    @Test('context-menu rename loads the manage list with the rename input active')
    async contextRenameLoadsManageList() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const sessions = [
            { id: 'one', title: 'Alpha', projectId: '/first', lastActiveAt: Date.now(), pinned: false, archived: false }
        ];
        const ctx = await Application.run(AgentWebHomePageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: Router, useValue: { navigateByUrl: async () => undefined } },
                { provide: AgentWebSessionCatalogService, useValue: {
                    list: async () => sessions,
                    route: (project: string, id: string) => `${project}/${id}`,
                    create: async () => sessions[0],
                    setPinned: async () => undefined,
                    setArchived: async () => undefined,
                    setTitle: async () => undefined
                } },
                { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale: 'en' } } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebHomePageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
            await settle();
            const firstSession = root.querySelector('.home-session') as HTMLElement;
            firstSession.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 30 }));
            await settle();
            const rename = Array.from(root.querySelectorAll('.ui-context-menu-item'))
                .find(item => (item.textContent || '').trim() === 'Rename') as HTMLElement | undefined;
            rename?.click();
            await settle();
            const input = root.querySelector('.agent-web-manage-rename') as HTMLInputElement | null;
            expect(!!input).toEqual(true);
            expect(input?.value).toEqual('Alpha');
            expect(root.querySelector('.agent-web-manage')?.textContent || '').not.toContain('No sessions');
        } finally {
            await ctx.close();
            dom.window.close();
        }
    }

    @Test('manage sessions shows the project label instead of the raw workspace key')
    async manageMetaLabel() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const sessions = [
            { id: 'one', title: 'Alpha', projectId: 'workspace:/tmp/ws', lastActiveAt: Date.now(), pinned: false, archived: false }
        ];
        const ctx = await Application.run(AgentWebHomePageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: Router, useValue: { navigateByUrl: async () => undefined } },
                { provide: AgentWebSessionCatalogService, useValue: {
                    list: async () => sessions,
                    route: (project: string, id: string) => `${project}/${id}`,
                    create: async () => sessions[0],
                    setPinned: async () => undefined,
                    setArchived: async () => undefined,
                    setTitle: async () => undefined
                } },
                { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale: 'en' } } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebHomePageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
            await settle();
            const manageButton = Array.from(root.querySelectorAll('.home-actions button'))
                .find(button => button.textContent?.includes('Manage sessions')) as HTMLElement | undefined;
            manageButton?.click();
            await settle();
            const meta = root.querySelector('.agent-web-manage-meta') as HTMLElement;
            expect((meta.textContent || '').trim()).toEqual('ws');
            expect(root.textContent || '').not.toContain('workspace:/tmp/ws');
        } finally {
            await ctx.close();
            dom.window.close();
        }
    }

    @Test('renders an untitled session with a human label instead of its id')
    async untitledSessionTitle() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const sessions = [
            { id: 'chat1234567890', title: '', projectId: '/app', lastActiveAt: Date.now(), pinned: false, archived: false }
        ];
        const ctx = await Application.run(AgentWebHomePageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: Router, useValue: { navigateByUrl: async () => undefined } },
                { provide: AgentWebSessionCatalogService, useValue: {
                    list: async () => sessions,
                    route: (project: string, id: string) => `${project}/${id}`,
                    create: async () => sessions[0],
                    setPinned: async () => undefined,
                    setArchived: async () => undefined,
                    setTitle: async () => undefined
                } },
                { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale: 'en' } } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebHomePageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
            await settle();
            const rowText = (root.querySelector('.home-session') as HTMLElement | null)?.textContent || '';
            expect(rowText).toContain('New session');
            expect(rowText).not.toContain('chat1234567890');
            expect(root.textContent).toContain('1 project');
            expect(root.textContent).not.toContain('1 projects');
        } finally {
            await ctx.close();
            dom.window.close();
        }
    }
    @Test('shows scoped workspace, git and recent activity in the project hover card')
    async projectHoverDataDom() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const sessions = [
            { id: 'one', title: 'Alpha', projectId: 'workspace:/first', workspace: '/first', lastActiveAt: Date.now() - 120000, pinned: false, archived: false },
            { id: 'two', title: 'Beta', projectId: 'workspace:/second', workspace: '/second', lastActiveAt: Date.now() - 1000000, pinned: false, archived: false }
        ];
        const requests: string[] = [];
        const ctx = await Application.run(AgentWebHomePageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: Router, useValue: { navigateByUrl: async () => undefined } },
                { provide: AgentWebSessionCatalogService, useValue: {
                    list: async () => sessions,
                    route: (project: string, id: string) => `${project}/${id}`,
                    create: async () => sessions[0],
                    setPinned: async () => undefined,
                    setArchived: async () => undefined,
                    setTitle: async () => undefined
                } },
                { provide: AgentWebWorkspaceService, useValue: {
                    info: async (workspace: string) => {
                        requests.push(workspace);
                        if (workspace === '/first') {
                            return { workspace, git: { available: true, branch: 'main', modified: 2 }, metadata: { name: 'Acme' } };
                        }
                        return { workspace, git: { available: false, modified: 0 }, metadata: { name: 'Beta Renamed' } };
                    }
                } },
                { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale: 'en' } } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebHomePageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
            await settle();
            expect(requests.sort()).toEqual(['/first', '/second']);
            const rows = Array.from(root.querySelectorAll('.home-project')) as HTMLElement[];
            const acme = rows.find(row => (row.textContent || '').includes('Acme'))!;
            const beta = rows.find(row => (row.textContent || '').includes('Beta Renamed'))!;
            expect(!!acme && !!beta).toEqual(true);
            const acmeHover = (acme.querySelector('.ui-hover-card-content')?.textContent || '').replace(/\s+/g, ' ');
            const betaHover = (beta.querySelector('.ui-hover-card-content')?.textContent || '').replace(/\s+/g, ' ');
            expect(acmeHover).toContain('Acme');
            expect(acmeHover).toContain('/first');
            expect(acmeHover).toContain('Git branch: main · 2 changed files');
            expect(/Last active \d+m/.test(acmeHover)).toEqual(true);
            expect(acmeHover).not.toContain('/second');
            expect(betaHover).toContain('/second');
            expect(betaHover).toContain('Not a Git workspace');
            expect(betaHover).not.toContain('/first');
            const acmeLabel = (acme.querySelector('.home-project-label')?.textContent || '').trim();
            expect(acmeLabel).toEqual('Acme');
            ref.instance.config.localeState.locale = 'zh-CN';
            await settle();
            const acmeZh = (acme.querySelector('.ui-hover-card-content')?.textContent || '').replace(/\s+/g, ' ');
            expect(acmeZh).toContain('Git 分支');
            expect(acmeZh).toContain('最近活动');
            expect(acmeZh).not.toContain('Git branch');
        } finally {
            await ctx.close();
            dom.window.close();
        }
    }

}
