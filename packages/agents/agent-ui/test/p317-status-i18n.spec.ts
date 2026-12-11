import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentConsoleSessionState, AgentConsoleStatusPanelComponent } from '../src';

/**
 * P317: status-line and context-diagnostics strings were built in the state
 * (no locale) and the status panel, so zh-CN still showed
 * `Approval required: …` and `context unchanged · level light · …`.
 */
@Suite('derived status/diagnostic labels are localized (P317)')
export class StatusI18nTest {
    private translator = {
        translate: (key: string, params?: any) => {
            if (key === 'agent.context.strategy') return `上下文:${params?.strategy}`;
            if (key === 'agent.context.tokens') return `${params?.before}→${params?.after} tokens`;
            if (key === 'agent.context.saved') return `节省 ${params?.ratio}%`;
            if (key === 'agent.status.approvalRequired') return `需要审批:${params?.tool}`;
            return `T:${key}`;
        }
    };

    private report(): any {
        return {
            strategy: 'unchanged',
            level: 'light',
            summaryInserted: false,
            beforeMessageCount: 6,
            afterMessageCount: 6,
            beforeTokens: 168,
            afterTokens: 168,
            compressionRatio: 0,
            retentionRate: 100
        };
    }

    @Test('the context-preparation summary goes through the translator')
    async contextSummaryLocalized() {
        const state = new AgentConsoleSessionState(undefined, this.translator as any);
        const summary = (state as any).formatContextPreparationSummary(this.report());
        expect(summary).toContain('上下文:unchanged');
        expect(summary).not.toContain('context unchanged');
    }

    @Test('without a translator the English summary is kept')
    async contextSummaryFallback() {
        const state = new AgentConsoleSessionState();
        const summary = (state as any).formatContextPreparationSummary(this.report());
        expect(summary).toContain('context unchanged');
    }

    @Test('the context rail stays quiet when preparation changed nothing')
    async contextRailHidesUnchangedPass() {
        const state = new AgentConsoleSessionState(undefined, this.translator as any);
        state.setContextPreparation(this.report());
        const panel = new AgentConsoleStatusPanelComponent(state, this.translator as any);
        expect((panel as any).statuslineFieldLine('context')).toEqual('');
        expect(state.contextPreparationRail).toEqual('');
        // The full summary is still available to diagnostics/working panel.
        expect(state.contextPreparationSummary).toContain('上下文:unchanged');
    }

    @Test('the context rail shows a compact label without repeating context')
    async contextRailHasNoDuplicateLabel() {
        const state = new AgentConsoleSessionState(undefined, this.translator as any);
        state.setContextPreparation({
            ...this.report(),
            strategy: 'pruned',
            beforeTokens: 8000,
            afterTokens: 5000,
            compressionRatio: 38,
            retentionRate: 62
        });
        const panel = new AgentConsoleStatusPanelComponent(state, this.translator as any);
        const line = (panel as any).statuslineFieldLine('context');
        expect(line).toContain('上下文:pruned');
        expect(line).toContain('8000');
        expect(line).toContain('38');
        expect(line).not.toContain('100% retained');
        expect(line.startsWith('ctx ')).toEqual(false);
    }

    @Test('the status panel localizes the pending-approval line')
    async statusApprovalLocalized() {
        const state = new AgentConsoleSessionState(undefined, this.translator as any);
        state.setPendingApprovals([{
            id: 'approval-p317', toolName: 'delete_file', sessionId: 'console',
            reason: 'r', summary: 's', hasInput: true, createdAt: 1, timeoutMs: 30000, expiresAt: Date.now() + 30000
        }]);
        const panel = new AgentConsoleStatusPanelComponent(state, this.translator as any);
        expect(panel.statusSummary).toContain('需要审批:delete_file');
    }
}
