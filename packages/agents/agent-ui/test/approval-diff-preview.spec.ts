import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { InMemoryCommandExecutionControl } from '@tsdi/agent';
import { projectApprovalDiff } from '../src/AgentConsoleApprovalDiff';
import { AgentConsoleApprovalsPanelComponent } from '../src/AgentConsoleApprovalPanel';
import { AgentConsoleSessionState } from '../src/AgentConsoleSessionState';

function approval(overrides: Record<string, any> = {}) {
    return {
        id: 'approval-diff',
        toolName: 'edit_file',
        sessionId: 'console',
        reason: 'Tool requires approval.',
        summary: 'Tool requires approval.',
        hasInput: true,
        createdAt: 1,
        timeoutMs: 60000,
        expiresAt: Date.now() + 60000,
        ...overrides
    };
}

const EDIT_DIFF = [
    '--- a/src/app.ts',
    '+++ b/src/app.ts',
    '-const x = 1;',
    '+const x = 2;'
].join('\n');

@Suite('approval diff preview')
export class ApprovalDiffPreviewTest {
    @Test('file approvals render the runtime diff preview')
    editFile() {
        const rows = projectApprovalDiff(EDIT_DIFF, 'approval-edit');
        expect(rows).toBeTruthy();
        expect(rows![0].content).toContain('src/app.ts +1 −1');
        const text = rows!.map(row => row.content);
        expect(text).toContain('-const x = 1;');
        expect(text).toContain('+const x = 2;');
    }

    @Test('long patches stay inside the prompt row budget')
    bounded() {
        const diff = [
            '--- a/src/big.ts',
            '+++ b/src/big.ts',
            ...Array.from({ length: 20 }, (_, index) => `-old line ${index}`),
            ...Array.from({ length: 20 }, (_, index) => `+new line ${index}`)
        ].join('\n');
        const rows = projectApprovalDiff(diff, 'approval-long', 6);
        expect(rows!.length).toEqual(6);
        expect(rows![rows!.length - 1].content).toEqual('…');
    }

    @Test('approvals without a preview keep the readable input')
    nonFile() {
        expect(projectApprovalDiff(undefined, 'approval-shell')).toBeUndefined();
        expect(projectApprovalDiff('', 'approval-shell')).toBeUndefined();
    }

    @Test('the approval panel exposes diff rows and falls back for shell input')
    panelRows() {
        const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        state.upsertPendingApproval(approval({ diffPreview: EDIT_DIFF }) as any);
        state.requestApprovalAttention();
        const panel = new AgentConsoleApprovalsPanelComponent(state);
        const diff = panel.selectedApprovalDiffLines;
        expect(diff.length).toBeGreaterThan(0);
        expect(diff[0].tone).toEqual('accent');
        expect(diff.some(line => line.text === '-const x = 1;')).toEqual(true);
        expect(diff.some(line => line.text === '+const x = 2;')).toEqual(true);

        const shell = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        shell.upsertPendingApproval(approval({
            id: 'approval-shell', toolName: 'shell', inputSummary: '{"command":"npm test"}'
        }) as any);
        shell.requestApprovalAttention();
        const shellPanel = new AgentConsoleApprovalsPanelComponent(shell);
        expect(shellPanel.selectedApprovalDiffLines).toEqual([]);
        expect(shellPanel.selectedApprovalRequestLines.join('\n')).toContain('$ npm test');
    }
}
