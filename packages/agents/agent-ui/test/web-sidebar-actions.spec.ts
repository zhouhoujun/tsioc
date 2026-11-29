import { InMemoryCommandExecutionControl } from '@tsdi/agent';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { JSDOM } from 'jsdom';
import { AgentConsoleSessionState } from '../src';
import { COMMAND_HANDLERS } from '../src/AgentConsoleCommandHandlers';
import { createWebSidebar } from '../web-console/sidebar';

/** Minimal command context: only the session-service seams the handlers use. */
function commandContext(currentSessionId = 'root') {
    const calls: string[] = [];
    const notices: string[] = [];
    const ctx: any = {
        state: { sessionId: currentSessionId, sessions: [] },
        translator: undefined,
        sessionService: {
            setSessionPinned: async (id: string, pinned: boolean) => { calls.push(`pin:${id}:${pinned}`); },
            setSessionArchived: async (id: string, archived: boolean) => { calls.push(`archive:${id}:${archived}`); }
        },
        refreshSessions: async () => undefined,
        notify: (message: string) => { notices.push(message); }
    };
    return { ctx, calls, notices };
}

@Suite('session commands accept a target session id')
export class SessionTargetCommandTest {
    @Test('/pin and /unpin target another session without switching')
    async pinTarget() {
        const { ctx, calls } = commandContext('root');
        await COMMAND_HANDLERS['/pin'](ctx, 'other', { command: '/pin', matches: ['/pin'] });
        await COMMAND_HANDLERS['/unpin'](ctx, 'other', { command: '/unpin', matches: ['/unpin'] });
        expect(calls).toEqual(['pin:other:true', 'pin:other:false']);
        expect(ctx.state.sessionId).toEqual('root');
    }

    @Test('bare /pin keeps acting on the current session')
    async pinCurrent() {
        const { ctx, calls } = commandContext('root');
        await COMMAND_HANDLERS['/pin'](ctx, '', { command: '/pin', matches: ['/pin'] });
        expect(calls).toEqual(['pin:root:true']);
    }

    @Test('/archive <id> archives that session and leaves the current one alone')
    async archiveTarget() {
        const { ctx, calls } = commandContext('root');
        await COMMAND_HANDLERS['/archive'](ctx, 'other', { command: '/archive', matches: ['/archive'] });
        expect(calls).toEqual(['archive:other:true']);
        expect(ctx.state.sessionId).toEqual('root');

        await COMMAND_HANDLERS['/archive'](ctx, '', { command: '/archive', matches: ['/archive'] });
        expect(calls).toEqual(['archive:other:true', 'archive:root:true']);
    }
}

function sidebarFixture(): {
    dom: JSDOM;
    state: AgentConsoleSessionState;
    commands: string[];
    renamed: Array<{ id: string; title: string }>;
} {
    const dom = new JSDOM('<!DOCTYPE html><html><body><div id="mount"><tab-bar></tab-bar><div class="input-meta"></div></div></body></html>', {
        url: 'http://localhost:3100/?session=root'
    });
    const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
    state.configure({ sessionId: 'root', workspace: '' });
    state.setSessions([
        { id: 'root', current: true, title: 'Main session', updatedAt: Date.now() - 60_000 } as any,
        { id: 'other', current: false, title: 'Reviewer', pinned: true, updatedAt: Date.now() - 120_000 } as any
    ]);
    return { dom, state, commands: [], renamed: [] };
}

@Suite('web agent sidebar row actions')
export class WebAgentSidebarActionsTest {
    @Test('the ⋯ menu pins, archives and deletes the row it belongs to')
    async menuRoutes() {
        const fixture = sidebarFixture();
        const sidebar = createWebSidebar({
            document: fixture.dom.window.document,
            mount: fixture.dom.window.document.getElementById('mount') as HTMLElement,
            state: fixture.state,
            runCommand: command => { fixture.commands.push(command); },
            navigate: () => undefined,
            renameSession: (id, title) => { fixture.renamed.push({ id, title }); }
        });
        await Promise.resolve();
        await Promise.resolve();

        const wraps = Array.from(sidebar.element.querySelectorAll('.agent-web-sidebar-row-wrap')) as HTMLElement[];
        expect(wraps.length).toEqual(2);
        const reviewer = wraps[1];
        const trigger = reviewer.querySelector('.agent-web-sidebar-more') as HTMLElement;
        expect(trigger.getAttribute('aria-haspopup')).toEqual('menu');
        trigger.dispatchEvent(new fixture.dom.window.MouseEvent('click', { bubbles: true }));

        const menu = fixture.dom.window.document.querySelector('.agent-web-sidebar-menu') as HTMLElement;
        expect(menu).toBeTruthy();
        const items = Array.from(menu.querySelectorAll('.agent-web-sidebar-menu-item')) as HTMLElement[];
        expect(items.map(item => item.textContent)).toEqual(['Rename', 'Unpin', 'Archive', 'Delete']);
        expect(items[3].classList.contains('is-danger')).toEqual(true);

        items[1].dispatchEvent(new fixture.dom.window.MouseEvent('click', { bubbles: true }));
        expect(fixture.commands).toEqual(['/unpin other']);
        expect(fixture.dom.window.document.querySelector('.agent-web-sidebar-menu')).toBeNull();

        trigger.dispatchEvent(new fixture.dom.window.MouseEvent('click', { bubbles: true }));
        const archive = fixture.dom.window.document.querySelectorAll('.agent-web-sidebar-menu-item')[2] as HTMLElement;
        archive.dispatchEvent(new fixture.dom.window.MouseEvent('click', { bubbles: true }));
        expect(fixture.commands).toEqual(['/unpin other', '/archive other']);

        trigger.dispatchEvent(new fixture.dom.window.MouseEvent('click', { bubbles: true }));
        const remove = fixture.dom.window.document.querySelectorAll('.agent-web-sidebar-menu-item')[3] as HTMLElement;
        remove.dispatchEvent(new fixture.dom.window.MouseEvent('click', { bubbles: true }));
        expect(fixture.commands).toEqual(['/unpin other', '/archive other', '/delete other']);

        sidebar.dispose();
    }

