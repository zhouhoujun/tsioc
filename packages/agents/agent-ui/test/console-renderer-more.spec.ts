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

@Suite('Agent Console Review Renderer')
export class AgentConsoleReviewRendererTest {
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

    @Test('renders coding task review panel with diff and worker details')
    async renderCodingTaskReviewPanel() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setReviewTasks([{
            id: 'task-0',
            title: 'Initial patch',
            status: 'failed',
            executionMode: 'parallel',
            lineageTaskCount: 2
        } as any, {
            id: 'task-1',
            title: 'Patch handlers',
            status: 'completed',
            executionMode: 'parallel',
            retryOfTaskId: 'task-0',
            lineageRootTaskId: 'task-0',
            retryDepth: 1,
            lineageTaskCount: 2
        } as any]);
        ref.instance.sessionState.setSelectedReviewTaskId('task-1');
        ref.instance.sessionState.openReview({
            id: 'task-1',
            title: 'Patch handlers',
            status: 'completed',
            result: {
                rollback: {
                    available: true,
                    checkpointId: 'checkpoint-task-1',
                    mode: 'parallel_worktree'
                }
            },
            metadata: {
                executionMode: 'parallel',
                retryOfTaskId: 'task-0',
                retrySourceTaskId: 'task-0',
                retrySequence: 1,
                checkpoints: [{
                    id: 'checkpoint-task-1',
                    status: 'available'
                }]
            }
        }, {
            executionMode: 'parallel',
            diff: {
                summary: '1 worker diff(s) captured',
                text: [
                    'diff --git a/src/a.ts b/src/a.ts',
                    '+new line',
                    'diff --git a/src/b.ts b/src/b.ts',
                    '-old line',
                    '+updated line'
                ].join('\n')
            },
            workers: [{
                workerId: 'worker-1',
                actionIds: ['edit-1'],
                status: 'completed',
                branch: 'coding-task/task1worker1',
                worktreePath: '.worktrees/task1worker1',
                diff: {
                    text: 'diff --git a/src/a.ts b/src/a.ts\n+new line'
                }
            }]
        });
        await ref.render();
        await Promise.resolve();

        const renderer = this.ctx.get(ConsoleRenderer);
        const reviewPanel = ref.hostView.query(AgentConsoleReviewPanelComponent) as ComponentRef<AgentConsoleReviewPanelComponent>;
        const reviewLines = renderer.renderToLines(reviewPanel.hostView.rootNodes[0]);

