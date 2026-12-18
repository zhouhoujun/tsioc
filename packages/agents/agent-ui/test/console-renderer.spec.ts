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

@Suite('Agent Console Dashboard Renderer')
export class AgentConsoleDashboardRendererTest {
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

    @Test('renders agent console through console template module')
    async render() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: 'hello', createdAt: 1 } as any,
            { id: 'a1', role: 'assistant', content: 'world', createdAt: 2 } as any
        ]);
        ref.instance.sessionState.setSessions([
            { id: 'default', current: true, messageCount: 2, updatedAt: 2, workspace: '/tmp/workspace-a' } as any,
            { id: 'chat-2', current: false, messageCount: 1, updatedAt: 1, workspace: '/tmp/workspace-b' } as any
        ]);
        ref.instance.sessionState.setTasksCount(1);
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.setTokenUsage({
            promptTokens: 120,
            completionTokens: 1080,
            totalTokens: 1200
        });
        await settleDynamicMessages(ref);
        const renderer = this.ctx.get(ConsoleRenderer);
        const root = ref.hostView.rootNodes[0] as ConsoleElement;
        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const inputPanel = ref.hostView.query(AgentConsoleInputPanelComponent) as ComponentRef<AgentConsoleInputPanelComponent>;
        const statusPanel = ref.hostView.query(AgentConsoleStatusPanelComponent) as ComponentRef<AgentConsoleStatusPanelComponent>;
        const lines = renderer.renderToLines(root);
        const sessionsPanel = ref.hostView.query(AgentConsoleSessionsPanelComponent) as ComponentRef<AgentConsoleSessionsPanelComponent>;
        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        const sessionLines = renderer.renderToLines(sessionsPanel.hostView.rootNodes[0]);
        const messageLines = renderer.renderToLines(messagesPanel.hostView.rootNodes[0]);
        const inputLines = renderer.renderToLines(inputPanel.hostView.rootNodes[0]);

        expect(root.tagName).toEqual('div');
        expect(lines.some(line => line.includes('@build'))).toBe(true);
        expect(ref.hostView.query(AgentConsoleStatusPanelComponent)).toBeTruthy();
        expect(workingPanel).toBeTruthy();
        const workingLines = renderer.renderToLines(workingPanel.hostView.rootNodes[0]);
        expect(workingLines.some(line => line.includes('Working'))).toBe(true);
        expect(workingLines.some(line => line.includes('1.2K tokens'))).toBe(true);
        expect(messageLines.some(line => line.includes('›') && line.includes('hello'))).toBe(true);
        expect(messageLines.some(line => line.includes('world') && !line.includes('•'))).toBe(true);
        expect(ref.hostView.query(AgentConsoleSessionsPanelComponent)).toBeTruthy();
        expect(ref.hostView.query(AgentConsoleInputPanelComponent)).toBeTruthy();
        expect(ref.hostView.query(AgentConsoleWorkingPanelComponent)).toBeTruthy();
        expect(ref.hostView.query(AgentConsoleToolsPanelComponent)).toBeTruthy();
        expect(ref.hostView.query(AgentConsoleToolRunsPanelComponent)).toBeTruthy();
        expect(ref.hostView.query(AgentConsoleMessagesPanelComponent)).toBeTruthy();
        expect(ref.hostView.query(AgentConsoleActivityPanelComponent)).toBeTruthy();
        const statusLines = renderer.renderToLines(statusPanel.hostView.rootNodes[0]);
        expect(statusLines.some(line => line.includes('deepseek-v4-flash') && line.includes('1.2K'))).toBe(true);
        expect(inputLines.some(line => line.includes('1.2K'))).toEqual(false);
    }

    @Test('working elapsed time advances without business state changes')
    async workingElapsedAdvancesOnClock() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.turnStartedAt = Date.now();
        await Promise.resolve();
        const renderer = this.ctx.get(ConsoleRenderer);
        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        const root = workingPanel.hostView.rootNodes[0];
        expect(renderer.renderToLines(root).some(line => line.includes('(0s'))).toBe(true);
        await new Promise(resolve => setTimeout(resolve, 1_250));
        expect(renderer.renderToLines(root).some(line => /\((1|2)s/.test(line))).toBe(true);
    }

    @Test('renders message history before plan panel in root output')
    async renderMessagesBeforePlanPanel() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setTasksFocused(false);
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: 'design exam system', createdAt: 1 } as any,
            { id: 'a1', role: 'assistant', content: 'Analyzing request', createdAt: 2 } as any
        ]);
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Design architecture', status: 'in_progress' },
            { id: 'p2', content: 'Generate project structure', status: 'pending' }
        ] as any);
        await Promise.resolve();

        const renderer = this.ctx.get(ConsoleRenderer);
        const root = ref.hostView.rootNodes[0] as ConsoleElement;
        const lines = renderer.renderToLines(root);
        const messageIndex = lines.findIndex(line => line.includes('design exam system'));
        const planIndex = lines.findIndex(line => line.includes('计划 1/2'));

        expect(messageIndex).toBeGreaterThanOrEqual(0);
        expect(planIndex).toBeGreaterThanOrEqual(0);
        expect(messageIndex).toBeLessThan(planIndex);
    }

    @Test('plan panel summary shows thread scope suffix when thread plan is active')
    async planPanelSummaryShowsThreadScopeSuffix() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: 'thread plan request', createdAt: 1 } as any
        ]);
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Design architecture', status: 'in_progress' },
            { id: 'p2', content: 'Generate project structure', status: 'pending' }
        ] as any, 'chat-a', 'thread');
        ref.instance.sessionState.setTasksFocused(true);
        await Promise.resolve();

        const renderer = this.ctx.get(ConsoleRenderer);
        const root = ref.hostView.rootNodes[0] as ConsoleElement;
        const lines = renderer.renderToLines(root);

        expect(lines.some(line => line.includes('计划 2 · 进行中 2 · thread'))).toBe(true);
    }

    @Test('active plan renders once until the tasks panel is focused')
    async activePlanDoesNotDuplicateTheDefaultTranscript() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setTasksFocused(false);
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: 'current request', createdAt: 1 } as any
        ]);
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Current plan step', status: 'in_progress' },
            { id: 'p2', content: 'Verify result', status: 'pending' }
        ] as any);
        await Promise.resolve();

        expect(ref.instance.showTasksPanel).toBe(false);
        expect(ref.instance.sessionState.displayMessages.filter(message => message.id === '__plan_todo_inline__').length).toBe(1);

        ref.instance.sessionState.setTasksFocused(true);
        await Promise.resolve();
        expect(ref.instance.showTasksPanel).toBe(true);
    }

    @Test('unfocused plan panel does not expose persisted project summary')
    async unfocusedPlanPanelHidesProjectSummary() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Answer the current request', status: 'in_progress' }
        ] as any);
        ref.instance.sessionState.setProjectContext({
            projectSummary: `old weather ${'history '.repeat(40)}`
        });
        ref.instance.sessionState.setTasksFocused(false);
        await Promise.resolve();

        const tasksPanel = ref.hostView.query(AgentConsoleTasksPanelComponent) as ComponentRef<AgentConsoleTasksPanelComponent>;
        expect(ref.instance.showTasksPanel).toBe(false);
        expect(tasksPanel.instance.selectedTaskDetailLabel).toEqual('');
    }

    @Test('hides completed plan panel from root output')
    async hideCompletedPlanPanel() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: 'history stays visible', createdAt: 1 } as any
        ]);
        ref.instance.sessionState.setConsoleOptions({ timelineLabels: DEFAULT_TIMELINE_LABELS });
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Design architecture', status: 'completed' },
            { id: 'p2', content: 'Generate project structure', status: 'completed' }
        ] as any);
        await Promise.resolve();

        const renderer = this.ctx.get(ConsoleRenderer);
        const root = ref.hostView.rootNodes[0] as ConsoleElement;
        const lines = renderer.renderToLines(root);

        expect(lines.some(line => line.includes('history stays visible'))).toBe(true);
        expect(lines.some(line => line.includes('计划 2'))).toBe(false);
    }

    @Test('hides dashboard when only completed plan todos remain')
    async hideDashboardWhenOnlyCompletedPlanTodosRemain() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('idle');
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Design architecture', status: 'completed' },
            { id: 'p2', content: 'Generate project structure', status: 'completed' }
        ] as any);
        await Promise.resolve();

        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        expect(ref.instance.showWorkingPanel).toBe(false);
        expect(workingPanel.instance.shouldShow).toBe(false);
    }

    @Test('dashboard shows coding task counters when no plan todos exist')
    async dashboardShowsCodingTaskCountersWithoutPlanTodos() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.setReviewTasks([{
            id: 'task-1',
            title: 'Patch handlers',
            sourceSessionId: 'chat-a',
            status: 'running',
            updatedAt: 20
        } as any, {
            id: 'task-2',
            title: 'Review diff',
            sourceSessionId: 'chat-b',
            status: 'completed',
            updatedAt: 10
        } as any]);
        await Promise.resolve();

        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        expect(workingPanel.instance.shouldShow).toBe(true);
        expect(workingPanel.instance.dashboardCountersLabel.includes('tasks 1/2')).toBe(true);
        expect(workingPanel.instance.dashboardDetailLabel.includes('task task-1 · Patch handlers · running')).toBe(true);
    }

    @Test('dashboard shows tool run stats with success rate and average duration')
    async dashboardShowsToolRunStats() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.upsertToolRun({
            name: 'read_file', status: 'success', durationMs: 100, message: 'ok', updatedAt: 1
        });
        ref.instance.sessionState.upsertToolRun({
            name: 'write_file', status: 'error', durationMs: 300, message: 'denied', error: 'denied', updatedAt: 2
        });
        ref.instance.sessionState.upsertToolRun({
            name: 'search', status: 'success', durationMs: 200, message: 'found', updatedAt: 3
        });
        ref.instance.sessionState.upsertToolRun({
            name: 'terminal', status: 'running', message: 'npm test', updatedAt: 4
        });
        await settleDynamicMessages(ref);

        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        const stats = workingPanel.instance.dashboardStatsLabel;

        expect(stats.includes('runs 4')).toBe(true);
        expect(stats.includes('ok 2')).toBe(true);
        expect(stats.includes('fail 1')).toBe(true);
        expect(stats.includes('running 1')).toBe(true);
        expect(stats.includes('success 67%')).toBe(true);
        expect(stats.includes('avg 200ms')).toBe(true);
    }

    @Test('dashboard omits tool run stats when no runs exist')
    async dashboardOmitsToolRunStatsWithoutRuns() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.clearToolActivity();
        ref.instance.sessionState.setStatus('running');
        await settleDynamicMessages(ref);

        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        expect(workingPanel.instance.dashboardStatsLabel).toBe('');
    }

    @Test('dashboard shows summary quality digest when recorded')
    async dashboardShowsSummaryQualityDigest() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.setSummaryQualityDigest(
            'deepseek · 12 summary records · avg 84.2 · fallback 8.3% | anthropic · 5 summary records · avg 91.0 · fallback 0.0%'
        );
        await ref.render();
        await Promise.resolve();

        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        expect(workingPanel.instance.shouldShow).toBe(true);
        const quality = workingPanel.instance.dashboardQualityLabel;
        expect(quality.startsWith('quality · ')).toBe(true);
        expect(quality.includes('deepseek')).toBe(true);
        expect(quality.includes('avg 84.2')).toBe(true);
        expect(quality.includes('anthropic')).toBe(true);
        expect(quality.includes('avg 91.0')).toBe(true);
    }

    @Test('dashboard shows usage digest when recorded')
    async dashboardShowsUsageDigest() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.setUsageDigest(
            'day 2 turns · 12 in · 8 out · 20 total | week 7 turns · 40 in · 30 out · 70 total | all 9 turns · 52 in · 38 out · 90 total'
        );
        await ref.render();
        await Promise.resolve();

        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        expect(workingPanel.instance.dashboardUsageLabel).toContain('usage · ');
        expect(workingPanel.instance.dashboardUsageLabel).toContain('day 2 turns');
        expect(workingPanel.instance.dashboardUsageLabel).toContain('all 9 turns');
    }

    @Test('dashboard omits quality line when no digest recorded')
    async dashboardOmitsSummaryQualityDigestWithoutRecords() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.setSummaryQualityDigest('');
        await ref.render();
        await Promise.resolve();

        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        expect(workingPanel.instance.dashboardQualityLabel).toBe('');
    }

    @Test('dashboard shows turn diagnostics digest when recorded')
    async dashboardShowsTurnDiagnosticsDigest() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.setTurnDiagnosticsDigest(
            'all sessions · 12 turns · empty 8.3% · repeated 16.7% · clarif 0% · 3 compact(s) · saved 25K tokens'
        );
        await ref.render();
        await Promise.resolve();

        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        expect(workingPanel.instance.shouldShow).toBe(true);
        const diagnostics = workingPanel.instance.dashboardTurnDiagnosticsLabel;
        expect(diagnostics.startsWith('diagnostics · ')).toBe(true);
        expect(diagnostics.includes('12 turns')).toBe(true);
        expect(diagnostics.includes('empty 8.3%')).toBe(true);
        expect(diagnostics.includes('saved 25K tokens')).toBe(true);
    }

    @Test('dashboard omits turn diagnostics line when no digest recorded')
    async dashboardOmitsTurnDiagnosticsDigestWithoutRecords() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.setTurnDiagnosticsDigest('');
        await ref.render();
        await Promise.resolve();

        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        expect(workingPanel.instance.dashboardTurnDiagnosticsLabel).toBe('');
    }

    @Test('root output keeps dashboard visible for coding tasks without plan todos')
    async rootOutputKeepsDashboardVisibleForCodingTasksWithoutPlanTodos() {
            const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
            ref.instance.sessionState.setStatus('running');
            ref.instance.sessionState.setReviewTasks([{
                id: 'task-1',
                title: 'Patch handlers',
                sourceSessionId: 'chat-a',
                status: 'running',
                updatedAt: 20
            } as any, {
                id: 'task-2',
                title: 'Review diff',
                sourceSessionId: 'chat-b',
                status: 'completed',
                updatedAt: 10
            } as any]);
            await ref.render();
            await Promise.resolve();

            const renderer = this.ctx.get(ConsoleRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToLines(root);
            const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
            expect(lines.some(line => line.includes('tasks 1/2'))).toBe(true);
            expect(workingPanel.instance.dashboardCountersLabel.includes('tasks 1/2')).toBe(true);
    }

}
@Suite('Agent Console Attention Badge Repaint')
export class AgentConsoleAttentionBadgeRepaintTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, ConsoleTemplateModule, ComponentsModule]
        });
    }

    @After()
    async clean() { await this.ctx?.close(); }

    @Test('a second pending question bumps the badge without a manual render')
    async queuedQuestionBumpsBadge() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const state: any = ref.instance.sessionState;
        await ref.render();
        const renderer = this.ctx.get(ConsoleRenderer);
        const inputPanel = ref.hostView.query(AgentConsoleInputPanelComponent) as ComponentRef<AgentConsoleInputPanelComponent>;
        const paints = () => renderer.renderToLines(inputPanel.hostView.rootNodes[0]).join('\n');
        const question = (id: string, createdAt: number) => ({
            questionId: id, sessionId: state.sessionId, question: `Question ${id}`,
            options: ['a'], severity: 'medium', createdAt, updatedAt: createdAt, status: 'pending'
        });

        state.setPendingQuestion(question('q1', 1));
        await settleDynamicMessages(ref);
        expect(paints()).toContain('! 1');

        state.setPendingQuestion(question('q2', 2));
        // No manual render: the queue write itself must repaint the badge.
        await settleDynamicMessages(ref);
        expect(paints()).toContain('! 2');
    }
}
