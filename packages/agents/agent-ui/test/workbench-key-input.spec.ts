import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentWorkbenchKeyInputHost, handleAgentWorkbenchKeyInput } from '../src/AgentWorkbenchKeyInput';

function fixture() {
    const opened: string[] = [];
    let dismissed = 0;
    const host: AgentWorkbenchKeyInputHost = {
        visible: true, inputBlocked: false, focus: 'projects',
        projectIds: ['', 'p1', 'p2'], selectedProjectId: '',
        sessionIds: ['s1', 's2'], selectedSessionId: 's1', search: '',
        selectProject(id) { this.selectedProjectId = id; },
        selectSession(id) { this.selectedSessionId = id; },
        setSearch(value) { this.search = value; },
        openSession(id) { opened.push(id); },
        dismiss() { dismissed++; }
    };
    return { host, opened, dismissed: () => dismissed };
}

@Suite('workbench terminal key input')
export class WorkbenchKeyInputTest {
    @Test('routes terminal navigation and enter to displayed project and session identities')
    async navigation() {
        const { host, opened } = fixture();
        await handleAgentWorkbenchKeyInput(host, '\u001b[B');
        expect(host.selectedProjectId).toBe('p1');
        await handleAgentWorkbenchKeyInput(host, '\r');
        expect(host.focus).toBe('sessions');
        await handleAgentWorkbenchKeyInput(host, '\u001b[B');
        await handleAgentWorkbenchKeyInput(host, '\r');
        expect(opened).toEqual(['s2']);
        await handleAgentWorkbenchKeyInput(host, '\u001b[D');
        await handleAgentWorkbenchKeyInput(host, '\u001b[H');
        expect(host.selectedProjectId).toBe('');
    }

    @Test('preserves pasted text and Unicode while editing and dismissing search')
    async search() {
        const { host, dismissed } = fixture();
        await handleAgentWorkbenchKeyInput(host, 'Hello 世界😀');
        expect(host.search).toBe('Hello 世界😀');
        expect(host.focus).toBe('sessions');
        await handleAgentWorkbenchKeyInput(host, '\u007f\u007f');
        expect(host.search).toBe('Hello 世');
        await handleAgentWorkbenchKeyInput(host, '\u001b');
        expect(host.search).toBe('');
        expect(dismissed()).toBe(0);
        await handleAgentWorkbenchKeyInput(host, '\u001b');
        expect(dismissed()).toBe(1);
    }

    @Test('leaves all input to approvals and other modal layers, or when hidden')
    async priority() {
        const { host, opened, dismissed } = fixture();
        host.inputBlocked = true;
        for (const raw of ['a', 'd', 'A', '\u001b', '\r']) {
            expect(await handleAgentWorkbenchKeyInput(host, raw)).toBe(false);
        }
        expect(host.search).toBe('');
        expect(opened).toEqual([]);
        expect(dismissed()).toBe(0);
        host.inputBlocked = false;
        host.visible = false;
        expect(await handleAgentWorkbenchKeyInput(host, 'a')).toBe(false);
    }

    @Test('does not open stale selection or consume unrelated control shortcuts')
    async empty() {
        const { host, opened } = fixture();
        host.focus = 'sessions';
        host.sessionIds = [];
        await handleAgentWorkbenchKeyInput(host, '\r');
        expect(opened).toEqual([]);
        expect(await handleAgentWorkbenchKeyInput(host, '\u0003')).toBe(false);
    }
}