        expect(reviewLines.some(line => line.includes('task-1'))).toBe(true);
        expect(reviewLines.some(line => line.includes('Patch handlers'))).toBe(true);
        expect(reviewLines.some(line => line.includes('status completed · mode parallel · workers 1 · groups 2 · files 2 · rollback available'))).toBe(true);
        expect(reviewLines.some(line => line.includes('completed'))).toBe(true);
        expect(reviewLines.some(line => line.includes('parallel'))).toBe(true);
        expect(reviewLines.some(line => line.includes('lineage 2/2 root task-0'))).toBe(true);
        expect(reviewLines.some(line => line.includes('1 worker diff'))).toBe(true);
        expect(reviewLines.some(line => line.includes('group 1/2 aggregate'))).toBe(true);
        expect(reviewLines.some(line => line.includes('Review: ready · rollback available · lineage 2/2'))).toBe(true);
        expect(reviewLines.some(line => line.includes('Scope: 2 files changed · 1 worker · lineage 2 tasks'))).toBe(true);
        expect(reviewLines.some(line => line.includes('Rollback: available'))).toBe(true);
        expect(reviewLines.some(line => line.includes('Checkpoints: 1 total'))).toBe(true);
        expect(reviewLines.some(line => line.includes('Groups: 2'))).toBe(true);
        expect(reviewLines.some(line => line.includes('› [1/2] aggregate · aggregate'))).toBe(true);
        expect(reviewLines.some(line => line.includes('[2/2] worker-1 · worker'))).toBe(true);
        expect(reviewLines.some(line => line.includes('diff --git a/src/b.ts b/src/b.ts'))).toBe(false);
    }

    @Test('renders folded review hunks in the coding task review panel')
    async renderCodingTaskReviewPanelWithFoldedHunks() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.openReview({
            id: 'task-fold',
            title: 'Folded hunks',
            status: 'completed'
        }, {
            executionMode: 'parallel',
            diff: {
                summary: '1 file diff(s) captured',
                text: [
                    'diff --git a/src/live.ts b/src/live.ts',
                    '--- a/src/live.ts',
                    '+++ b/src/live.ts',
                    '@@ -1,2 +1,3 @@',
                    '-old first',
                    '+new first',
                    '@@ -10,2 +11,2 @@',
                    '-old second',
                    '+new second'
                ].join('\n')
            },
            workers: []
        });
        ref.instance.sessionState.selectedReviewHunkIndex = 1;
        ref.instance.sessionState.toggleReviewHunkFold();
        const foldIndex = ref.instance.sessionState.reviewDetailLines.findIndex(line => line.includes('folded hunk'));
        ref.instance.sessionState.reviewDetailScroll = Math.max(0, foldIndex - 1);
        await ref.render();
        await Promise.resolve();

        const renderer = this.ctx.get(ConsoleRenderer);
        const reviewPanel = ref.hostView.query(AgentConsoleReviewPanelComponent) as ComponentRef<AgentConsoleReviewPanelComponent>;
        const reviewLines = renderer.renderToLines(reviewPanel.hostView.rootNodes[0]);

        expect(reviewLines.some(line => line.includes('folded hunk +1 -1'))).toBe(true);
        expect(reviewLines.some(line => line.includes('-old second'))).toBe(false);
        expect(reviewLines.some(line => line.includes('@@ -10,2 +11,2 @@'))).toBe(true);
    }

    @Test('folding a hunk repaints without a manual render')
    async foldRepaintsThroughBindings() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.openReview({
            id: 'task-fold-live',
            title: 'Folded live',
            status: 'completed'
        }, {
            executionMode: 'parallel',
            diff: {
                summary: '1 file diff(s) captured',
                text: [
                    'diff --git a/src/live.ts b/src/live.ts',
                    '--- a/src/live.ts',
                    '+++ b/src/live.ts',
                    '@@ -1,2 +1,3 @@',
                    '-old first',
                    '+new first',
                    '@@ -10,2 +11,2 @@',
                    '-old second',
                    '+new second'
                ].join('\n')
            },
            workers: []
        });
        ref.instance.sessionState.selectedReviewHunkIndex = 1;
        await settleDynamicMessages(ref);
        await ref.render();

        const renderer = this.ctx.get(ConsoleRenderer);
        const reviewPanel = ref.hostView.query(AgentConsoleReviewPanelComponent) as ComponentRef<AgentConsoleReviewPanelComponent>;
        const totalLines = (): number => {
            const painted = renderer.renderToLines(reviewPanel.hostView.rootNodes[0]).join('\n');
            const match = painted.match(/lines \d+-\d+ \/ (\d+)/);
            return match ? Number(match[1]) : NaN;
        };
        const before = totalLines();
        expect(Number.isFinite(before)).toBe(true);

        ref.instance.sessionState.toggleReviewHunkFold();
        // No `ref.render()` here: the state write itself must repaint, which
        // only happens when the folded-hunk set is replaced (Set is not proxied).
        await settleDynamicMessages(ref);
        const after = totalLines();
        expect(Number.isFinite(after)).toBe(true);
        // Only the toggle write happened between the two paints.
        expect(after).not.toEqual(before);
    }

    @Test('renders side-by-side review hunks in the coding task review panel')
    async renderCodingTaskReviewPanelWithSideBySide() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.openReview({
            id: 'task-sxs',
            title: 'Side by side',
            status: 'completed'
        }, {
            executionMode: 'parallel',
            diff: {
                summary: '1 file diff(s) captured',
                text: [
                    'diff --git a/src/a.ts b/src/a.ts',
                    '--- a/src/a.ts',
                    '+++ b/src/a.ts',
                    '@@ -1,2 +1,2 @@',
                    '-old first',
                    '+new first'
                ].join('\n')
            },
            workers: []
        });
        ref.instance.sessionState.reviewSideBySide = true;
        const pairIndex = ref.instance.sessionState.reviewDetailLines.findIndex(line => line.includes('old first'));
        ref.instance.sessionState.reviewDetailScroll = Math.max(0, pairIndex);
        await ref.render();
        await Promise.resolve();

        const renderer = this.ctx.get(ConsoleRenderer);
        const reviewPanel = ref.hostView.query(AgentConsoleReviewPanelComponent) as ComponentRef<AgentConsoleReviewPanelComponent>;
        const reviewLines = renderer.renderToLines(reviewPanel.hostView.rootNodes[0]);

        expect(reviewLines.some(line => line.includes('old first │ new first'))).toBe(true);
        expect(reviewLines.some(line => line.includes('-old first'))).toBe(false);
        expect(reviewLines.some(line => line.includes('+new first'))).toBe(false);
    }

    @Test('renders coding task inspector panel with task summary')
    async renderCodingTaskInspectorPanel() {
            const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
            ref.instance.sessionState.setTaskRecords([{
                id: 'task-0',
                sourceSessionId: 'chat-b',
                title: 'Initial patch',
                status: 'failed',
                result: {
                    executionMode: 'parallel',
                    workers: [{ workerId: 'worker-1' }, { workerId: 'worker-2' }],
                    aggregate: {
                        totalWorkers: 2,
                        completedWorkers: 1,
                        failedWorkers: 1,
                        status: 'partial_failure'
                    },
                    rollback: {
                        available: true
                    }
                },
                metadata: {
                    executionMode: 'parallel',
                    checkpoints: [{ id: 'checkpoint-task-0', status: 'available' }]
                },
                planning: {
                    summary: 'Initial patch summary'
                },
                goal: 'Initial patch goal',
                actions: [
                    { title: 'Edit initial handlers', status: 'completed', tool: 'edit_file', workerId: 'worker-1' },
                    { title: 'Retry beta path', status: 'failed', tool: 'edit_file', workerId: 'worker-2' }
                ]
            } as any, {
                id: 'task-1',
                sourceSessionId: 'chat-b',
                title: 'Patch handlers',
                status: 'completed',
                result: {
                    executionMode: 'parallel',
                    workers: [{ workerId: 'worker-1' }],
                    aggregate: {
                        totalWorkers: 1,
                        completedWorkers: 1,
                        failedWorkers: 0,
                        status: 'completed'
                    },
                    rollback: {
                        available: true
                    }
                },
                metadata: {
                    executionMode: 'parallel',
                    retryOfTaskId: 'task-0',
                    retrySequence: 1,
                    retryOfWorkerIds: ['worker-2'],
                    carryForwardWorkerIds: ['worker-1'],
                    checkpoints: [{ id: 'checkpoint-task-1', status: 'available' }]
                },
                planning: {
                    summary: 'Patch handlers summary'
                },
                goal: 'Patch handlers goal',
                actions: [
                    { title: 'Edit handlers', status: 'completed', tool: 'edit_file', workerId: 'worker-1' },
                    { title: 'Review diff', status: 'completed', tool: 'git_operations' }
                ]
            } as any]);
            ref.instance.sessionState.setProjectContext({
                projectLabel: 'exam-system',
                projectSummary: 'latest project summary',
                projectSessionCount: 2
            });
            ref.instance.sessionState.setReviewTasks([{
                id: 'task-0',
                title: 'Initial patch',
                sourceSessionId: 'chat-b',
                status: 'failed',
                executionMode: 'parallel',
                lineageTaskCount: 2,
                workerCount: 2,
                rollbackAvailable: true,
                checkpointSummary: '1 total · 1 available · 0 applied · 0 invalidated'
            } as any, {
                id: 'task-1',
                title: 'Patch handlers',
                sourceSessionId: 'chat-b',
                status: 'completed',
                executionMode: 'parallel',
                retryOfTaskId: 'task-0',
                retryDepth: 1,
                lineageTaskCount: 2,
                workerCount: 1,
                rollbackAvailable: true,
                checkpointSummary: '1 total · 1 available · 0 applied · 0 invalidated'
            } as any]);
            ref.instance.sessionState.setSelectedReviewTaskId('task-1');
            ref.instance.sessionState.setTasksFocused(true);
            const tasksPanel = ref.hostView.query(AgentConsoleTasksPanelComponent) as ComponentRef<AgentConsoleTasksPanelComponent>;

            expect(tasksPanel.instance.tasksSummaryLabel.includes('tasks 2')).toBe(true);
            expect(tasksPanel.instance.taskListLabel.includes('task-0 · Initial patch')).toBe(true);
            expect(tasksPanel.instance.taskListLabel.includes('Patch handlers')).toBe(true);
            expect(tasksPanel.instance.taskListLabel.includes('retry 1')).toBe(true);
            expect(tasksPanel.instance.taskListLabel.includes('from task-0')).toBe(true);
            expect(tasksPanel.instance.taskListLabel.includes('lineage 2')).toBe(true);
            expect(tasksPanel.instance.taskListLabel.includes('  - task-1 · Patch handlers')).toBe(true);
            expect(tasksPanel.instance.selectedTaskDetailLabel.includes('summary latest project summary')).toBe(true);
            expect(tasksPanel.instance.selectedTaskDetailLabel.includes('session chat-b')).toBe(true);
            expect(tasksPanel.instance.selectedTaskDetailLabel.includes('worker status completed')).toBe(true);
            expect(tasksPanel.instance.selectedTaskDetailLabel.includes('retry depth 1')).toBe(true);
            expect(tasksPanel.instance.selectedTaskDetailLabel.includes('lineage tasks 2')).toBe(true);
            expect(tasksPanel.instance.selectedTaskDetailLabel.includes('retry task-0')).toBe(true);
            expect(tasksPanel.instance.selectedTaskDetailLabel.includes('retry workers worker-2')).toBe(true);
            expect(tasksPanel.instance.selectedTaskDetailLabel.includes('carry forward worker-1')).toBe(true);
            expect(tasksPanel.instance.selectedTaskDetailLabel.includes('rollback available')).toBe(true);
            expect(tasksPanel.instance.selectedTaskDetailLabel.includes('checkpoints 1 total')).toBe(true);
            expect(tasksPanel.instance.selectedTaskDetailLabel.includes('1.')).toBe(true);
            expect(tasksPanel.instance.selectedTaskDetailLabel.includes('Edit handlers')).toBe(true);
    }

    @Test('tasks panel falls back to coding tasks when plan todos are completed')
    async tasksPanelFallsBackToCodingTasksWhenPlanIsCompleted() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Design architecture', status: 'completed' },
            { id: 'p2', content: 'Generate project structure', status: 'completed' }
        ] as any);
        ref.instance.sessionState.setReviewTasks([{
            id: 'task-1',
            title: 'Patch handlers',
            sourceSessionId: 'chat-a',
            status: 'running',
            updatedAt: 20
        } as any]);
        ref.instance.sessionState.setSelectedReviewTaskId('task-1');
        ref.instance.sessionState.setTasksFocused(true);
        const tasksPanel = ref.hostView.query(AgentConsoleTasksPanelComponent) as ComponentRef<AgentConsoleTasksPanelComponent>;

        expect(tasksPanel.instance.tasksSummaryLabel.includes('计划 2')).toBe(false);
        expect(tasksPanel.instance.tasksSummaryLabel.includes('tasks 1/1')).toBe(true);
        expect(tasksPanel.instance.taskListLabel.includes('Patch handlers')).toBe(true);
        expect(tasksPanel.instance.taskListLabel.includes('Design architecture')).toBe(false);
    }

    @Test('renders scheduled jobs panel with task details')
    async renderScheduledJobsPanel() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setScheduledTasks([{
            id: 'job-1',
            sessionId: 'console',
            prompt: 'later',
            scheduleType: 'once',
            runAt: Date.now() + 1000,
            nextRunAt: Date.now() + 1000,
            runCount: 0,
            failureCount: 0
        } as any]);
        ref.instance.sessionState.setSelectedScheduledTaskId('job-1');
        ref.instance.sessionState.setJobsFocused(true);
        const jobsPanel = ref.hostView.query(AgentConsoleJobsPanelComponent) as ComponentRef<AgentConsoleJobsPanelComponent>;
        await jobsPanel.render();

        const renderer = this.ctx.get(ConsoleRenderer);
        const jobLines = renderer.renderToLines(jobsPanel.hostView.rootNodes[0]);

        expect(jobLines.some(line => line.includes('jobs 1'))).toBe(true);
        expect(jobLines.some(line => line.includes('later'))).toBe(true);
        expect(jobLines.some(line => line.includes('pause/resume'))).toBe(true);
        expect(jobLines.some(line => line.includes('session console'))).toBe(true);
    }

}

