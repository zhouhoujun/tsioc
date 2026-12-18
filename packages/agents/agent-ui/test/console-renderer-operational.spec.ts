import { navigationFor } from './test-transcript-navigation';
import expect = require('expect');
import { Before, Suite, Test, After } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { ConsoleElement, ConsoleRenderer, ConsoleTemplateModule, TuiRenderer, TuiTemplateModule, TuiTerminalSurface } from '@tsdi/components/console';
import { AgentModule } from '@tsdi/agent';

import {
    AgentConsoleActivityPanelComponent,
    AgentConsoleApprovalsPanelComponent,
    AgentConsoleComponent,
    AgentConsoleInputPanelComponent,
    AgentConsoleMessagePanelComponent,
    AgentConsoleMessagesPanelComponent,
    AgentConsolePendingQuestionPanelComponent,
    AgentConsoleReviewPanelComponent,
    AgentConsoleSettingsCenterPanelComponent,
    AgentConsoleSessionsPanelComponent,
    AgentConsoleStatusPanelComponent,
    AgentConsoleJobsPanelComponent,
    AgentConsoleTasksPanelComponent,
    AgentConsoleTextOverlayPanelComponent,
    AgentConsoleToolRunsPanelComponent,
    AgentConsoleToolsPanelComponent,
    AgentConsoleWorkingPanelComponent,
    AgentUiModule
} from '../src';
import { DEFAULT_TIMELINE_LABELS } from '../src/AgentConsoleTimelineWindow';

async function settleDynamicMessages(ref?: ComponentRef<unknown>): Promise<void> {
    void ref;
    for (let index = 0; index < 48; index++) {
        await Promise.resolve();
    }
}


/**
 * These suites assert the zh catalog copy. The console follows the host LANG,
 * so pin the locale overrides instead of depending on the machine environment.
 */
function pinChineseConsoleCopy(ctx: ApplicationContext): void {
    const ref = ctx?.runners?.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent> | undefined;
    const state = ref?.instance?.sessionState as any;
    if (!state) {
        return;
    }
    state.localeOptionOverrides = {
        timelineLabels: DEFAULT_TIMELINE_LABELS,
        messageStatusLabels: { running: '正在执行', success: '成功', failed: '失败', error: '错误' }
    };
    state.setConsoleOptions();
}

