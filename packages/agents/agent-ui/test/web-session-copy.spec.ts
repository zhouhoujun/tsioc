import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentWebShellComponent } from '../web/shell';
import { createAgentWebTranslator } from '../web/web-i18n';
import {
    buildAgentWebSessionCopyItems,
    copyableAgentWebSessionTitle
} from '../src/AgentSessionCopyModel';
import {
    copyAgentWebSessionItem,
    writeAgentWebClipboard,
    type AgentWebClipboardEnvironment
} from '../web-console/clipboard';

function route(projectId: string, sessionId: string): string {
    const encoded = Buffer.from(projectId, 'utf8').toString('base64')
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
    return `/server/${encoded}/session/${sessionId}`;
}

function createShell(initialUrl: string, sessions: Array<{ id: string; title: string; projectId: string; lastActiveAt: number }>) {
    const router: any = {
        url: initialUrl,
        navigated: true,
        events: { subscribe: () => ({ unsubscribe: () => undefined }) },
        navigateByUrl: async (url: string) => { router.url = url; return true; }
    };
    const catalog: any = {
        list: async () => sessions,
        create: async () => ({ id: 'new-session', title: 'New session', projectId: 'workspace', lastActiveAt: 3 }),
        route,
        search: async () => [],
        pendingApprovalCount: async () => 0
    };
    const consoleHost: any = { command: async () => true, hasConsole: false };
    const workspace: any = { search: async () => [] };
    const shell = new AgentWebShellComponent(router, catalog, workspace, consoleHost, { baseUrl: 'http://rpc.local', workspace: 'test-workspace' } as any);
    return { shell, router };
}

@Suite('web session copy actions')
export class WebSessionCopyTest {
    @Test('builds copy targets for session id, title and project id, omitting fallback titles')
    targets() {
        const text = (key: string) => `[${key}]`;
        const items = buildAgentWebSessionCopyItems({
            id: 'session-one',
            title: 'Fix auth flow',
            projectId: 'workspace:/work/app'
        }, text, 'http://localhost:3100/server/eA/session/session-one');
        expect(items.map(item => item.id)).toEqual(['link', 'session-id', 'session-title', 'project-id']);
        expect(items.map(item => item.value)).toEqual([
            'http://localhost:3100/server/eA/session/session-one',
            'session-one',
            'Fix auth flow',
            'workspace:/work/app'
        ]);
        expect(items.map(item => item.label)).toEqual([
            '[copyLink]', '[copySessionId]', '[copySessionTitle]', '[copyProjectId]'
        ]);
        expect(items.map(item => item.toast)).toEqual([
            '[copiedLink]', '[copiedSessionId]', '[copiedSessionTitle]', '[copiedProjectId]'
        ]);

        expect(copyableAgentWebSessionTitle({ id: 's1', title: '  ' })).toEqual('');
        expect(copyableAgentWebSessionTitle({ id: 's1', title: 's1' })).toEqual('');
        expect(copyableAgentWebSessionTitle({
            id: 's1',
            title: 'New session - 2026-12-20T00:00:00.000Z'
        })).toEqual('');
        expect(copyableAgentWebSessionTitle({
            id: 's1',
            title: 'Child session - 2026-12-20T00:00:00.000Z'
        })).toEqual('');
        expect(buildAgentWebSessionCopyItems({
            id: 's1',
            title: 's1',
            projectId: '   '
        }, text).map(item => item.id)).toEqual(['session-id']);
        expect(buildAgentWebSessionCopyItems(null, text)).toEqual([]);
    }

    @Test('uses paired English and Chinese labels')
    localized() {
        const session = { id: 's1', title: 'Fix auth', projectId: 'workspace:/ws' };
        const en = buildAgentWebSessionCopyItems(session, key => createAgentWebTranslator('en').text(key), 'https://example.test/s1');
        const zh = buildAgentWebSessionCopyItems(session, key => createAgentWebTranslator('zh-CN').text(key), 'https://example.test/s1');
        expect(en.map(item => item.label)).toEqual(['Copy link', 'Session ID', 'Session title', 'Project ID']);
        expect(en.map(item => item.toast)).toEqual([
            'Session link copied', 'Session ID copied', 'Session title copied', 'Project ID copied'
        ]);
        expect(zh.map(item => item.label)).toEqual(['复制链接', '会话 ID', '会话标题', '项目 ID']);
        expect(zh.map(item => item.toast)).toEqual([
            '会话链接已复制', '会话 ID 已复制', '会话标题已复制', '项目 ID 已复制'
        ]);
    }