@Suite('Agent Console TUI Renderer')
export class AgentConsoleTuiRendererTest {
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

    @Test('renders agent console panels when created from module context for tui chat')
    async renderFromModuleContext() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);
            const inputPanel = consoleRef.hostView.query(AgentConsoleInputPanelComponent) as ComponentRef<AgentConsoleInputPanelComponent>;
            inputPanel.instance.input = 'hello';
            await Promise.resolve();
            const inputLines = renderer.renderToTuiLines(inputPanel.hostView.rootNodes[0], { width: 36 });

            expect(inputLines.some((line: string) => line.includes('hello'))).toBe(true);
            expect(inputLines.some((line: string) => line.includes('>'))).toBe(true);
            expect(inputLines.some((line: string) => line.includes('\x1b['))).toBe(true);
            expect(consoleRef.hostView.query(AgentConsoleWorkingPanelComponent)).toBeTruthy();
            expect(consoleRef.hostView.query(AgentConsoleStatusPanelComponent)).toBeTruthy();
        } finally {
            await tuiCtx.close();
        }
    }


    @Test('a notice lands in the footer region so the viewport layout keeps it visible')
    async noticeRendersInsideFooterRegion() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);
            const state = consoleRef.instance.sessionState as any;
            state.setMessages(Array.from({ length: 24 }, (_value, index) => ({
                id: `m${index}`,
                role: 'user',
                content: `transcript row ${index}`,
                createdAt: index
            })));
            state.setNotice('Draft stashed as "default".');
            await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 10));

            const layout = renderer.renderToTuiLayout(consoleRef.hostView.rootNodes, { width: 72 });
            const footers = layout.regions.filter(region => region.id === 'footer');
            expect(footers.length).toBeGreaterThan(0);
            const noticeRow = layout.lines.findIndex(line => line.includes('Draft stashed as'));
            expect(noticeRow).toBeGreaterThanOrEqual(0);
            // Status content has its own footer region below the composer.
            expect(footers.some(footer => noticeRow >= footer.startRow && noticeRow < footer.endRow)).toBe(true);
        } finally {
            await tuiCtx.close();
        }
    }


    @Test('the session picker lands in the footer region so a long transcript cannot hide it')
    async sessionPickerRendersInsideFooterRegion() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);
            const state = consoleRef.instance.sessionState as any;
            state.setMessages(Array.from({ length: 24 }, (_value, index) => ({
                id: `m${index}`,
                role: 'user',
                content: `transcript row ${index}`,
                createdAt: index
            })));
            state.setSessions([
                { id: 'session-alpha', workspace: '/work/demo', messageCount: 3, createdAt: 1, updatedAt: 2 },
                { id: 'session-beta', workspace: '/work/demo', messageCount: 4, createdAt: 3, updatedAt: 4 }
            ]);
            state.setStatusline([]);
            state.consoleOptions = { ...state.consoleOptions, showStatusline: false };
            state.setSessionsFocused(true);
            await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 10));

            const layout = renderer.renderToTuiLayout(consoleRef.hostView.rootNodes, { width: 72 });
            const pickerRow = layout.lines.findIndex((line, index) => (line.includes('session-alpha') || line.includes('session-beta'))
                && layout.regions.some(region => region.id === 'footer' && index >= region.startRow && index < region.endRow));
            // The row must belong to a footer region: only those stay fixed in the
            // viewport layout (transcript rows scroll away).
            expect(pickerRow).toBeGreaterThanOrEqual(0);
        } finally {
            await tuiCtx.close();
        }
    }


    @Test('the approvals panel lands in the menu overlay so a long transcript cannot hide it')
    async approvalsPanelRendersInsideFooterRegion() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);
            const state = consoleRef.instance.sessionState as any;
            state.setMessages(Array.from({ length: 24 }, (_value, index) => ({
                id: `m${index}`,
                role: 'user',
                content: `transcript row ${index}`,
                createdAt: index
            })));
            state.setPendingApprovals([{
                id: 'approval-abcdef12',
                sessionId: 'session-1',
                toolName: 'terminal',
                input: { command: 'rm -rf /tmp/audit' },
                createdAt: Date.now(),
                status: 'pending'
            }]);
            state.setStatusline([]);
            state.consoleOptions = { ...state.consoleOptions, showStatusline: false };
            state.setApprovalsFocused(true);
            await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 10));

            const layout = renderer.renderToTuiLayout(consoleRef.hostView.rootNodes, { width: 72 });
            // The status panel also prints "Approval required: terminal (...)", so
            // match the panel's own action hint to prove the panel is in the menu overlay.
            const approvalRow = layout.lines.findIndex(line => line.includes('Esc Deny'));
            expect(approvalRow).toBeGreaterThanOrEqual(0);
            expect(layout.regions.some(region => region.id === 'menu'
                && approvalRow >= region.startRow && approvalRow < region.endRow)).toEqual(true);
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('approval options are mouse clickable in the TUI menu')
    async approvalOptionsClickable() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const state: any = consoleRef.instance.sessionState;
            const resolved: Array<{ decision: string; requestId: string }> = [];
            let alwaysAllowed = 0;
            state.resolveApprovalAction = async (decision: string, requestId: string) => {
                resolved.push({ decision, requestId });
            };
            state.approvalAlwaysAllowAction = async () => { alwaysAllowed += 1; };
            state.setPendingApprovals([{
                id: 'approval-1',
                sessionId: 'console',
                toolName: 'write_file',
                input: { path: 'README.md' },
                inputSummary: 'write README.md',
                reason: 'Writing files requires approval.',
                createdAt: 1,
                timeoutMs: 30000,
                status: 'pending'
            }]);
            state.setApprovalsFocused(true);
            await settleDynamicMessages(consoleRef);

            surface = new TuiTerminalSurface({
                renderer: tuiCtx.get(TuiRenderer),
                root: consoleRef.elementRef.nativeElement,
                width: 90,
                height: 32,
                nativeScrollback: false,
                scrollViewport: true,
                output: { write() { /* noop */ } }
            });
            surface.render();
            const option = (label: string) => surface!.clickTargets.find(target =>
                String((target.node as any)?.textContent || '').trim() === label);
            const click = async (label: string) => {
                const target = option(label);
                expect(target).toBeTruthy();
                surface!.dispatchClickAt(target!.node);
                await settleDynamicMessages(consoleRef);
            };

            await click('a  Allow once');
            await click('A  Always allow (session)');
            await click('d  Deny');
            expect(resolved).toEqual([
                { decision: 'approve', requestId: 'approval-1' },
                { decision: 'deny', requestId: 'approval-1' }
            ]);
            expect(alwaysAllowed).toEqual(1);
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('renders live input content in root tui tree')
    async renderLiveInputInRootTree() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);

            consoleRef.instance.sessionState.setInput('hello');
            await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 10));

            const rootLines = renderer.renderToTuiLines(consoleRef.hostView.rootNodes, { width: 60 });
            expect(rootLines.some((line: string) => line.includes('hello'))).toBe(true);
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('final tui output has no trailing one-cell background block on input or user text')
    async noTrailingBackgroundCellInTui() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);
            consoleRef.instance.sessionState.setInput('draft-text');
            consoleRef.instance.sessionState.setMessages([
                { id: 'u1', role: 'user', content: 'timeline-user-text', createdAt: 1 } as any
            ]);
            await Promise.resolve();

            const lines = renderer.renderToTuiLines(consoleRef.hostView.rootNodes, { width: 60 });
            for (const marker of ['draft-text', 'timeline-user-text']) {
                const line = lines.find(value => value.includes(marker)) || '';
                const tail = line.slice(line.indexOf(marker) + marker.length);
                expect(tail).not.toMatch(/^\x1b\[0m\x1b\[[0-9;]*48;[0-9;]*m \x1b\[0m/);
            }
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('final verbose timeline renders one answer and no marker-only shells')
    async timelineDoesNotRepeatStreamSnapshotsOrFailureDetail() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);
            const state = consoleRef.instance.sessionState;
            const shared = '下面基于截至 2024 年的确定趋势，并结合行业延续方向做一个谨慎判断。';
            const finalAnswer = `${shared}\nAgent 最新技术发展方向主要集中在这几类：\n1. 从聊天助手走向可执行系统\n   - 自动写代码`;
            state.setTimelineMode('verbose');
            state.setMessages([
                { id: 'u1', role: 'user', content: 'Agent 最新技术发展方向', createdAt: 1 } as any,
                { id: 'a1', role: 'assistant', content: `我先快速查一下近期公开资料。\n${shared}\n1.\n   -\n   -`, createdAt: 2 } as any,
                {
                    id: 'e1', role: 'assistant', content: `web search unavailable\n${finalAnswer}`, createdAt: 3,
                    metadata: { uiKind: 'event', uiEventType: 'tool_failed', status: 'error' }
                } as any,
                { id: 'a2', role: 'assistant', content: finalAnswer, createdAt: 4 } as any
            ]);
            await settleDynamicMessages(consoleRef);

            const panel = consoleRef.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
            expect(panel.instance.visibleMessages.map(message => message.id)).toContain('a2');
            const visible = renderer.renderToTuiLines(panel.hostView.rootNodes[0], { width: 100 })
                .map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            expect(visible.join('\n').split('自动写代码').length - 1).toBe(1);
            expect(visible.some(line => /^\s*(?:\d+\.|[•◦▪])\s*$/.test(line))).toBe(false);
            expect(visible.some(line => line.includes('web search unavailable'))).toBe(true);
            expect(visible.some(line => line.includes('▍'))).toBe(false);
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('wraps markdown message lines in tui messages panel')
    async renderWrappedMarkdownMessageInTui() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);
            const messagesPanel = consoleRef.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;

            consoleRef.instance.sessionState.setMessages([
                {
                    id: 'a1',
                    role: 'assistant',
                    content: `**assistant**\n\`\`\`ts\n${'averylongconversationtoken'.repeat(4)}\n\`\`\``,
                    createdAt: 1
                } as any
            ]);
            await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 10));

            const lines = renderer.renderToTuiLines(messagesPanel.hostView.rootNodes[0], { width: 24 });
            const visibleLines = lines
                .map((line: string) => line.replace(/\x1b\[[0-9;]*m/g, '').trim())
                .filter(Boolean);

            expect(visibleLines.some((line: string) => line.includes('assistant'))).toBe(true);
            expect(visibleLines.some((line: string) => line.includes('**assistant**'))).toBe(false);
            expect(visibleLines.length).toBeGreaterThan(2);
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('renders user message row in tui messages panel')
    async renderUserMessageInTui() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);
            const messagesPanel = consoleRef.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;

            consoleRef.instance.sessionState.setMessages([
                {
                    id: 'u1',
                    role: 'user',
                    content: 'hello tui',
                    createdAt: 1
                } as any
            ]);
            await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 10));

            const lines = renderer.renderToTuiLines(messagesPanel.hostView.rootNodes[0], { width: 24 });
            const visibleLines = lines.map((line: string) => line.replace(/\x1b\[[0-9;]*m/g, ''));
            const userLine = visibleLines.find((line: string) => line.includes('hello tui')) || '';
            const styledUserLine = lines.find((line: string) => line.includes('hello tui')) || '';

            expect(userLine).toContain('hello tui');
            expect(styledUserLine).toContain('\x1b[48;2;36;36;36m');
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('activity panel hides turn activities and renders only visible activity kinds')
    async renderActivityPanelFiltersTurns() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(ConsoleRenderer);
            const activityPanel = consoleRef.hostView.query(AgentConsoleActivityPanelComponent) as ComponentRef<AgentConsoleActivityPanelComponent>;

            consoleRef.instance.sessionState.pushActivity('turn', 'hello');
            consoleRef.instance.sessionState.pushActivity('error', 'submit failed');
            await Promise.resolve();

            const lines = renderer.renderToLines(activityPanel.hostView.rootNodes[0]);
            expect(lines.some((line: string) => line.includes('turn:'))).toBe(false);
            expect(lines.some((line: string) => line.includes('error:'))).toBe(true);
            expect(lines.some((line: string) => line.includes('submit failed'))).toBe(true);
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('activity panel groups repeated steps without consuming timeline rows')
    async renderActivityPanelGroupsRepeatedSteps() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(ConsoleRenderer);
            const activityPanel = consoleRef.hostView.query(AgentConsoleActivityPanelComponent) as ComponentRef<AgentConsoleActivityPanelComponent>;

            consoleRef.instance.sessionState.pushActivity('tool', 'Inspect   directory');
            consoleRef.instance.sessionState.pushActivity('tool', 'Inspect directory');
            consoleRef.instance.sessionState.pushActivity('model', 'Preparing the response');
            await Promise.resolve();

            const lines = renderer.renderToLines(activityPanel.hostView.rootNodes[0]);
            expect(lines.filter((line: string) => line.includes('Inspect directory')).length).toBe(1);
            expect(lines.some((line: string) => line.includes('Inspect directory ×2'))).toBe(true);
            expect(lines.some((line: string) => line.includes('Preparing the response'))).toBe(true);
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('terminal surface updates working state and input from shared component state')
    async terminalSurfaceUpdatesSharedState() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        const output: string[] = [];
        let surface: TuiTerminalSurface | undefined;
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: consoleRef.elementRef.nativeElement,
                width: 80,
                output: { write: value => output.push(value) }
            });
            await Promise.resolve();

            consoleRef.instance.sessionState.setStatus('running');
            consoleRef.instance.sessionState.setInput('hello');
            consoleRef.instance.sessionState.setMessages([
                { id: 'surface-user', role: 'user', content: 'surface live message', createdAt: 1 } as any
            ]);
            await Promise.resolve();
            await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 10));

            expect(surface.lastRenderedLines.some(line => line.includes('Working'))).toBe(false);
            expect(surface.lastRenderedLines.some(line => line.includes('hello'))).toBe(true);
            expect(surface.lastRenderedLines.some(line => line.includes('surface live message'))).toBe(true);
            expect(surface.lastRenderedLines
                .map(line => line.replace(/\x1b\[[0-9;]*m/g, '').trim())
                .some(line => line.includes(consoleRef.instance.sessionState.model))).toBe(true);
            expect(output.join('')).toContain('hello');

            consoleRef.instance.sessionState.setMessages([
                { id: 'surface-user', role: 'user', content: 'surface live message', createdAt: 1 } as any,
                { id: 'surface-assistant', role: 'assistant', content: 'surface final reply', createdAt: 2 } as any
            ]);
            consoleRef.instance.sessionState.setStatus('idle');
            await Promise.resolve();
            await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 10));

            expect(surface.lastRenderedLines
                .map(line => line.replace(/\x1b\[[0-9;]*m/g, ''))
                .some(line => line.includes('Working'))).toBe(false);
            expect(surface.lastRenderedLines.some(line => line.includes('surface final reply'))).toBe(true);
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('renders the latest visible message content without a stable tail region')
    async rendersLatestVisibleMessageWithoutStableTailRegion() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);
            const messagesPanel = consoleRef.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;

            consoleRef.instance.sessionState.setMessages([
                { id: 'u1', role: 'user', content: 'keep-me', createdAt: 1 } as any,
                { id: 'a1', role: 'assistant', content: 'grow', createdAt: 2 } as any
            ]);
            await settleDynamicMessages(consoleRef);

            const layout = renderer.renderToTuiLayout(messagesPanel.hostView.rootNodes[0], { width: 80 });
            const tailRegion = layout.regions.find(region => region.id === 'message-tail');
            expect(tailRegion).toBeUndefined();
            const rendered = layout.lines
                .map((line: string) => line.replace(/\x1b\[[0-9;]*m/g, ''))
                .join('\n');
            expect(rendered).toContain('grow');
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('renders select menu in root tui tree when session state opens suggestions')
    async renderSelectMenuInRootTree() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);

            consoleRef.instance.sessionState.openSelectMenu('Suggestions', [
                {
                    label: '/help',
                    value: '/help',
                    description: 'Commands',
                    detail: {
                        command: '/help',
                        title: 'Help',
                        summary: 'Show available commands and mention shortcuts.'
                    }
                },
                {
                    label: '/tools',
                    value: '/tools',
                    description: 'Commands',
                    detail: {
                        command: '/tools',
                        title: 'Tools',
                        summary: 'Inspect the currently enabled tools for this session.'
                    }
                }
            ], 0, 'tab/enter accept');
            await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 10));

            const rootLines = renderer.renderToTuiLines(consoleRef.hostView.rootNodes, { width: 80 });
            expect(rootLines.some((line: string) => line.includes('/help'))).toBe(true);
            expect(rootLines.some((line: string) => /\/help\s{2,}Commands/.test(line))).toBe(true);
            expect(rootLines.some((line: string) => line.includes('Suggestions'))).toBe(false);
            expect(rootLines.some((line: string) => line.includes('Preview'))).toBe(false);
            expect(rootLines.some((line: string) => line.includes('"command": "/help"'))).toBe(false);
            expect(rootLines.some((line: string) => /[┌┐└┘]/.test(line))).toBe(false);
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('renders selected select-menu option beyond the first page')
    async renderScrolledSelectMenuWindow() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);

            consoleRef.instance.sessionState.openSelectMenu('Many options', Array.from({ length: 16 }, (_value, index) => ({
                label: `Option ${index + 1}`,
                value: `option-${index + 1}`
            })), 12, 'up/down move');
            await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 10));

            const rootLines = renderer.renderToTuiLines(consoleRef.hostView.rootNodes, { width: 80 });
            expect(rootLines.some((line: string) => line.includes('› 13. Option 13'))).toBe(true);
            expect(rootLines.some((line: string) => line.includes('16. Option 16'))).toBe(true);
            // Only the option window scrolls; the title and hint stay put.
            expect(rootLines.some((line: string) => line.includes('Many options'))).toBe(true);
            expect(rootLines.some((line: string) => line.includes('up/down move'))).toBe(true);
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('updates select menu selection without rerendering root tree')
    async updateSelectMenuSelectionWithoutRootRender() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);

            consoleRef.instance.sessionState.openSelectMenu('Choices', [
                { label: 'First', value: 'first' },
                { label: 'Second', value: 'second' }
            ], 0);
            await Promise.resolve();
            let rootLines = renderer.renderToTuiLines(consoleRef.hostView.rootNodes, { width: 80 });
            expect(rootLines.some((line: string) => line.includes('› 1. First'))).toBe(true);

            consoleRef.instance.sessionState.setSelectMenuIndex(1);
            rootLines = renderer.renderToTuiLines(consoleRef.hostView.rootNodes, { width: 80 });
            expect(rootLines.some((line: string) => line.includes('› 2. Second'))).toBe(true);
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('renders focused session selection beyond the first page')
    async renderScrolledSessionWindow() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setSessions(Array.from({ length: 10 }, (_value, index) => ({
            id: `chat-${index + 1}`,
            current: index === 0,
            messageCount: index + 1,
            updatedAt: index + 1,
            workspace: '/tmp/project-a',
            projectKey: 'project:exam-system',
            projectId: 'exam-system',
            projectLabel: 'exam-system',
            projectSessionCount: 10
        })) as any);
        ref.instance.sessionState.setSessionsFocused(true);
        ref.instance.sessionState.setSelectedSessionId('chat-9');
        await ref.render();
        await Promise.resolve();

        const renderer = this.ctx.get(ConsoleRenderer);
        const sessionsPanel = ref.hostView.query(AgentConsoleSessionsPanelComponent) as ComponentRef<AgentConsoleSessionsPanelComponent>;
        const sessionLines = renderer.renderToLines(sessionsPanel.hostView.rootNodes[0]);

        expect(sessionLines.some(line => line.includes('sessions 10 · 9/10'))).toBe(true);
        expect(sessionLines.some(line => line.includes('project exam-system · 10 sessions'))).toBe(true);
        // Single-project lists read as title + age; the workspace prefix is only
        // added when the visible rows span several workspaces.
        expect(sessionLines.some(line => line.includes('› chat-9'))).toBe(true);
        expect(sessionLines.some(line => line.includes('chat-10'))).toBe(true);
        expect(sessionLines.some(line => line.includes('chat-8'))).toBe(true);
        expect(sessionLines.some(line => line.includes('[project-a]'))).toBe(false);
        expect(sessionLines.some(line => line.includes('chat-2'))).toBe(false);
        ref.instance.sessionState.setSessionsFocused(false);
    }

    @Test('setPlanTodos appends inline plan message to messages panel')
    async planTodoInlineMessageAppearsInMessagesPanel() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: 'build feature X', createdAt: 1 } as any,
            { id: 'a1', role: 'assistant', content: 'Starting work', createdAt: 2 } as any
        ]);
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Design architecture', status: 'in_progress' },
            { id: 'p2', content: 'Implement API', status: 'pending' },
            { id: 'p3', content: 'Write tests', status: 'pending' }
        ] as any);
        await Promise.resolve();

        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const messages = messagesPanel.instance.messages;
        const planMessage = messages.find(m => (m as any).id === '__plan_todo_inline__');

        expect(planMessage).toBeTruthy();
        expect(planMessage!.metadata?.uiKind).toEqual('plan-todo');
        expect(planMessage!.metadata?.planItems).toEqual([
            { id: 'p1', content: 'Design architecture', status: 'in_progress' },
            { id: 'p2', content: 'Implement API', status: 'pending' },
            { id: 'p3', content: 'Write tests', status: 'pending' }
        ]);
        expect(planMessage!.content).toContain('# 待办');
        expect(planMessage!.content).toContain('[•] Design architecture');
        expect(planMessage!.content).toContain('[ ] Implement API');
        expect(planMessage!.content).toContain('[ ] Write tests');
    }

    @Test('failed plan step can be reset with retry shortcut')
    async failedPlanStepRetriesFromTasksFocus() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const state = ref.instance.sessionState;
        state.setPlanTodos([
            { id: 'p1', content: 'Broken step', status: 'failed', error: 'test failed', blockedBy: ['p0'], elapsedMs: 1200 },
            { id: 'p2', content: 'Next step', status: 'pending' }
        ] as any);
        state.setTasksFocused(true);
        state.selectedPlanTodoIndex = 0;
        expect(await state.handleFocusKey('r', navigationFor(state))).toEqual(true);
        expect(state.planTodos[0].status).toEqual('pending');
        expect(state.planTodos[0].error).toBeUndefined();
        expect(state.planTodos[0].blockedBy).toBeUndefined();
        state.setTasksFocused(false);
        state.clearPlanTodos();
    }

    @Test('collapses long inline plans and expands them with Enter')
    async longInlinePlanTogglesWithEnter() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setPlanTodos(Array.from({ length: 13 }, (_, index) => ({
            id: `p${index + 1}`, content: `Step ${index + 1}`, status: index < 2 ? 'completed' : 'pending'
        })) as any);
        const collapsed = ref.instance.sessionState.displayMessages.find(m => m.id === '__plan_todo_inline__')!;
        expect(collapsed.content).toEqual('# 待办 · 13');
        expect(collapsed.metadata?.planCollapsed).toEqual(true);

        ref.instance.sessionState.setSelectedMessageId('__plan_todo_inline__');
        navigationFor(ref.instance.sessionState).setFocused(true);
        expect(await ref.instance.sessionState.handleFocusKey('enter', navigationFor(ref.instance.sessionState))).toEqual(true);
        const expanded = ref.instance.sessionState.displayMessages.find(m => m.id === '__plan_todo_inline__')!;
        expect(expanded.content).toContain('# 待办');
        expect(expanded.content).toContain('[✓] Step 1');
        expect(expanded.content).toContain('[ ] Step 13');
        expect(expanded.metadata?.planCollapsed).toEqual(false);
    }

    @Test('inline plan card sits right after the latest user request')
    async inlinePlanCardSitsAfterLatestUserRequest() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: 'first request', createdAt: 1 } as any,
            { id: 'a1', role: 'assistant', content: 'working on it', createdAt: 2 } as any,
            { id: 'u2', role: 'user', content: 'second request', createdAt: 3 } as any,
            { id: 'a2', role: 'assistant', content: 'still working', createdAt: 4 } as any
        ]);
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Step one', status: 'in_progress' }
        ] as any);

        const display = ref.instance.sessionState.displayMessages;
        const planIndex = display.findIndex(m => m.id === '__plan_todo_inline__');
        expect(planIndex).toBeGreaterThan(-1);
        expect(planIndex).toEqual(display.findIndex(m => m.id === 'u2') + 1);
    }

    @Test('expanded plan stays fully visible when messages are not focused')
    async expandedPlanStaysVisibleWhenUnfocused() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setPlanTodos(Array.from({ length: 13 }, (_, index) => ({
            id: `p${index + 1}`, content: `Step ${index + 1}`, status: index < 2 ? 'completed' : 'pending'
        })) as any);
        ref.instance.sessionState.setSelectedMessageId('__plan_todo_inline__');
        navigationFor(ref.instance.sessionState).setFocused(true);
        expect(await ref.instance.sessionState.handleFocusKey('enter', navigationFor(ref.instance.sessionState))).toEqual(true);
        navigationFor(ref.instance.sessionState).setFocused(false);

        const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const rendered = (panel.instance as any).renderedMessageItems as Array<{ lines: Array<{ messageId?: string; content: string }> }>;
        const planItem = rendered.find(item => item.lines.some(line => line.messageId === '__plan_todo_inline__'));
        const contents = planItem!.lines.map(line => line.content).join('\n');
        expect(contents).toContain('# 待办');
        expect(contents).toContain('[ ] Step 13');
    }

    @Test('scrolling a TUI dialog moves its content only, not title or footer')
    async textOverlayScrollKeepsChrome() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);
            const state: any = consoleRef.instance.sessionState;
            state.openTextOverlay('Long output', Array.from({ length: 60 }, (_value, index) => `line ${index + 1}`), 5);
            state.scrollTextOverlayPage(1);
            await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 10));

            const plain = (line: string) => String(line || '').replace(/\x1b\[[0-9;]*m/g, '');
            const lines = renderer.renderToTuiLines(consoleRef.hostView.rootNodes, { width: 80 }).map(plain);
            // Scrolled content stays inside the dialog body...
            const scroll = Number(state.textOverlay.scroll) || 0;
            expect(scroll).toBeGreaterThan(0);
            expect(lines.some(line => line.includes(`line ${scroll + 1}`))).toBe(true);
            expect(lines.some(line => line.trim() === 'line 1')).toBe(false);
            // ...while the title and key hint remain visible.
            expect(lines.some(line => line.includes('Long output'))).toBe(true);
            expect(lines.some(line => line.includes('Esc close') || line.includes('↑↓'))).toBe(true);
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('/keymap list opens a scrollable overlay that Esc closes')
    async keymapListOpensScrollableOverlay() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        await (ref.instance as any).handleCommand('/keymap list');
        expect(ref.instance.sessionState.hasTextOverlayFocus()).toBe(true);
        const panel = ref.hostView.query(AgentConsoleTextOverlayPanelComponent) as ComponentRef<AgentConsoleTextOverlayPanelComponent>;
        expect(panel).toBeTruthy();
        expect((panel.instance as any).visibleLines.length).toBeGreaterThan(0);

        ref.instance.sessionState.openTextOverlay('scroll', Array.from({ length: 60 }, (_, index) => `line ${index + 1}`));
        ref.instance.sessionState.scrollTextOverlayPage(1);
        expect(ref.instance.sessionState.textOverlay!.scroll).toBeGreaterThan(0);
        for (let index = 0; index < 20; index++) {
            ref.instance.sessionState.scrollTextOverlayPage(1);
        }
        const maxScroll = Math.max(0, 60 - ref.instance.sessionState.consoleOptions.reviewDetailVisibleLines);
        expect(ref.instance.sessionState.textOverlay!.scroll).toEqual(maxScroll);

        await ref.instance.sessionState.focusLayers.handleEscape(navigationFor(ref.instance.sessionState));
        expect(ref.instance.sessionState.hasTextOverlayFocus()).toBe(false);
    }

    @Test('the text overlay (/pair, /web) exposes a clickable ✕ close button')
    async textOverlayClosesFromCloseButton() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const state: any = consoleRef.instance.sessionState;
            state.openTextOverlay('pairing · 5 min', [
                'QR-ROW-1',
                'QR-ROW-2',
                'QR-ROW-3',
                'http://127.0.0.1:3100/?pair=abc'
            ], 4);
            await settleDynamicMessages(consoleRef);

            surface = new TuiTerminalSurface({
                renderer: tuiCtx.get(TuiRenderer),
                root: consoleRef.elementRef.nativeElement,
                width: 90,
                height: 30,
                nativeScrollback: false,
                scrollViewport: true,
                output: { write() { /* noop */ } }
            });
            surface.render();

            const panelRef = consoleRef.hostView.query(AgentConsoleTextOverlayPanelComponent) as ComponentRef<AgentConsoleTextOverlayPanelComponent>;
            const panelElement = panelRef.elementRef.nativeElement;
            const insidePanel = (node: any) => {
                let current = node;
                while (current) {
                    if (current === panelElement) return true;
                    current = current.parentNode;
                }
                return false;
            };
            const close = surface.clickTargets.find(target =>
                String((target.node as any)?.textContent || '').trim() === '✕' && insidePanel(target.node));
            expect(close).toBeTruthy();

            surface.dispatchClickAt(close!.node);
            await settleDynamicMessages(consoleRef);
            expect(state.textOverlay).toBeNull();
            expect(state.hasTextOverlayFocus()).toEqual(false);
            // State closing alone is not enough: the reactive root must repaint
            // and remove the dialog from the visible terminal frame.
            expect(surface.lastRenderedLines.some(line => line.includes('pairing') || line.includes('QR-ROW-1'))).toEqual(false);
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('the dialog ✕ close button only targets the glyph, not the whole row')
    async dialogCloseHoverTargetsGlyph() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const state: any = consoleRef.instance.sessionState;
            state.openTextOverlay('pairing · 5 min', ['QR-ROW-1', 'QR-ROW-2'], 3);
            await settleDynamicMessages(consoleRef);

            surface = new TuiTerminalSurface({
                renderer: tuiCtx.get(TuiRenderer),
                root: consoleRef.elementRef.nativeElement,
                width: 90,
                height: 30,
                nativeScrollback: false,
                scrollViewport: true,
                output: { write() { /* noop */ } }
            });
            surface.render();
            // The tab strip also exposes a ✕; the dialog one sits lower on screen.
            const close = surface.clickTargets
                .filter(target => String((target.node as any)?.textContent || '').trim() === '✕')
                .sort((left, right) => right.y - left.y)[0];
            expect(close).toBeTruthy();
            // The old target spanned the full row; only the ambiguous ✕ glyph
            // (two cells in CJK terminals) may fade on hover.
            expect(close!.width).toEqual(2);
            expect(close!.x).toBeGreaterThan(1);

            surface.dispatchMouse({ button: 35, x: close!.x + 1, y: close!.y + 1, release: false });
            const hover = (surface as any).hoverTarget;
            expect(hover?.node).toBe(close!.node);
            expect(hover?.width).toEqual(2);
            expect((surface as any).hoverAlpha).toBeGreaterThan(0);

            // Hovering the blank part of the same row must not highlight it.
            surface.dispatchMouse({ button: 35, x: 1, y: close!.y + 1, release: false });
            expect((surface as any).hoverTarget).toBeUndefined();
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('long notices open a text overlay instead of the status strip')
    async longNoticeOpensTextOverlay() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        (ref.instance as any).notify('line1\nline2\nline3\nline4\nline5');
        expect(ref.instance.sessionState.hasTextOverlayFocus()).toBe(true);
        expect(ref.instance.sessionState.textOverlay!.title).toEqual('notice');
        ref.instance.sessionState.closeTextOverlay();

        (ref.instance as any).notify('short note');
        expect(ref.instance.sessionState.hasTextOverlayFocus()).toBe(false);
        expect(ref.instance.sessionState.notice).toEqual('short note');
    }

    @Test('ask_user surfaces a pending question card and fills the composer')
    async pendingQuestionCardFillsComposer() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        expect(ref.instance.showPendingQuestionPanel).toEqual(false);

        ref.instance.sessionState.setPendingQuestion({
            questionId: 'renderer-question', sessionId: ref.instance.sessionState.sessionId,
            question: 'Which database should we use?',
            options: ['postgres', 'sqlite'],
            context: 'affects schema migrations',
            severity: 'high', createdAt: Date.now(), status: 'pending',
            updatedAt: Date.now()
        });
        expect(ref.instance.showPendingQuestionPanel).toEqual(true);

        const panel = new AgentConsolePendingQuestionPanelComponent(ref.instance.sessionState);
        expect(panel.pendingQuestionTitle).toEqual('[high] ? Which database should we use?');
        expect(panel.pendingQuestionContext).toEqual('affects schema migrations');
        expect(panel.pendingQuestionOptionItems.map(item => item.label)).toEqual(['1. postgres', '2. sqlite']);
        expect(panel.pendingQuestionSelectionHint).toContain('selected 1/2');
        await ref.instance.sessionState.handleFocusKey('down', navigationFor(ref.instance.sessionState));
        expect(panel.pendingQuestionSelectionHint).toContain('selected 2/2');

        panel.onPendingQuestionOptionClick('sqlite');
        expect(ref.instance.sessionState.input).toEqual('sqlite');
        expect(ref.instance.sessionState.inputFocused).toEqual(true);

        ref.instance.sessionState.setPendingQuestion(null);
        expect(ref.instance.showPendingQuestionPanel).toEqual(false);
    }

    @Test('pending question supports keyboard selection and dismissal')
    async pendingQuestionKeyboardSelection() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const state = ref.instance.sessionState;
        state.setPendingQuestion({ questionId: 'keyboard-question', sessionId: state.sessionId, question: 'Pick one', options: ['alpha', 'beta', 'gamma'], severity: 'medium', createdAt: Date.now(), updatedAt: Date.now(), status: 'pending' });
        await state.handleFocusKey('down', navigationFor(state));
        expect(state.pendingQuestionSelectedIndex).toEqual(1);
        await state.handleFocusKey('1', navigationFor(state));
        expect(state.input).toEqual('alpha');
        await state.handleFocusKey('down', navigationFor(state));
        await state.handleFocusKey('return', navigationFor(state));
        expect(state.input).toEqual('beta');
        await state.focusLayers.handleEscape(navigationFor(state));
        expect(state.pendingQuestion).toEqual(null);
        expect(state.inputFocused).toEqual(true);
    }

    @Test('working detail includes the active plan step when no tool is running')
    async workingDetailIncludesActivePlanStep() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Design architecture', status: 'completed' },
            { id: 'p2', content: 'Implement API', status: 'in_progress' },
            { id: 'p3', content: 'Write tests', status: 'pending' }
        ] as any);
        await Promise.resolve();

        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        expect(workingPanel.instance.workingDetail).toContain('计划 2/3: Implement API');
    }

    @Test('working detail exposes background terminal controls')
    async workingDetailExposesBackgroundTerminalControls() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.setRunningTool('shell_exec');
        await Promise.resolve();

        const workingPanel = ref.hostView.query(AgentConsoleWorkingPanelComponent) as ComponentRef<AgentConsoleWorkingPanelComponent>;
        expect(workingPanel.instance.workingDetail).toContain('1 background terminal(s) running');
        expect(workingPanel.instance.workingDetail).toContain('/ps to view');
        expect(workingPanel.instance.workingDetail).toContain('/ps stop to close');
    }

    @Test('clearPlanTodos removes inline plan message from displayMessages')
    async clearPlanTodosRemovesInlineMessage() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: 'build feature X', createdAt: 1 } as any
        ]);
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Design architecture', status: 'in_progress' }
        ] as any);

        const displayBefore = ref.instance.sessionState.displayMessages;
        expect(displayBefore.some(m => m.id === '__plan_todo_inline__')).toBe(true);

        ref.instance.sessionState.clearPlanTodos();
        const displayAfter = ref.instance.sessionState.displayMessages;
        expect(displayAfter.some(m => m.id === '__plan_todo_inline__')).toBe(false);
        expect(displayAfter.length).toEqual(1);
    }

    @Test('completed inline plan includes a completion summary')
    async completedPlanIncludesSummary() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Design architecture', status: 'completed' },
            { id: 'p2', content: 'Implement API', status: 'completed' }
        ] as any);
        const content = ref.instance.sessionState.displayMessages.find(m => m.id === '__plan_todo_inline__')?.content;
        expect(content).toContain('# 待办');
        expect(content).toContain('[✓] Design architecture');
        expect(content).toContain('[✓] Implement API');
    }

    @Test('review diff appends an inline file change summary')
    async reviewDiffAppendsInlineFileChangeSummary() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.openReview({ id: 'task-1', title: 'Task one' }, {
            diff: 'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n+new line\n-old line'
        });
        const message = ref.instance.sessionState.displayMessages.find(item => item.id === '__file_change_inline__');
        expect(message?.content).toContain('files changed: 1');
        expect(message?.content).toContain('src/a.ts [update] (+1 -1)');
    }

    @Test('file change summary supports keyboard file selection and opens review')
    async fileChangeSummaryKeyboardNavigation() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.openReview({ id: 'task-2', title: 'Task two' }, {
            diff: [
                'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n+one',
                'diff --git a/src/b.ts b/src/b.ts\n--- a/src/b.ts\n+++ b/src/b.ts\n+two'
            ].join('\n')
        });
        ref.instance.sessionState.closeReview();
        ref.instance.sessionState.setSelectedMessageId('__file_change_inline__');
        navigationFor(ref.instance.sessionState).setFocused(true);

        expect(await ref.instance.sessionState.handleFocusKey('down', navigationFor(ref.instance.sessionState))).toEqual(true);
        expect(ref.instance.sessionState.selectedReviewFileSection?.path).toEqual('src/b.ts');
        expect(await ref.instance.sessionState.handleFocusKey('enter', navigationFor(ref.instance.sessionState))).toEqual(true);
        expect(ref.instance.sessionState.reviewOpen).toEqual(true);
    }

    @Test('inline plan reports goal criteria coverage')
    async inlinePlanReportsGoalCriteriaCoverage() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setGoalSummary({
            id: 'g1', title: 'Release', successCriteria: ['tests pass', 'build clean']
        });
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Make tests pass', status: 'completed' },
            { id: 'p2', content: 'Review docs', status: 'pending' }
        ] as any);
        const message = ref.instance.sessionState.displayMessages.find(item => item.id === '__plan_todo_inline__');
        expect(message?.content).toContain('goal: 1/2 criteria met');
    }

    @Test('timeline mode keeps a structural plan boundary without changing selection')
    async timelineModeKeepsPlanBoundary() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([{ id: 'a1', role: 'assistant', content: 'working', createdAt: 1 } as any]);
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Design', status: 'completed' },
            { id: 'p2', content: 'Implement', status: 'in_progress' }
        ] as any);
        ref.instance.sessionState.setTimelineMode(true);
        expect(ref.instance.sessionState.displayMessages.find(item => item.id === '__timeline_plan_boundary__')?.content)
            .toEqual('第 2/2 步 · Implement');
        expect(ref.instance.sessionState.selectedMessageId).toEqual('a1');
    }

    @Test('explicit dynamic timeline mode keeps a bounded scan window and summarizes hidden history')
    timelineModeBoundsHistory() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setConsoleOptions({ messagesVisibleItems: 3, messageLayout: 'viewport', timelineLabels: DEFAULT_TIMELINE_LABELS });
        ref.instance.sessionState.setMessages(Array.from({ length: 8 }, (_, index) => ({
            id: `event-${index + 1}`,
            role: 'assistant',
            content: `event ${index + 1}`,
            createdAt: index + 1,
            metadata: { uiKind: 'event', uiEventType: 'tool_completed', status: 'success' }
        })) as any);
        ref.instance.sessionState.setTimelineMode('steps');
        const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const visible = panel.instance.visibleMessages;
        expect(visible[0].id).toEqual('__timeline_session_header__');
        expect(visible[1].id).toEqual('__timeline_hidden_summary__');
        expect(visible[1].content).toContain('已隐藏 5 条早期事件');
        expect(visible[visible.length - 1].id).toEqual('__timeline_session_footer__');
        expect(visible.slice(2).map(item => item.id).filter(id => String(id).startsWith('event-')))
            .toEqual(['event-6', 'event-7', 'event-8']);
    }

    @Test('switching timeline view mode invalidates the rendered message cache')
    timelineViewModeInvalidatesMessageItemsCache() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setConsoleOptions({ messagesVisibleItems: 3, messageLayout: 'viewport', timelineLabels: DEFAULT_TIMELINE_LABELS });
        ref.instance.sessionState.setMessages(Array.from({ length: 8 }, (_, index) => ({
            id: `event-${index + 1}`,
            role: 'assistant',
            content: `event ${index + 1}`,
            createdAt: index + 1,
            metadata: { uiKind: 'event', uiEventType: 'tool_completed', status: 'success' }
        })) as any);
        const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        ref.instance.sessionState.setTimelineMode('steps');
        const stepsItems = panel.instance.messageItems;
        const stepsText = stepsItems.flatMap(item => item.lines.map(line => line.content)).join('\n');
        expect(stepsText).toContain('已隐藏 5 条早期事件');

        ref.instance.sessionState.setTimelineMode('compact');
        const compactItems = panel.instance.messageItems;
        const compactText = compactItems.flatMap(item => item.lines.map(line => line.content)).join('\n');
        // Both modes keep timelineMode=true; only timelineViewMode differs, so
        // the compact summary must not be served from the steps cache.
        expect(compactText).toContain('紧凑模式仅显示当前步骤与错误');
    }

    @Test('explicit stream layout remains unbounded')
    async largeStreamRendersWindowedSlice() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setTimelineMode('off');
        ref.instance.sessionState.setConsoleOptions({ messagesVisibleItems: 4, messageLayout: 'scrollback' });
        ref.instance.sessionState.setMessages(Array.from({ length: 120 }, (_, index) => ({
            id: `msg-${index + 1}`,
            role: index % 2 === 0 ? 'user' : 'assistant',
            content: `message ${index + 1} with a longer body line for collapse accounting`,
            createdAt: index + 1
        })) as any);
        await ref.render();
        await Promise.resolve();

        const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const visible = panel.instance.visibleMessages;
        expect(visible.length).toBeGreaterThanOrEqual(120);
        expect(visible.some(item => item.id === 'msg-1')).toBe(true);
        expect(visible.some(item => item.id === 'msg-120')).toBe(true);

        const rendered = panel.instance.renderedLines;
        expect(rendered.some(line => line.messageId === 'msg-1')).toBe(true);
        expect(rendered.some(line => line.messageId === 'msg-120')).toBe(true);
    }

    @Test('setMessages does not auto-select synthetic plan message')
    async setMessagesDoesNotSelectPlanMessage() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setPlanTodos([
            { id: 'p1', content: 'Design architecture', status: 'in_progress' }
        ] as any);
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: 'build feature X', createdAt: 1 } as any,
            { id: 'a1', role: 'assistant', content: 'Starting work', createdAt: 2 } as any
        ]);

        expect(ref.instance.sessionState.selectedMessageId).not.toEqual('__plan_todo_inline__');
        expect(ref.instance.sessionState.selectedMessageId).toEqual('a1');
    }

}

