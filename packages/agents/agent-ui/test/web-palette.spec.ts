import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { buildAgentWebPalette, clampAgentWebPaletteIndex } from '../web/palette';
import { buildAgentWebPaletteCommands } from '../web/palette';
import { chooseShellPalette } from '../web/shell-palette';

const route = (projectId: string, sessionId: string): string => `/server/${projectId}/session/${sessionId}`;

@Suite('web command palette')
export class WebPaletteTest {
    @Test('ranks sessions, message matches and commands for a query')
    palette() {
        const items = buildAgentWebPalette({
            query: 'auth',
            sessions: [
                { id: 'one', title: 'Fix auth flow', projectId: '/app', lastActiveAt: 3 },
                { id: 'two', title: 'Unrelated', projectId: '/app', lastActiveAt: 2 }
            ],
            matches: [
                { sessionId: 'two', projectId: '/app', snippet: 'auth token cache', count: 2, updatedAt: 1, title: 'Unrelated' }
            ],
            files: ['src/auth.ts'],
            content: [{ path: 'src/auth.ts', line: 3, text: 'auth token cache' }],
            commands: [
                { id: 'review', label: 'Review changes', command: '/review' },
                { id: 'settings', label: 'Settings' }
            ],
            route
        });
        expect(items.map(item => item.kind)).toEqual(['file', 'content', 'session', 'message']);
        expect(items[0].file).toEqual('src/auth.ts');
        expect(items[1]).toMatchObject({ file: 'src/auth.ts', line: 3 });
        expect(items[2].url).toEqual('/server//app/session/one');
        expect(items[3].url).toEqual('/server//app/session/two');
    }

    @Test('shows human project labels instead of raw workspace keys in result details')
    detailLabels() {
        const items = buildAgentWebPalette({
            query: 'needle',
            sessions: [
                { id: 'one', title: 'Needle session', projectId: 'workspace:/tmp/project-ws', lastActiveAt: 3 }
            ],
            matches: [
                { sessionId: 'two', projectId: 'workspace:/tmp/project-ws', snippet: 'needle answer', count: 1, updatedAt: 1 }
            ],
            route
        });
        const session = items.find(item => item.kind === 'session');
        const message = items.find(item => item.kind === 'message');
        expect(session?.detail).toEqual('project-ws');
        expect(session?.detail).not.toContain('workspace:');
        expect(message?.detail).toEqual('project-ws');
        expect(message?.detail).not.toContain('workspace:');
        // Routing still receives the full project key, not the label.
        expect(session?.url).toEqual('/server/workspace:/tmp/project-ws/session/one');
    }

    @Test('lists Automations with the other page commands and routes to it')
    pageCommands() {
        const commands = buildAgentWebPaletteCommands(key => key);
        expect(commands.map(command => command.id)).toContain('automations');
        expect(commands.map(command => command.id)).toContain('jump');
        expect(commands.find(command => command.id === 'jump')?.command).toEqual('/goto');
        expect(commands.map(command => command.id)).toContain('previous-message');
        expect(commands.map(command => command.id)).toContain('next-message');
        const opened: string[] = [];
        const host: any = {
            paletteOpen: true, paletteQuery: '', paletteMatches: [], paletteFiles: [], paletteContent: [], paletteSymbols: [],
            paletteItems: [], paletteIndex: 0,
            open: (url: string) => opened.push(url),
            showToast: () => undefined,
            webText: (key: string) => key,
            setPaletteSearchCancel: () => undefined
        };
        chooseShellPalette(host, { id: 'command:automations', kind: 'command', label: 'Automations', command: '' } as any);
        expect(opened).toEqual(['/automations']);
    }

    @Test('previous and next message commands navigate user prompts through the console state')
    messageNavigationCommands() {
        const calls: number[] = [];
        const host: any = {
            paletteOpen: false, paletteQuery: '', paletteIndex: 0, paletteItems: [], paletteMatches: [],
            paletteFiles: [], paletteContent: [], paletteSymbols: [], catalogSessions: [],
            sessionMenuOpen: false,
            consoleHost: { state: { navigateUserMessageAction: (direction: number) => calls.push(direction) } },
            catalog: {}, workspace: {}, config: {}, hasSessionRoute: true,
            webText: (key: string) => key,
            rebuildPalette: () => undefined,
            open: () => undefined,
            createTab: async () => undefined,
            goHome: () => undefined,
            runConsoleCommand: async () => undefined,
            showToast: () => undefined,
            setPaletteSearchCancel: () => undefined
        };
        chooseShellPalette(host, { id: 'command:previous-message', kind: 'command', label: 'Previous message', command: '' } as any);
        chooseShellPalette(host, { id: 'command:next-message', kind: 'command', label: 'Next message', command: '' } as any);
        expect(calls).toEqual([-1, 1]);
    }