    @Test('writes through the async clipboard and falls back to selection copy')
    async clipboard() {
        const writes: string[] = [];
        expect(await writeAgentWebClipboard('session-one', {
            clipboard: { writeText: async (value: string) => { writes.push(value); } }
        })).toEqual(true);
        expect(writes).toEqual(['session-one']);

        const appended: any[] = [];
        let selected = '';
        let removed = 0;
        const area: any = {
            value: '',
            className: '',
            style: {},
            setAttribute: () => undefined,
            select: () => { selected = area.value; },
            remove: () => { removed += 1; }
        };
        const document: any = {
            body: { appendChild: (node: any) => appended.push(node) },
            createElement: (tag: string) => {
                expect(tag).toEqual('textarea');
                return area;
            },
            execCommand: (command: string) => {
                expect(command).toEqual('copy');
                return true;
            }
        };
        const env: AgentWebClipboardEnvironment = {
            clipboard: { writeText: async () => { throw new Error('denied'); } },
            document
        };
        expect(await writeAgentWebClipboard('fallback-value', env)).toEqual(true);
        expect(selected).toEqual('fallback-value');
        expect(area.className).toEqual('agent-web-clipboard-fallback');
        expect(appended).toEqual([area]);
        expect(removed).toEqual(1);
        expect(await writeAgentWebClipboard('no-host', { clipboard: null, document: null })).toEqual(false);
    }

    @Test('copyAgentWebSessionItem closes the menu and reports success or failure')
    async menuCopy() {
        const writes: string[] = [];
        const host = {
            sessionMenuOpen: true,
            toasts: [] as string[],
            webText: (key: string, params?: Record<string, unknown>) => key === 'copyFailed' ? `${key}:${params?.value}` : key,
            showToast(message: string) { this.toasts.push(message); }
        };
        const item = {
            id: 'session-id' as const,
            label: 'Session ID',
            toast: 'Session ID copied',
            value: 'session-one'
        };
        const copied = await copyAgentWebSessionItem(host, item, {
            clipboard: { writeText: async (value: string) => { writes.push(value); } }
        });
        expect(copied).toEqual(true);
        expect(host.sessionMenuOpen).toEqual(false);
        expect(writes).toEqual(['session-one']);
        expect(host.toasts).toEqual(['Session ID copied']);

        host.sessionMenuOpen = true;
        const failed = await copyAgentWebSessionItem(host, item, { clipboard: null, document: null });
        expect(failed).toEqual(false);
        expect(host.sessionMenuOpen).toEqual(false);
        expect(host.toasts[1]).toEqual('copyFailed:session-one');
    }

    @Test('shell exposes copy items for the active session and copies through its method')
    async shellMenu() {
        const { shell } = createShell(route('workspace:/ws', 'session-one'), [
            { id: 'session-one', title: 'Fix auth flow', projectId: 'workspace:/ws', lastActiveAt: 1 }
        ]);
        shell.catalogSessions = [
            { id: 'session-one', title: 'Fix auth flow', projectId: 'workspace:/ws', lastActiveAt: 1 }
        ];
        shell.sessionMenuOpen = true;
        expect(shell.sessionCopyItems.map(item => item.id)).toEqual(['session-id', 'session-title', 'project-id']);
        expect(shell.sessionCopyItems.map(item => item.value)).toEqual(['session-one', 'Fix auth flow', 'workspace:/ws']);

        const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
        const writes: string[] = [];
        Object.defineProperty(globalThis, 'navigator', {
            value: { clipboard: { writeText: async (value: string) => { writes.push(value); } } },
            configurable: true,
            writable: true
        });
        try {
            expect(shell.copySessionValue('project-id')).toEqual(true);
            await new Promise(resolve => setTimeout(resolve, 0));
            expect(shell.sessionMenuOpen).toEqual(false);
            expect(writes).toEqual(['workspace:/ws']);
            expect(shell.toast).toEqual('Project ID copied');
            expect(shell.copySessionValue('project-id')).toEqual(true);
            await new Promise(resolve => setTimeout(resolve, 0));
        } finally {
            if (original) Object.defineProperty(globalThis, 'navigator', original);
            else delete (globalThis as any).navigator;
        }

        const fallback = createShell(route('workspace:/ws', 'route-session'), []).shell;
        fallback.currentPath = route('workspace:/ws', 'route-session');
        expect(fallback.sessionCopyItems.map(item => item.id)).toEqual(['session-id', 'project-id']);
        expect(fallback.sessionCopyItems.map(item => item.value)).toEqual(['route-session', 'workspace:/ws']);
    }
}