@Suite('Agent Console Operational Panels Renderer')
export class AgentConsoleOperationalPanelsRendererTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, ConsoleTemplateModule, ComponentsModule]
        });
        pinChineseConsoleCopy(this.ctx);
    }

    @After()
    async clean() { await this.ctx?.close(); }


    @Test('viewport renders every message including the latest substantive user request')
    async replacesPinnedRootRequestWhenNewerSubstantiveUserRequestAppears() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setConsoleOptions({ messagesVisibleItems: 4, messageLayout: 'viewport' });
        navigationFor(ref.instance.sessionState).setFocused(false);
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: '设计一个在线考试系统', createdAt: 1 } as any,
            { id: 'a1', role: 'assistant', content: '第一段方案', createdAt: 2 } as any,
            { id: 'u2', role: 'user', content: '继续', createdAt: 3 } as any,
            { id: 'a2', role: 'assistant', content: '第二段方案', createdAt: 4 } as any,
            { id: 'u3', role: 'user', content: '补充数据库表设计', createdAt: 5 } as any,
            { id: 'a3', role: 'assistant', content: '第三段方案', createdAt: 6 } as any,
            { id: 'u4', role: 'user', content: '继续', createdAt: 7 } as any,
            { id: 'a4', role: 'assistant', content: '第四段方案', createdAt: 8 } as any,
            { id: 'u5', role: 'user', content: '继续', createdAt: 9 } as any,
            { id: 'a5', role: 'assistant', content: '第五段方案', createdAt: 10 } as any
        ]);
        await ref.render();
        await Promise.resolve();

        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const visibleIds = messagesPanel.instance.visibleMessages.map(message => message.id);

        expect(visibleIds).toEqual(['u1', 'a1', 'u2', 'a2', 'u3', 'a3', 'u4', 'a4', 'u5', 'a5']);
    }

    @Test('viewport layout collapses long non-final bodies but keeps the final answer expanded')
    async viewportCollapsesNonFinalBodies() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setConsoleOptions({ messageLayout: 'viewport', auxiliaryPreviewLines: 3, messagesVisibleItems: 20 });
        ref.instance.sessionState.setMessages([
            { id: 'a-old', role: 'tool', content: Array.from({ length: 12 }, (_, index) => `old line ${index + 1}`).join('\n'), createdAt: 1, metadata: { type: 'shell' } },
            { id: 'a-final', role: 'assistant', content: Array.from({ length: 12 }, (_, index) => `final line ${index + 1}`).join('\n'), createdAt: 2 }
        ] as any);
        await settleDynamicMessages(ref);

        const renderer = this.ctx.get(ConsoleRenderer);
        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const messageLines = renderer.renderToLines(messagesPanel.hostView.rootNodes[0]);

        expect(messageLines.some(line => line.includes('old line 1'))).toBe(true);
        expect(messageLines.some(line => line.includes('old line 6'))).toBe(false);
        expect(messageLines.some(line => line.includes('final line 12'))).toBe(true);
    }


    @Test('settings center renders its sections and rows')
    async renderSettingsCenter() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        await (ref.instance as any).handleCommand('/settings');
        await ref.render();

        const renderer = this.ctx.get(ConsoleRenderer);
        const panel = ref.hostView.query(AgentConsoleSettingsCenterPanelComponent) as ComponentRef<AgentConsoleSettingsCenterPanelComponent>;
        const lines = renderer.renderToLines(panel.hostView.rootNodes[0]);
        const text = lines.join('\n');
        expect(text).toContain('Settings');
        expect(text).toContain('General');
        expect(text).toContain('Theme');
        expect(text).toContain('Steer mode');
        expect(text).toContain('workspace');
        expect(text).toContain('[General]');
        expect(text).toContain('Permissions');
        // `/settings` is a popup: the panel opts into the shared dialog shell
        // (frame + ✕ close) instead of dumping rows into the transcript.
        const shell = panel.hostView.rootNodes[0] as any;
        expect(String(shell.getAttribute('class'))).toContain('dialog-panel');
        expect(String(shell.getAttribute('class'))).toContain('dialog-w-96');
        // Clickable rows/sections keep mouse hover feedback in the TUI.
        const hoverTargets: any[] = [];
        const collect = (node: any) => {
            for (const child of node.childNodes || []) {
                if (child.getAttribute?.('data-hover') === 'fade') hoverTargets.push(child);
                collect(child);
            }
        };
        collect(panel.hostView.rootNodes[0]);
        expect(hoverTargets.length).toBeGreaterThan(3);
    }

    @Test('renders working line with token usage while running')
    async renderWorkingLine() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.turnStartedAt = Date.now() - 65000;
        ref.instance.sessionState.setTokenUsage({
            promptTokens: 120,
            completionTokens: 80,
            totalTokens: 200
        });
        ref.instance.sessionState.pushActivity('turn', 'Design an exam system');
        await ref.render();

        const renderer = this.ctx.get(ConsoleRenderer);
        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        const workingLines = renderer.renderToLines(workingPanel.hostView.rootNodes[0]);
            expect(workingLines.some(line => line.includes('• Working'))).toBe(true);
            expect(workingLines.some(line => line.includes('esc to interrupt'))).toBe(true);
        expect(workingPanel.instance.workingLineStyle.padding).toBe('1em 1ch 1em');
        expect(workingLines.some(line => line.includes('Preparing the response'))).toBe(true);
        expect(workingLines.some(line => line.includes('200 tokens'))).toBe(true);
        expect(workingLines.some(line => line.includes('request: Design an exam system'))).toBe(false);
        expect(workingLines.some(line => line.includes('User:'))).toBe(false);
        expect(workingLines.some(line => line.includes('activity turn'))).toBe(false);
    }

    @Test('working line advertises Enter steering when steer mode is on')
    async renderWorkingLineSteerHint() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.turnStartedAt = Date.now() - 3000;
        ref.instance.sessionState.setSteerMode(true);
        await ref.render();

        const renderer = this.ctx.get(ConsoleRenderer);
        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        const workingLines = renderer.renderToLines(workingPanel.hostView.rootNodes[0]);
        expect(workingLines.some(line => line.includes('esc to interrupt · enter steers'))).toBe(true);

        ref.instance.sessionState.setSteerMode(false);
        await ref.render();
        const plainLines = renderer.renderToLines(workingPanel.hostView.rootNodes[0]);
        expect(plainLines.some(line => line.includes('enter steers'))).toBe(false);
    }

    @Test('working detail names the reasoning phase instead of preparing the response')
    async workingDetailNamesReasoningPhase() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('reasoning');
        ref.instance.sessionState.turnStartedAt = Date.now() - 3000;
        await ref.render();

        const renderer = this.ctx.get(ConsoleRenderer);
        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        const workingLines = renderer.renderToLines(workingPanel.hostView.rootNodes[0]);
        expect(workingLines.some(line => line.includes('Reasoning'))).toBe(true);
        expect(workingLines.some(line => line.includes('Preparing the response'))).toBe(false);
    }

    @Test('renders focused tool list with selected tool details')
    async renderFocusedToolList() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setTools([
            { name: 'read_file', toolset: 'filesystem', active: true, activationKind: 'always' } as any,
            { name: 'write_file', toolset: 'filesystem', active: false, activationKind: 'approval' } as any
        ]);
        ref.instance.sessionState.upsertToolRun({
            name: 'write_file',
            status: 'error',
            message: 'Permission denied',
            error: 'Permission denied',
            updatedAt: Date.now()
        });
        ref.instance.sessionState.setToolsFocused(true);
        ref.instance.sessionState.setSelectedToolName('write_file');
        await ref.render();

        const renderer = this.ctx.get(ConsoleRenderer);
        const toolsPanel = ref.hostView.query(AgentConsoleToolsPanelComponent) as ComponentRef<AgentConsoleToolsPanelComponent>;
        const toolLines = renderer.renderToLines(toolsPanel.hostView.rootNodes[0]);

        expect(toolLines.some(line => line.includes('tools 2'))).toBe(true);
        expect(toolLines.some(line => line.includes('› write_file'))).toBe(true);
        expect(toolLines.some(line => line.includes('status inactive'))).toBe(true);
        expect(toolLines.some(line => line.includes('Permission denied'))).toBe(true);
    }

    @Test('focused tool list renders each tool on its own line')
    async renderFocusedToolListLinesPerItem() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setTools([
            { name: 'read_file', toolset: 'filesystem', active: true, activationKind: 'always' } as any,
            { name: 'write_file', toolset: 'filesystem', active: false, activationKind: 'approval' } as any,
            { name: 'list_dir', toolset: 'filesystem', active: true, activationKind: 'always' } as any
        ]);
        ref.instance.sessionState.setToolsFocused(true);
        ref.instance.sessionState.setSelectedToolName('write_file');
        await ref.render();

        const renderer = this.ctx.get(ConsoleRenderer);
        const toolsPanel = ref.hostView.query(AgentConsoleToolsPanelComponent) as ComponentRef<AgentConsoleToolsPanelComponent>;
        const toolLines = renderer.renderToLines(toolsPanel.hostView.rootNodes[0]);
        const toolItemLines = toolLines.filter(line => /read_file|write_file|list_dir/.test(line));

        expect(toolItemLines.length).toEqual(3);
        expect(toolItemLines.some(line => line.includes('› write_file'))).toBe(true);
    }

    @Test('tasks panel renders each background task feed line on its own line')
    async renderBackgroundTaskFeedLinesPerTask() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setTasksFocused(true);
        ref.instance.sessionState.setBackgroundTaskFeed([
            { id: 'bg-1', sessionId: 's-1', status: 'running', goal: 'first task', startedAt: 2 } as any,
            { id: 'bg-2', sessionId: 's-2', status: 'completed', goal: 'second task', startedAt: 1 } as any
        ]);
        await ref.render();

        const renderer = this.ctx.get(ConsoleRenderer);
        const tasksPanel = ref.hostView.query(AgentConsoleTasksPanelComponent) as ComponentRef<AgentConsoleTasksPanelComponent>;
        const feedLines = renderer.renderToLines(tasksPanel.hostView.rootNodes[0]);
        const taskFeedLines = feedLines.filter(line => /bg-1|bg-2/.test(line));

        expect(taskFeedLines.length).toEqual(2);
        expect(taskFeedLines.some(line => line.includes('bg-1'))).toBe(true);
        expect(taskFeedLines.some(line => line.includes('bg-2'))).toBe(true);
    }

    @Test('pressing e inline-expands the selected collapsed message without opening detail')
    async inlineExpandKeyExpandsSelectedMessage() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const state = ref.instance.sessionState;
        state.setConsoleOptions({ messageLayout: 'viewport', auxiliaryPreviewLines: 3, messagesVisibleItems: 20 });
        state.setMessages([
            { id: 'a1', role: 'assistant', content: Array.from({ length: 12 }, (_, index) => `alpha line ${index + 1}`).join('\n'), createdAt: 1, metadata: { uiEventType: 'reasoning' } } as any,
            { id: 'a2', role: 'assistant', content: 'final answer', createdAt: 2 } as any
        ]);
        navigationFor(state).setFocused(true);
        state.setSelectedMessageId('a1');
        await settleDynamicMessages(ref);

        const renderer = this.ctx.get(ConsoleRenderer);
        const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const collapsedLines = renderer.renderToLines(panel.hostView.rootNodes[0]);
        expect(collapsedLines.some(line => line.includes('alpha line 6'))).toBe(false);

        expect(await state.handleFocusKey('e', navigationFor(state))).toEqual(true);
        expect(state.messageDetailOpen).toBe(false);

        await settleDynamicMessages(ref);
        const expandedLines = renderer.renderToLines(panel.hostView.rootNodes[0]);
        expect(expandedLines.some(line => line.includes('alpha line 1'))).toBe(true);
        expect(expandedLines.some(line => line.includes('alpha line 6'))).toBe(true);
        expect(expandedLines.some(line => line.includes('alpha line 12'))).toBe(true);
        expect(expandedLines.some(line => line.includes('final answer'))).toBe(true);
    }

    @Test('e keeps multiple messages inline-expanded at once and toggles back off')
    async inlineExpandHandlesMultipleSelections() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const state = ref.instance.sessionState;
        state.setConsoleOptions({ messageLayout: 'viewport', auxiliaryPreviewLines: 3, messagesVisibleItems: 20 });
        state.setMessages([
            { id: 'ma1', role: 'assistant', content: Array.from({ length: 12 }, (_, index) => `alpha line ${index + 1}`).join('\n'), createdAt: 1, metadata: { uiEventType: 'reasoning' } } as any,
            { id: 'ma2', role: 'assistant', content: Array.from({ length: 12 }, (_, index) => `beta line ${index + 1}`).join('\n'), createdAt: 2, metadata: { uiEventType: 'reasoning' } } as any,
            { id: 'ma3', role: 'assistant', content: 'final answer', createdAt: 3 } as any
        ]);
        navigationFor(state).setFocused(true);
        state.setSelectedMessageId('ma1');
        await settleDynamicMessages(ref);

        expect(await state.handleFocusKey('e', navigationFor(state))).toEqual(true);
        state.setSelectedMessageId('ma2');
        expect(await state.handleFocusKey('e', navigationFor(state))).toEqual(true);

        await settleDynamicMessages(ref);
        const renderer = this.ctx.get(ConsoleRenderer);
        const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const lines = renderer.renderToLines(panel.hostView.rootNodes[0]);
        expect(lines.some(line => line.includes('alpha line 6'))).toBe(true);
        expect(lines.some(line => line.includes('beta line 6'))).toBe(true);

        state.setSelectedMessageId('ma1');
        expect(await state.handleFocusKey('e', navigationFor(state))).toEqual(true);
        await settleDynamicMessages(ref);
        const linesAfterToggle = renderer.renderToLines(panel.hostView.rootNodes[0]);
        expect(linesAfterToggle.some(line => line.includes('alpha line 6'))).toBe(false);
        expect(linesAfterToggle.some(line => line.includes('beta line 6'))).toBe(true);
    }

    @Test('renders focused tool runs panel with selected run details')
    async renderFocusedToolRunsPanel() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.clearToolActivity();
        ref.instance.sessionState.setToolRunsFocused(false);
        ref.instance.sessionState.upsertToolRun({
            name: 'read_file', status: 'success', durationMs: 100, message: 'ok', inputSummary: 'read a.ts', outputSummary: 'content', updatedAt: 1
        });
        ref.instance.sessionState.upsertToolRun({
            name: 'terminal', status: 'running', message: 'npm test', inputSummary: 'npm test', updatedAt: 2
        });
        ref.instance.sessionState.setToolRunsFocused(true);
        await ref.render();

        const renderer = this.ctx.get(ConsoleRenderer);
        const runsPanel = ref.hostView.query(AgentConsoleToolRunsPanelComponent) as ComponentRef<AgentConsoleToolRunsPanelComponent>;
        const runLines = renderer.renderToLines(runsPanel.hostView.rootNodes[0]);

        expect(ref.instance.showToolRunsPanel).toBe(true);
        expect(runLines.some(line => line.includes('tool runs 2'))).toBe(true);
        expect(runLines.some(line => line.includes('running 1'))).toBe(true);
        expect(runLines.some(line => line.includes('› terminal'))).toBe(true);
        expect(runLines.some(line => line.includes('terminal [running]'))).toBe(true);
        expect(runLines.some(line => line.includes('in npm test'))).toBe(true);
    }

    @Test('tool runs panel stays hidden until focused')
    async toolRunsPanelHiddenUntilFocused() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.clearToolActivity();
        ref.instance.sessionState.setToolRunsFocused(false);
        ref.instance.sessionState.upsertToolRun({
            name: 'read_file', status: 'success', durationMs: 100, message: 'ok', updatedAt: 1
        });
        await ref.render();

        const runsPanel = ref.hostView.query(AgentConsoleToolRunsPanelComponent) as ComponentRef<AgentConsoleToolRunsPanelComponent>;

        expect(ref.instance.showToolRunsPanel).toBe(false);
        expect(runsPanel.instance.toolRunsSummaryLabel.includes('tool runs 1')).toBe(true);

        ref.instance.sessionState.setToolRunsFocused(true);
        expect(ref.instance.showToolRunsPanel).toBe(true);
    }

    @Test('renders focused approval list with selected request details')
    async renderFocusedApprovalList() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setPendingApprovals([
            {
                id: 'approval-1',
                toolName: 'write_file',
                sessionId: 'console',
                reason: 'Writing files requires approval.',
                summary: 'Writing files requires approval.',
                hasInput: true,
                inputSummary: '{"path":"notes.txt"}',
                createdAt: 1,
                timeoutMs: 30000
            } as any,
            {
                id: 'approval-2',
                toolName: 'terminal',
                sessionId: 'console',
                reason: 'Shell execution requires approval.',
                summary: 'Shell execution requires approval.',
                hasInput: true,
                inputSummary: 'npm test',
                createdAt: 2,
                timeoutMs: 60000
            } as any
        ]);
        ref.instance.sessionState.setApprovalsFocused(true);
        ref.instance.sessionState.setSelectedApprovalId('approval-2');
        await ref.render();

        const renderer = this.ctx.get(ConsoleRenderer);
        const approvalsPanel = ref.hostView.query(AgentConsoleApprovalsPanelComponent) as ComponentRef<AgentConsoleApprovalsPanelComponent>;
        const approvalLines = renderer.renderToLines(approvalsPanel.hostView.rootNodes[0]);

        expect(approvalLines.some(line => line.includes('approvals 2'))).toBe(true);
        expect(approvalLines.some(line => line.includes('› terminal (approval)'))).toBe(true);
        expect(approvalLines.some(line => line.includes('Shell execution requires approval.'))).toBe(true);
        expect(approvalLines.some(line => line.includes('npm test'))).toBe(true);
    }

    @Test('renders a file diff inside the approval prompt')
    async renderApprovalDiff() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setPendingApprovals([{
            id: 'approval-diff',
            toolName: 'edit_file',
            sessionId: 'console',
            reason: 'Editing files requires approval.',
            summary: 'Editing files requires approval.',
            hasInput: true,
            inputSummary: JSON.stringify({ path: 'notes.txt', oldString: 'before', newString: 'after' }),
            diffPreview: ['--- a/notes.txt', '+++ b/notes.txt', '-before', '+after'].join('\n'),
            createdAt: 1,
            timeoutMs: 30000
        } as any]);
        ref.instance.sessionState.setApprovalsFocused(true);
        ref.instance.sessionState.setSelectedApprovalId('approval-diff');
        await ref.render();

        const renderer = this.ctx.get(ConsoleRenderer);
        const approvalsPanel = ref.hostView.query(AgentConsoleApprovalsPanelComponent) as ComponentRef<AgentConsoleApprovalsPanelComponent>;
        const approvalLines = renderer.renderToLines(approvalsPanel.hostView.rootNodes[0]);

        expect(approvalLines.some(line => line.includes('notes.txt +1 −1'))).toBe(true);
        expect(approvalLines.some(line => line.includes('-before'))).toBe(true);
        expect(approvalLines.some(line => line.includes('+after'))).toBe(true);
        expect(approvalLines.every(line => !line.includes('{"path"'))).toBe(true);
    }

    @Test('renders a paged message detail panel only while it is open')
    async renderMessageDetailPanel() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setConsoleOptions({
            messageToggleInteraction: 'enter',
            messageDetailVisibleLines: 7
        });
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: '\tline1\n\tline2\n\tline3\n\tline4\n\tline5\n\tline6\n\tline7', createdAt: 1 } as any
        ]);
        ref.instance.sessionState.focusLatestLongMessage();
        await Promise.resolve();
        ref.instance.sessionState.openMessageDetail();
        await ref.render();
        await Promise.resolve();

        const detailPanel = ref.hostView.query(AgentConsoleMessagePanelComponent) as ComponentRef<AgentConsoleMessagePanelComponent> | null;
        const detailLines = detailPanel?.instance.detailLines || [];

        expect(detailPanel).toBeTruthy();
        expect(detailLines.some(line => line.includes('line1'))).toBe(true);
        expect(detailLines.some(line => line.includes('line7'))).toBe(true);
    }

}