    @Test('copy commands dispatch to the shell session copy targets')
    copyCommands() {
        const commands = buildAgentWebPaletteCommands(key => key);
        expect(commands.find(command => command.id === 'copy-session-id')?.label).toEqual('copySessionIdCommand');
        expect(commands.find(command => command.id === 'copy-project-id')?.label).toEqual('copyProjectIdCommand');

        const copied: string[] = [];
        const toasts: string[] = [];
        let available = true;
        const host: any = {
            paletteOpen: true, paletteQuery: '', paletteIndex: 0, paletteItems: [], paletteMatches: [],
            paletteFiles: [], paletteContent: [], paletteSymbols: [], catalogSessions: [],
            sessionMenuOpen: false,
            consoleHost: {},
            catalog: {}, workspace: {}, config: {}, hasSessionRoute: true,
            webText: (key: string) => key,
            rebuildPalette: () => undefined,
            open: () => undefined,
            createTab: async () => undefined,
            goHome: () => undefined,
            runConsoleCommand: async () => undefined,
            showToast: (message: string) => toasts.push(message),
            setPaletteSearchCancel: () => undefined,
            copySessionValue: (kind: string) => {
                if (!available) return false;
                copied.push(kind);
                return true;
            }
        };
        chooseShellPalette(host, { id: 'command:copy-session-id', kind: 'command', label: 'Copy Session ID', command: '' } as any);
        chooseShellPalette(host, { id: 'command:copy-project-id', kind: 'command', label: 'Copy Project ID', command: '' } as any);
        expect(copied).toEqual(['session-id', 'project-id']);
        expect(toasts).toEqual([]);

        available = false;
        chooseShellPalette(host, { id: 'command:copy-session-id', kind: 'command', label: 'Copy Session ID', command: '' } as any);
        expect(toasts).toEqual(['openSessionForCommand']);
    }

    @Test('lists symbol matches with file and line targets')
    symbols() {
        const items = buildAgentWebPalette({
            query: 'auth',
            sessions: [],
            files: ['src/auth.ts'],
            symbols: [
                { path: 'src/auth.ts', line: 12, kind: 'class', name: 'AuthService' },
                { path: 'src/auth.ts', line: 30, kind: 'function', name: 'authLogin' }
            ],
            content: [{ path: 'src/auth.ts', line: 4, text: 'auth token' }],
            route
        });
        expect(items.map(item => item.kind)).toEqual(['file', 'symbol', 'symbol', 'content']);
        expect(items[1]).toMatchObject({ kind: 'symbol', file: 'src/auth.ts', line: 12, label: 'AuthService' });
        expect(items[1].detail).toEqual('class · src/auth.ts:12');
    }

    @Test('slash queries only match commands')
    commands() {
        const items = buildAgentWebPalette({
            query: '/rev',
            sessions: [{ id: 'one', title: 'review session', projectId: '/app', lastActiveAt: 3 }],
            commands: [
                { id: 'review', label: 'Review changes', command: '/review' },
                { id: 'diff', label: 'View diff', command: '/diff' }
            ],
            route
        });
        expect(items.map(item => item.id)).toEqual(['command:review']);
        expect(items[0].command).toEqual('/review');
    }

    @Test('empty query lists recent sessions then commands without duplicates')
    recent() {
        const items = buildAgentWebPalette({
            query: '',
            sessions: [
                { id: 'one', title: 'One', projectId: '/app', lastActiveAt: 3 },
                { id: 'two', title: 'Two', projectId: '/app', lastActiveAt: 2 }
            ],
            commands: [{ id: 'new', label: 'New session' }],
            route,
            limit: 3
        });
        expect(items.map(item => item.kind)).toEqual(['session', 'session', 'command']);
    }

    @Test('labels untitled sessions with the localized fallback')
    untitledSessionLabel() {
        const items = buildAgentWebPalette({
            query: '',
            sessions: [{ id: 'chat1234567890', title: '', projectId: '/app', lastActiveAt: 1 }],
            untitledTitle: '新建会话',
            route
        });
        expect(items[0].label).toEqual('新建会话');
        expect(items[0].label).not.toContain('chat1234567890');
    }

    @Test('clamps the highlight index to the result list')
    clamp() {
        expect(clampAgentWebPaletteIndex(4, 3)).toEqual(2);
        expect(clampAgentWebPaletteIndex(-2, 3)).toEqual(0);
        expect(clampAgentWebPaletteIndex(1, 0)).toEqual(0);
    }
}