@Suite('Agent Console Surface Re-attach Regression')
export class AgentConsoleSurfaceReattachRegressionTest {

    @Test('each fresh surface first paint clears the viewport so re-attach cannot stack the brand box')
    async freshSurfaceFirstPaintClearsViewport() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);

            const firstWrites: string[] = [];
            surface = new TuiTerminalSurface({
                renderer,
                root: consoleRef.elementRef.nativeElement,
                width: 80,
                output: { write: value => firstWrites.push(value) }
            });
            await Promise.resolve();
            await Promise.resolve();

            const brandCount = (lines: string[]) => lines.filter(line => line.includes('T S D I')).length;
            expect(brandCount(surface.lastRenderedLines)).toBe(1);
            expect(firstWrites.join('').startsWith('\x1b[2J\x1b[H')).toBe(true);

            consoleRef.instance.sessionState.setMessages(Array.from({ length: 20 }, (_value, index) => ({
                id: `stream-${index}`,
                role: index % 2 === 0 ? 'user' : 'assistant',
                content: `streaming line ${index}`,
                createdAt: index + 1
            } as any)));
            await consoleRef.render();
            await Promise.resolve();
            // The welcome card is only for an empty transcript.
            expect(brandCount(surface.lastRenderedLines)).toBe(0);

            consoleRef.instance.sessionState.setMessages([]);
            await consoleRef.render();
            await Promise.resolve();
            expect(brandCount(surface.lastRenderedLines)).toBe(1);

            surface.destroy();
            surface = undefined;

            const reattachedWrites: string[] = [];
            surface = new TuiTerminalSurface({
                renderer,
                root: consoleRef.elementRef.nativeElement,
                width: 80,
                output: { write: value => reattachedWrites.push(value) }
            });
            await Promise.resolve();
            await Promise.resolve();

            expect(brandCount(surface.lastRenderedLines)).toBe(1);
            expect(reattachedWrites.join('').startsWith('\x1b[2J\x1b[H')).toBe(true);
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }
}