    @Test('an unpinned row offers Pin and Escape/outside clicks close the menu')
    async pinLabelAndDismiss() {
        const fixture = sidebarFixture();
        const sidebar = createWebSidebar({
            document: fixture.dom.window.document,
            mount: fixture.dom.window.document.getElementById('mount') as HTMLElement,
            state: fixture.state,
            runCommand: command => { fixture.commands.push(command); },
            navigate: () => undefined,
            renameSession: () => undefined
        });
        await Promise.resolve();
        await Promise.resolve();

        const current = sidebar.element.querySelectorAll('.agent-web-sidebar-more')[0] as HTMLElement;
        current.dispatchEvent(new fixture.dom.window.MouseEvent('click', { bubbles: true }));
        const menu = fixture.dom.window.document.querySelector('.agent-web-sidebar-menu') as HTMLElement;
        expect(Array.from(menu.querySelectorAll('.agent-web-sidebar-menu-item')).map(item => item.textContent))
            .toEqual(['Rename', 'Pin', 'Archive', 'Delete']);

        fixture.dom.window.document.dispatchEvent(new fixture.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(fixture.dom.window.document.querySelector('.agent-web-sidebar-menu')).toBeNull();

        current.dispatchEvent(new fixture.dom.window.MouseEvent('click', { bubbles: true }));
        expect(fixture.dom.window.document.querySelector('.agent-web-sidebar-menu')).toBeTruthy();
        fixture.dom.window.document.body.dispatchEvent(new fixture.dom.window.MouseEvent('pointerdown', { bubbles: true }));
        expect(fixture.dom.window.document.querySelector('.agent-web-sidebar-menu')).toBeNull();

        current.dispatchEvent(new fixture.dom.window.MouseEvent('click', { bubbles: true }));
        expect(fixture.dom.window.document.querySelector('.agent-web-sidebar-menu')).toBeTruthy();
        sidebar.dispose();
        expect(fixture.dom.window.document.querySelector('.agent-web-sidebar-menu')).toBeNull();
    }

    @Test('Rename edits the row inline: Enter commits, Escape cancels')
    async inlineRename() {
        const fixture = sidebarFixture();
        const sidebar = createWebSidebar({
            document: fixture.dom.window.document,
            mount: fixture.dom.window.document.getElementById('mount') as HTMLElement,
            state: fixture.state,
            runCommand: command => { fixture.commands.push(command); },
            navigate: () => undefined,
            renameSession: (id, title) => { fixture.renamed.push({ id, title }); }
        });
        await Promise.resolve();
        await Promise.resolve();

        const openRename = (): HTMLInputElement => {
            const trigger = (sidebar.element.querySelectorAll('.agent-web-sidebar-row-wrap')[1]
                .querySelector('.agent-web-sidebar-more') as HTMLElement);
            trigger.dispatchEvent(new fixture.dom.window.MouseEvent('click', { bubbles: true }));
            const rename = fixture.dom.window.document.querySelectorAll('.agent-web-sidebar-menu-item')[0] as HTMLElement;
            rename.dispatchEvent(new fixture.dom.window.MouseEvent('click', { bubbles: true }));
            return sidebar.element.querySelector('.agent-web-sidebar-rename') as HTMLInputElement;
        };

        let input = openRename();
        expect(input).toBeTruthy();
        expect(input.value).toEqual('Reviewer');
        input.value = 'Renamed session';
        input.dispatchEvent(new fixture.dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect(fixture.renamed).toEqual([{ id: 'other', title: 'Renamed session' }]);
        expect(sidebar.element.querySelector('.agent-web-sidebar-rename')).toBeNull();
        const titles = Array.from(sidebar.element.querySelectorAll('.is-session'))
            .map(row => row.textContent || '');
        expect(titles.some(text => text.includes('Renamed session'))).toEqual(true);

        input = openRename();
        input.value = 'Discarded';
        input.dispatchEvent(new fixture.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(fixture.renamed.length).toEqual(1);
        expect(sidebar.element.querySelector('.agent-web-sidebar-rename')).toBeNull();

        sidebar.dispose();
    }

    @Test('without a rename host the menu only offers the command actions')
    async noRenameHost() {
        const fixture = sidebarFixture();
        const sidebar = createWebSidebar({
            document: fixture.dom.window.document,
            mount: fixture.dom.window.document.getElementById('mount') as HTMLElement,
            state: fixture.state,
            runCommand: command => { fixture.commands.push(command); },
            navigate: () => undefined
        });
        await Promise.resolve();
        await Promise.resolve();
        const trigger = sidebar.element.querySelector('.agent-web-sidebar-more') as HTMLElement;
        trigger.dispatchEvent(new fixture.dom.window.MouseEvent('click', { bubbles: true }));
        const menu = fixture.dom.window.document.querySelector('.agent-web-sidebar-menu') as HTMLElement;
        expect(Array.from(menu.querySelectorAll('.agent-web-sidebar-menu-item')).map(item => item.textContent))
            .toEqual(['Pin', 'Archive', 'Delete']);
        sidebar.dispose();
    }
}
