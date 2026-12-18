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

@Suite('Agent Console Messages Renderer')
export class AgentConsoleMessagesRendererTest {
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

    @Test('renders message history before jobs panel in root output')
    async renderMessagesBeforeJobsPanel() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: 'keep chat above jobs', createdAt: 1 } as any
        ]);
        ref.instance.sessionState.setScheduledTasks([{
            id: 'job-1',
            sessionId: 'console',
            prompt: 'run nightly scoring',
            scheduleType: 'once',
            runAt: Date.now() + 1000,
            nextRunAt: Date.now() + 1000,
            runCount: 0,
            failureCount: 0
        } as any]);
        ref.instance.sessionState.setSelectedScheduledTaskId('job-1');
        ref.instance.sessionState.setJobsFocused(true);
        await settleDynamicMessages(ref);

        const renderer = this.ctx.get(ConsoleRenderer);
        const root = ref.hostView.rootNodes[0] as ConsoleElement;
        const lines = renderer.renderToLines(root);
        const messageIndex = lines.findIndex(line => line.includes('keep chat above jobs'));
        const jobsIndex = lines.findIndex(line => line.includes('jobs 1'));

        expect(messageIndex).toBeGreaterThanOrEqual(0);
        expect(jobsIndex).toBeGreaterThanOrEqual(0);
        expect(messageIndex).toBeLessThan(jobsIndex);
    }

    @Test('renders shared reply statuses in messages panel')
    async renderMessageStatuses() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([
            { id: 'user-duration', role: 'user', content: '今天天气怎么样', createdAt: 500 },
            {
                id: 'a1',
                role: 'assistant',
                content: 'streaming response',
                createdAt: 1,
                metadata: { streaming: true }
            } as any,
            {
                id: 'e1',
                role: 'assistant',
                content: 'Error: broken',
                createdAt: 2,
                metadata: { error: true }
            } as any
        ]);
        await settleDynamicMessages(ref);

        const renderer = this.ctx.get(ConsoleRenderer);
        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const messageLines = renderer.renderToLines(messagesPanel.hostView.rootNodes[0]);

        expect(messageLines.some(line => line.includes('•') && line.includes('streaming response'))).toBe(true);
        expect(messageLines.some(line => line.includes('Error ·') && line.includes('Error: broken'))).toBe(true);
    }

    @Test('renders elapsed time at the end of tool rows and a worked/done footer on final replies')
    async rendersElapsedTimeAtRowEnd() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([
            {
                id: 'tool-duration', role: 'assistant',
                content: 'agent.tool.weather completed · Chengdu, Sichuan, CN 24.6°C Mainly clear',
                createdAt: 1_000,
                metadata: {
                    uiKind: 'event', uiEventType: 'tool_completed', status: 'success', elapsedMs: 6_400
                }
            },
            {
                id: 'answer-duration', role: 'assistant', content: '你现在所在位置约为四川成都。',
                createdAt: 2_000, metadata: { elapsedMs: 2_500 }
            }
        ] as any);
        await settleDynamicMessages(ref);

        const renderer = this.ctx.get(ConsoleRenderer);
        const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const lines = renderer.renderToLines(panel.hostView.rootNodes[0]);
        const toolLine = lines.find(line => line.includes('agent.tool.weather completed')) || '';
        const answerLine = lines.find(line => line.includes('你现在所在位置约为四川成都。')) || '';
        const workedLine = lines.find(line => line.includes('Worked for')) || '';

        expect(toolLine.trimEnd().endsWith('Mainly clear (6.4s)')).toBe(true);
        expect(answerLine).toContain('你现在所在位置约为四川成都。');
        expect(answerLine.trimEnd().endsWith('(2.5s)')).toBe(false);
        expect(workedLine).toContain('Worked for');
        expect(toolLine.includes('(6.4s)agent.tool.weather')).toBe(false);

    }

    @Test('turn completion invalidates the cached running-state final message')
    async turnCompletionRefreshesWorkedFooter() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.setMessages([
            { id: 'u-worked', role: 'user', content: 'do the work', createdAt: 1_000 },
            { id: 'a-worked', role: 'assistant', content: 'done', createdAt: 5_000, metadata: { finishReason: 'stop' } }
        ] as any);
        const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const runningItems = panel.instance.messageItems;
        expect(runningItems.flatMap(item => item.lines.map(line => line.meta || '')).join('\n')).toContain('Worked for');

        ref.instance.sessionState.setStatus('idle');
        const idleItems = panel.instance.messageItems;
        // streaming is part of the item context: completion must re-render the
        // cached final item instead of reusing the running-state projection.
        expect(idleItems).not.toBe(runningItems);
        expect(idleItems.flatMap(item => item.lines.map(line => line.meta || '')).join('\n')).toContain('Worked for');
    }

    @Test('failed tool event keeps one separator and a space before content')
    async failedToolEventSpacing() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: 'search the docs', createdAt: 1_000 },
            {
                id: 'failed-tool', role: 'assistant', content: 'agent.tool.web_search failed',
                createdAt: 1_100,
                metadata: { uiKind: 'event', uiEventType: 'tool_failed', status: 'error', durationMs: 24_000 }
            }
        ] as any);
        await settleDynamicMessages(ref);

        const renderer = this.ctx.get(ConsoleRenderer);
        const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const lines = renderer.renderToLines(panel.hostView.rootNodes[0]);
        const toolLine = lines.find(line => line.includes('agent.tool.web_search failed')) || '';

        expect(toolLine.includes('·  ·')).toBe(false);
        expect(toolLine).toMatch(/agent\.tool\.web_search failed · (?:retry|Retry|重试)/);
        expect(toolLine).not.toMatch(/(?:retry|Retry|重试)agent/);
        expect(toolLine.trimEnd()).toMatch(/· (?:retry|Retry|重试) \(24s\)$/);
    }

    @Test('mounts semantic route components and only folds Thought in stream layout')
    async mountsSemanticRouteComponents() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setConsoleOptions({ messageLayout: 'scrollback', activityVerbosity: 'high' });
        const content = Array.from({ length: 12 }, (_, index) => `semantic line ${index + 1}`).join('\n');
        ref.instance.sessionState.setMessages([
            { id: 'thought', role: 'assistant', content, metadata: { uiEventType: 'reasoning' } },
            { id: 'tool', role: 'assistant', content, metadata: { uiKind: 'event', uiEventType: 'tool_completed' } },
            { id: 'command', role: 'assistant', content, metadata: { uiKind: 'command-execution' } },
            { id: 'plan', role: 'assistant', content, metadata: { uiKind: 'plan-todo', planItems: [] } },
            { id: 'files', role: 'assistant', content, metadata: { uiKind: 'file-change' } },
            { id: 'question', role: 'assistant', content, metadata: { uiKind: 'question' } },
            { id: 'approval', role: 'assistant', content, metadata: { uiKind: 'approval' } },
            { id: 'error', role: 'assistant', content, metadata: { error: true } }
        ] as any);
        await settleDynamicMessages(ref);

        const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const selectors = ['thought', 'tool', 'command', 'plan', 'files', 'question', 'approval', 'error']
            .map(kind => `.message-template-${kind}`);
        selectors.forEach(selector => expect(panel.hostView.queryAll(selector).length).toEqual(1));

        const renderer = this.ctx.get(ConsoleRenderer);
        const lines = renderer.renderToLines(panel.hostView.rootNodes[0]);
        expect(lines.some(line => line.includes('more lines'))).toBe(false);
        expect(lines.some(line => line.includes('Click to expand'))).toBe(false);
        ['$ ', 'Files · ', 'Question · ', 'Approval · ', 'Error · ']
            .forEach(label => expect(lines.some(line => line.includes(label))).toBe(true));
        // Tool rows carry their own verb/object; the family label was dropped so
        // the row no longer reads `✓ Tool · Read file completed · …`.
        expect(lines.some(line => line.includes('Tool · '))).toBe(false);
    }

    @Test('keeps system messages expanded by default')
    async keepsSystemMessagesExpandedByDefault() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([{
            id: 'a1',
            role: 'system',
            content: Array.from({ length: 12 }, (_, index) => `line ${index + 1}`).join('\n'),
            createdAt: 1
        } as any]);
        await settleDynamicMessages(ref);

        const renderer = this.ctx.get(ConsoleRenderer);
        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const messageLines = renderer.renderToLines(messagesPanel.hostView.rootNodes[0]);

        expect(messageLines.some(line => line.includes('line 1'))).toBe(true);
        expect(messageLines.some(line => line.includes('line 12'))).toBe(true);
        expect(messageLines.some(line => line.includes('more lines'))).toBe(false);
    }

    @Test('auxiliary render budget does not fold default message types')
    async auxiliaryRenderBudgetDoesNotFoldDefaultMessageTypes() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setConsoleOptions({ auxiliaryPreviewLines: 2 });
        ref.instance.sessionState.setMessages([{
            id: 'a1',
            role: 'system',
            content: Array.from({ length: 12 }, (_, index) => `line ${index + 1}`).join('\n'),
            createdAt: 1
        } as any]);
        await settleDynamicMessages(ref);

        const renderer = this.ctx.get(ConsoleRenderer);
        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const messageLines = renderer.renderToLines(messagesPanel.hostView.rootNodes[0]);

        expect(messageLines.some(line => line.includes('line 1'))).toBe(true);
        expect(messageLines.some(line => line.includes('line 12'))).toBe(true);
        expect(messageLines.some(line => line.includes('more lines'))).toBe(false);
    }

    @Test('shows assistant replies in full in default unfocused mode (opencode-style)')
    async showsAssistantRepliesInFullWhenUnfocused() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([{
            id: 'a1',
            role: 'assistant',
            content: Array.from({ length: 42 }, (_, index) => `line ${index + 1}`).join('\n'),
            createdAt: 1
        } as any]);
        await settleDynamicMessages(ref);

        const renderer = this.ctx.get(ConsoleRenderer);
        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const messageLines = renderer.renderToLines(messagesPanel.hostView.rootNodes[0]);

        expect(messageLines.some(line => line.includes('line 1'))).toBe(true);
        expect(messageLines.some(line => line.includes('line 42'))).toBe(true);
        expect(messageLines.some(line => line.includes('line 20'))).toBe(true);
        expect(messageLines.some(line => line.includes('… more lines'))).toBe(false);
        expect(messageLines.some(line => line.includes('Click to expand'))).toBe(false);
    }

    @Test('stream layout keeps focused assistant replies fully visible')
    async streamLayoutKeepsFocusedAssistantRepliesFull() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setConsoleOptions({ messageLayout: 'scrollback' });
        ref.instance.sessionState.setMessages([{
            id: 'a-stream',
            role: 'assistant',
            content: Array.from({ length: 42 }, (_, index) => `focused line ${index + 1}`).join('\n'),
            createdAt: 1
        } as any]);
        navigationFor(ref.instance.sessionState).setFocused(true);
        ref.instance.sessionState.setSelectedMessageId('a-stream');
        await settleDynamicMessages(ref);

        const renderer = this.ctx.get(ConsoleRenderer);
        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const messageLines = renderer.renderToLines(messagesPanel.hostView.rootNodes[0]);

        expect(messageLines.some(line => line.includes('focused line 1'))).toBe(true);
        expect(messageLines.some(line => line.includes('focused line 42'))).toBe(true);
        expect(messageLines.some(line => line.includes('more lines'))).toBe(false);
        expect(messageLines.some(line => line.includes('Click to expand'))).toBe(false);
    }

    @Test('stream layout shows very long assistant replies in full (opencode-style)')
    async showsVeryLongAssistantRepliesInFullWhenUnfocused() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setConsoleOptions({ messageLayout: 'scrollback' });
        ref.instance.sessionState.setMessages([{
            id: 'a1',
            role: 'assistant',
            content: Array.from({ length: 90 }, (_, index) => `line ${index + 1}`).join('\n'),
            createdAt: 1
        } as any]);
        await settleDynamicMessages(ref);

        const renderer = this.ctx.get(ConsoleRenderer);
        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const messageLines = renderer.renderToLines(messagesPanel.hostView.rootNodes[0]);

        expect(messageLines.some(line => line.includes('line 1'))).toBe(true);
        expect(messageLines.some(line => line.includes('line 90'))).toBe(true);
        expect(messageLines.some(line => line.includes('line 42'))).toBe(true);
        expect(messageLines.some(line => line.includes('… more lines'))).toBe(false);
        expect(messageLines.some(line => line.includes('Click to expand'))).toBe(false);
    }

    @Test('keeps long system questions fully expanded')
    async keepsLongSystemQuestionsFullyExpanded() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([{
            id: 'a2',
            role: 'system',
            content: [
                ...Array.from({ length: 40 }, (_, index) => `detail ${index + 1}`),
                '需要我继续完成这些收尾吗？'
            ].join('\n'),
            createdAt: 2
        } as any]);
        await settleDynamicMessages(ref);

        const renderer = this.ctx.get(ConsoleRenderer);
        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const messageLines = renderer.renderToLines(messagesPanel.hostView.rootNodes[0]);

        expect(messageLines.some(line => line.includes('detail 1'))).toBe(true);
        expect(messageLines.some(line => line.includes('detail 40'))).toBe(true);
        expect(messageLines.some(line => line.includes('more lines'))).toBe(false);
        expect(messageLines.some(line => line.includes('需要我继续完成这些收尾吗？'))).toBe(true);
    }

    @Test('defaults to viewport layout and switches back to native scrollback on demand')
    async opensTruncatedMessageDetailFromTerminalMouseClick() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            expect(consoleRef.instance.resolveTerminalCursorStyle()).toEqual('bar');
            expect(consoleRef.instance.shouldUseNativeScrollback()).toBe(false);
            expect(consoleRef.instance.shouldUseAlternateScreen()).toBe(true);
            expect(consoleRef.instance.shouldScrollViewport()).toBe(true);
            expect(consoleRef.instance.shouldEnableTerminalMouseTracking()).toBe(true);
            consoleRef.instance.sessionState.setStatus('running');
            expect(consoleRef.instance.shouldUseNativeScrollback()).toBe(false);
            consoleRef.instance.sessionState.setConsoleOptions({ messageLayout: 'scrollback' });
            expect(consoleRef.instance.shouldUseNativeScrollback()).toBe(true);
            expect(consoleRef.instance.shouldUseAlternateScreen()).toBe(false);
            expect(consoleRef.instance.shouldScrollViewport()).toBe(true);
            expect(consoleRef.instance.shouldEnableTerminalMouseTracking()).toBe(false);
            consoleRef.instance.sessionState.setConsoleOptions({ messageLayout: 'viewport' });
            expect(consoleRef.instance.shouldUseNativeScrollback()).toBe(false);
            expect(consoleRef.instance.shouldScrollViewport()).toBe(true);
            consoleRef.instance.sessionState.setConsoleOptions({ messageLayout: 'scrollback' });
            const renderer = tuiCtx.get(TuiRenderer);

            consoleRef.instance.sessionState.setMessages([{
                id: 'a1',
                role: 'assistant',
                content: Array.from({ length: 12 }, (_value, index) => `line ${index + 1}`).join('\n'),
                createdAt: 1,
                metadata: { uiEventType: 'reasoning' }
            } as any]);
            await settleDynamicMessages(consoleRef);

            surface = new TuiTerminalSurface({
                renderer,
                root: consoleRef.elementRef.nativeElement,
                width: 80,
                output: { write() {} }
            });
            await Promise.resolve();
            await Promise.resolve();

            expect(surface.lastRenderedLines.some(line => line.includes('line 12'))).toBe(false);
            const expandTarget = surface.clickTargets.find(target =>
                (target.node as any)?.getAttribute?.('class')?.includes('message-line'));
            expect(expandTarget).toBeDefined();
            expect(surface.dispatchClickAt(expandTarget?.node)).toBe(true);
            await settleDynamicMessages();

            expect(consoleRef.instance.sessionState.selectedMessageId).toEqual('a1');
            expect(consoleRef.instance.sessionState.isMessageExpanded('a1')).toEqual(true);
            expect(surface.lastRenderedLines.some(line => line.includes('line 12'))).toBe(true);

            const collapseTarget = surface.clickTargets.find(target =>
                (target.node as any)?.getAttribute?.('class')?.includes('message-line'));
            expect(surface.dispatchClickAt(collapseTarget?.node)).toBe(true);
            await settleDynamicMessages();

            expect(consoleRef.instance.sessionState.isMessageExpanded('a1')).toEqual(false);
            expect(surface.lastRenderedLines.some(line => line.includes('line 12'))).toBe(false);
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('slash command suggestions render in a floating overlay above the composer')
    async slashSuggestionsRenderInline() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const state = consoleRef.instance.sessionState;
            state.setCommandHints(['/help', '/model', '/status']);
            state.setInput('/', 1);
            await settleDynamicMessages(consoleRef);
            const renderer = tuiCtx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: consoleRef.elementRef.nativeElement,
                width: 120,
                height: 30,
                output: { write() { /* noop */ } }
            });
            await Promise.resolve();
            await Promise.resolve();
            const rawHelp = surface.lastRenderedLines.find(line => line.includes('/help')) || '';
            const rawStatus = surface.lastRenderedLines.find(line => line.includes('/status')) || '';
            // The active command row is bold on the selected rail; the other
            // rows must not inherit that background.
            expect(rawHelp).toContain('\x1b[1m');
            expect(rawHelp).toContain('\x1b[38;2;212;212;212m');
            expect(rawHelp).toContain('\x1b[48;2;42;42;42m');
            expect(rawStatus).not.toContain('\x1b[48;2;42;42;42m');
            const lines = surface.lastRenderedLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            const helpRow = lines.findIndex(line => line.includes('/help'));
            const inputRow = lines.findIndex(line => line.includes('> /'));
            expect(helpRow).toBeGreaterThan(0);
            expect(inputRow).toBeGreaterThan(helpRow);
            // The suggestion overlay is a composer-attached list with a
            // clickable close glyph and no modal title/hint.
            expect(lines.some(line => line.includes('✕'))).toEqual(true);
            expect(lines.some(line => line.includes('Suggestions'))).toEqual(false);
            expect(lines[inputRow]).toContain('> /');
            expect(lines[inputRow]).not.toContain('/help');
            // The composer and the menu are filled blocks: no simulated frame
            // glyphs; the menu ends on the blank composer padding row.
            expect(lines[inputRow - 1].trim()).toEqual('');
            expect(lines.every(line => !/[╭╮╰╯│]/.test(line))).toEqual(true);
            expect(lines.findIndex(line => line.includes('/new'))).toBeLessThan(inputRow - 1);
            // The open menu must not push the input caret below the prompt row.
            expect((surface as any).selectionFrame?.cursorTarget?.row).toEqual(inputRow);
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('the viewport jump-to-bottom affordance shows new rows and resumes following')
    async viewportJumpAffordanceResumesFollowing() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const instance: any = consoleRef.instance;
            const state = instance.sessionState;
            state.setMessages(Array.from({ length: 60 }, (_value, index) => ({
                id: `m${index}`,
                role: index % 2 ? 'assistant' : 'user',
                content: `message ${index} ${'x'.repeat(40)}`,
                createdAt: index
            })) as any);
            await settleDynamicMessages(consoleRef);
            surface = new TuiTerminalSurface({
                renderer: tuiCtx.get(TuiRenderer),
                root: consoleRef.elementRef.nativeElement,
                width: 90,
                height: 24,
                nativeScrollback: false,
                scrollViewport: true,
                scrollRegionId: 'transcript',
                footerRegionId: 'footer',
                output: { write() { /* noop */ } },
                viewportNotice: () => instance.resolveViewportNotice(),
                onViewportResume: () => instance.onTerminalViewportResume()
            });
            surface.render();
            const plain = (line: string): string => line.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
            expect(surface.lastRenderedLines.some(line => plain(line).includes('Jump to bottom') || plain(line).includes('跳转底部'))).toEqual(false);

            expect(surface.scrollViewport(6)).toEqual(true);
            state.messagesNewCount = 3;
            surface.render();
            const noticeLine = surface.lastRenderedLines.map(plain).find(line => line.includes('Jump to bottom') || line.includes('跳转底部'));
            expect(noticeLine).toBeTruthy();
            expect(noticeLine).toContain('3');

            const bounds = (surface as any).viewportNoticeBounds as { row: number; start: number; end: number };
            expect(bounds).toBeTruthy();
            surface.dispatchMouse({ button: 0, x: bounds.start + 2, y: bounds.row + 1, release: false } as any);
            surface.dispatchMouse({ button: 0, x: bounds.start + 2, y: bounds.row + 1, release: true } as any);
            await settleDynamicMessages(consoleRef);
            expect(surface.viewportFollowing).toEqual(true);
            expect(surface.viewportScrollOffset).toEqual(0);
            expect(state.messagesNewCount).toEqual(0);
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('closing a select menu repaints it away immediately')
    async selectMenuCloseRepaints() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const state = consoleRef.instance.sessionState;
            state.openSelectMenu('Security level', [
                { label: 'Ask for approval', value: 'ask' },
                { label: 'Full Access', value: 'full' }
            ], 0, 'up/down move   enter confirm   esc close');
            await settleDynamicMessages(consoleRef);
            surface = new TuiTerminalSurface({
                renderer: tuiCtx.get(TuiRenderer),
                root: consoleRef.elementRef.nativeElement,
                width: 100,
                height: 30,
                output: { write() { /* noop */ } }
            });
            surface.render();
            const close = surface.clickTargets.find(target =>
                /(?:^|\s)dialog-close(?:\s|$)/.test(String((target.node as any)?.getAttribute?.('class') || '')));
            expect(close).toBeTruthy();
            // Click through the real pointer path (1-based terminal cells).
            surface.dispatchMouse({ button: 0, x: close!.x + 1, y: close!.y + 1, release: false });
            surface.dispatchMouse({ button: 0, x: close!.x + 1, y: close!.y + 1, release: true });
            await settleDynamicMessages(consoleRef);
            expect(state.selectMenu).toBeUndefined();
            // State alone is not enough: the old arrow callbacks wrote the raw
            // state, so the panel stayed on screen until an unrelated repaint.
            const visible = surface.lastRenderedLines.some(line => line.includes('Security level'));
            expect(visible).toEqual(false);
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('command dialogs dock above the composer as a full-width box')
    async commandDialogFloatsAboveComposer() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const state = consoleRef.instance.sessionState;
            state.setMessages(Array.from({ length: 40 }, (_value, index) => ({
                id: `u${index + 1}`,
                role: index % 2 === 0 ? 'user' : 'assistant',
                content: `message ${index + 1}`,
                createdAt: index + 1
            })) as any);
            state.openSelectMenu('Security level', [
                { label: 'Ask for approval', value: 'ask' },
                { label: 'Full Access', value: 'full' }
            ], 0, 'up/down move   enter confirm   esc close');
            await settleDynamicMessages(consoleRef);
            const renderer = tuiCtx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: consoleRef.elementRef.nativeElement,
                width: 120,
                height: 30,
                output: { write() { /* noop */ } }
            });
            await Promise.resolve();
            await Promise.resolve();
            const lines = surface.lastRenderedLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            const titleRow = lines.findIndex(line => line.includes('Security level'));
            const inputRow = lines.findIndex(line => line.includes('Ask code or files'));
            expect(titleRow).toBeGreaterThan(0);
            expect(inputRow).toBeGreaterThan(titleRow);
            // The menu is a filled block docked above the composer: no
            // simulated frame, and its hint is the last content row.
            expect(lines.every(line => !/[╭╮╰╯│]/.test(line))).toEqual(true);
            expect(lines[titleRow].indexOf('Security level')).toBeGreaterThan(0);
            const hintRow = lines.findIndex(line => line.includes('up/down move'));
            expect(lines[inputRow - 1].trim()).toEqual('');
            expect(lines[inputRow - 2]).toContain('up/down move');
            expect(hintRow).toBeGreaterThan(titleRow);
            expect(hintRow).toBeLessThan(inputRow);
            expect(inputRow).not.toContain('Security level');
            expect(inputRow).not.toContain('up/down move');
            expect(lines[hintRow].trimEnd().length).toBeLessThanOrEqual(120);
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('an empty session docks the menu above the composer')
    async emptySessionMenuDocksAboveComposer() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const state = consoleRef.instance.sessionState;
            state.openSelectMenu('Security level', [
                { label: 'Ask for approval', value: 'ask' },
                { label: 'Full Access', value: 'full' }
            ], 0, 'up/down move   enter confirm   esc close');
            await settleDynamicMessages(consoleRef);
            surface = new TuiTerminalSurface({
                renderer: tuiCtx.get(TuiRenderer),
                root: consoleRef.elementRef.nativeElement,
                width: 100,
                height: 30,
                output: { write() { /* noop */ } }
            });
            surface.render();
            const lines = surface.lastRenderedLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            const titleRow = lines.findIndex(line => line.includes('Security level'));
            const inputRow = lines.findIndex(line => line.includes('Ask code or files'));
            expect(titleRow).toBeGreaterThan(0);
            expect(inputRow).toBeGreaterThan(titleRow);
            // The close shares the menu header row at the right edge of the
            // filled block; no simulated frame is drawn anywhere.
            expect(lines[titleRow]).toContain('✕');
            expect(lines[titleRow].trimEnd().endsWith('✕')).toEqual(true);
            expect(lines.every(line => !/[╭╮╰╯│]/.test(line))).toEqual(true);
            expect(lines[inputRow - 1].trim()).toEqual('');
            expect(lines[inputRow - 2]).toContain('up/down move');
            expect(surface.clickTargets.some(target =>
                /(?:^|\s)dialog-close(?:\s|$)/.test(String((target.node as any)?.getAttribute?.('class') || '')))).toEqual(true);
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('clicking outside the menu dismisses it')
    async clickOutsideMenuDismisses() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const state = consoleRef.instance.sessionState;
            state.openSelectMenu('Security level', [
                { label: 'Ask for approval', value: 'ask' },
                { label: 'Full Access', value: 'full' }
            ], 0, 'up/down move   enter confirm   esc close');
            await settleDynamicMessages(consoleRef);
            surface = new TuiTerminalSurface({
                renderer: tuiCtx.get(TuiRenderer),
                root: consoleRef.elementRef.nativeElement,
                width: 100,
                height: 30,
                output: { write() { /* noop */ } },
                onBackgroundClick: () => (consoleRef.instance as any).onTerminalBackgroundClick()
            });
            surface.render();
            const lines = surface.lastRenderedLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            const titleRow = lines.findIndex(line => line.includes('Security level'));
            expect(titleRow).toBeGreaterThan(0);
            // The dialog spans the composer width, so "outside" means a row
            // outside its band: click the top transcript row.
            surface.dispatchMouse({ button: 0, x: 1, y: 1, release: false });
            surface.dispatchMouse({ button: 0, x: 1, y: 1, release: true });
            await settleDynamicMessages(consoleRef);
            expect(state.selectMenu).toBeUndefined();
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('composer meta sits under the input shell with one blank row below')
    async composerMetaSpacing() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const state = consoleRef.instance.sessionState;
            state.setMessages(Array.from({ length: 20 }, (_value, index) => ({
                id: `m${index}`,
                role: index % 2 ? 'assistant' : 'user',
                content: `message ${index}`,
                createdAt: index
            })) as any);
            state.setPlanMode(true);
            state.setVimMode(true);
            state.setInputMode('normal');
            // The rail hides `0 tok` by design; seed real usage so this layout
            // test can still locate the status row below the composer meta.
            state.setTokenUsage({ promptTokens: 12, completionTokens: 34, totalTokens: 46 });
            await settleDynamicMessages(consoleRef);
            surface = new TuiTerminalSurface({
                renderer: tuiCtx.get(TuiRenderer),
                root: consoleRef.elementRef.nativeElement,
                width: 100,
                height: 30,
                output: { write() { /* noop */ } },
                footerBottomMargin: () => consoleRef.instance.resolveTerminalFooterBottomMargin()
            });
            surface.render();
            const lines = surface.lastRenderedLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            const promptRow = lines.findIndex(line => line.includes('Ask code or files'));
            const metaRow = lines.findIndex(line => line.includes('plan') && line.includes('vim normal'));
            expect(promptRow).toBeGreaterThan(0);
            // The composer shell is background-only: its padded prompt row is
            // followed by blank padding rows, with no frame glyph.
            expect(metaRow).toEqual(promptRow + 3);
            expect(lines[promptRow - 1].trim()).toEqual('');
            expect(lines[metaRow - 1].trim()).toEqual('');
            expect(lines.some(line => line.includes('╭') || line.includes('╰'))).toEqual(false);
            expect(lines[promptRow]).not.toContain('plan');
            // Model/tokens/workspace sit below the composer shell now.
            const statusRow = lines.findIndex(line => /\btok\b/.test(line));
            expect(statusRow).toBeGreaterThan(metaRow);
            expect(lines[metaRow]).not.toContain('tokens');
            // Browser-only toolbar controls never render in the terminal.
            expect(lines.some(line => line.includes('Build') && line.includes('DeepSeek'))).toEqual(false);
            // One blank row under the meta line keeps it off the terminal edge.
            expect(lines).toHaveLength(30);
            expect(lines[29]).toEqual('');
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('wraps long prose under its body column for user prompts and final answers')
    async wrapsProseUnderBodyColumns() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const state = consoleRef.instance.sessionState;
            state.setConsoleOptions({ showMessageTimestamps: false });
            state.setMessages([
                {
                    id: 'u1', role: 'user',
                    content: 'alpha beta gamma delta epsilon zeta eta theta iota kappa\nsecond line starts here',
                    createdAt: 1
                },
                {
                    id: 'a1', role: 'assistant',
                    content: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen',
                    createdAt: 2
                }
            ] as any);
            await settleDynamicMessages(consoleRef);
            surface = new TuiTerminalSurface({
                renderer: tuiCtx.get(TuiRenderer),
                root: consoleRef.elementRef.nativeElement,
                width: 40,
                height: 30,
                output: { write() { /* noop */ } }
            });
            surface.render();
            const lines = surface.lastRenderedLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            const userRow = lines.findIndex(line => line.includes('› alpha'));
            expect(userRow).toBeGreaterThan(0);
            // Wrapped and authored follow-up rows align under the user text,
            // not at the marker or the terminal edge.
            expect(lines[userRow + 1].startsWith('  ')).toEqual(true);
            const secondLineRow = lines.findIndex(line => line.includes('second line'));
            expect(secondLineRow).toBeGreaterThan(-1);
            expect(lines[secondLineRow].startsWith('  second')).toEqual(true);
            const answerRow = lines.findIndex(line => line.includes('one two'));
            expect(answerRow).toBeGreaterThan(userRow);
            // Final answers keep the four-column body inset on every row.
            expect(lines[answerRow].startsWith('    one')).toEqual(true);
            expect(lines[answerRow + 1].startsWith('    ')).toEqual(true);
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('keeps the draft caret on the prompt row while a blocking menu is open')
    async blockingMenuKeepsCaretOnPromptRow() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const state = consoleRef.instance.sessionState;
            expect(consoleRef.instance.resolveTerminalCursorMode()).toEqual('prompt');
            state.openSelectMenu('Theme', [
                { label: 'dark', value: 'dark' },
                { label: 'light', value: 'light' }
            ], 0, 'enter apply');
            await settleDynamicMessages(consoleRef);
            // A blocking menu must not drop the caret into the popup; the draft
            // prompt row stays the cursor home.
            expect(consoleRef.instance.resolveTerminalCursorMode()).toEqual('prompt');
            state.setApprovalsFocused(true);
            expect(consoleRef.instance.resolveTerminalCursorMode()).toEqual('prompt');
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('menu navigation re-renders only the menu panel')
    async menuNavigationReusesTranscript() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const state = consoleRef.instance.sessionState;
            state.setMessages([
                { id: 'u1', role: 'user', content: 'hello', createdAt: 1 } as any,
                { id: 'a1', role: 'assistant', content: 'hi there', createdAt: 2 } as any
            ]);
            state.openSelectMenu('Theme', [
                { label: 'dark', value: 'dark' },
                { label: 'light', value: 'light' }
            ], 0, 'enter apply');
            await settleDynamicMessages(consoleRef);
            const renderer = tuiCtx.get(TuiRenderer) as any;
            const root: any = consoleRef.elementRef.nativeElement;
            renderer.renderToTuiLayout(root, { width: 100 });
            const menuCore = root.querySelector('.select-core');
            expect(menuCore).toBeTruthy();
            const rendered: string[] = [];
            const original = renderer.renderSubtreeLayout.bind(renderer);
            renderer.renderSubtreeLayout = (node: any, width?: number, inherited?: Record<string, string>) => {
                rendered.push(String(node.getAttribute?.('renderRegion') || node.tagName || ''));
                return original(node, width, inherited);
            };
            try {
                // Menu navigation is the scenario under test: move the
                // selection so the frame cache invalidates and the dirty menu
                // panel has to render.
                state.moveSelectMenu(1);
                renderer.renderToTuiLayout(root, { width: 100, dirty: menuCore });
                renderer.renderToTuiLayout(root, { width: 100, dirty: menuCore });
            } finally {
                renderer.renderSubtreeLayout = original;
            }
            expect(rendered).toContain('menu');
            expect(rendered).not.toContain('transcript');
        } finally {
            await tuiCtx.close();
        }
    }

    @Test('a native-scrollback dialog floats above the composer without consuming transcript rows')
    async scrollbackDialogFloatsAboveComposer() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = tuiCtx.get(ComponentFactory).create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const state = consoleRef.instance.sessionState;
            state.setMessages(Array.from({ length: 40 }, (_value, index) => ({
                id: `u${index + 1}`,
                role: index % 2 === 0 ? 'user' : 'assistant',
                content: `message ${index + 1}`,
                createdAt: index + 1
            })) as any);
            state.openSelectMenu('Security level', [
                { label: 'Ask for approval', value: 'ask' },
                { label: 'Full Access', value: 'full' }
            ], 0, 'up/down move   enter confirm   esc close');
            await settleDynamicMessages(consoleRef);
            const renderer = tuiCtx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: consoleRef.elementRef.nativeElement,
                width: 120,
                height: 30,
                nativeScrollback: true,
                output: { write() { /* noop */ } }
            });
            await Promise.resolve();
            await Promise.resolve();
            const lines = surface.lastRenderedLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            const boxRow = lines.findIndex(line => line.includes('Security level'));
            const inputRow = lines.findIndex(line => line.includes('Ask code or files'));
            // Both layouts composite dialogs as overlays: the popup sits above
            // the composer and never inserts extra rows into the stream.
            expect(boxRow).toBeGreaterThanOrEqual(0);
            expect(inputRow).toBeGreaterThan(boxRow);
            // The transcript is longer than the screen, so the overlay must be
            // painted inside the visible window rather than at the stream top.
            expect(boxRow).toBeGreaterThanOrEqual(lines.length - 30);
            // The full-width overlay may cover the newest rows while open; the
            // stream itself keeps them (asserted after closing below).

            // Closing repaints the rows the popup covered without changing the
            // stream length (no transient transcript rows were added/removed).
            state.closeSelectMenu();
            await settleDynamicMessages(consoleRef);
            surface.render();
            const closed = surface.lastRenderedLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            expect(closed.length).toEqual(lines.length);
            expect(closed.some(line => line.includes('Security level'))).toEqual(false);
            expect(closed.some(line => line.includes('message 40'))).toEqual(true);
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('a collapsed long tool row keeps its summary next to the expand toggle')
    async collapsedLongToolRowKeepsSummary() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);
            const stdout = Array.from({ length: 60 }, (_value, index) => String(index + 1)).join('\n');
            consoleRef.instance.sessionState.setMessages([{
                id: 'tool-1',
                role: 'assistant',
                content: `terminal · stdout=${stdout} · exitCode=0`,
                createdAt: 1,
                metadata: { uiKind: 'event', uiEventType: 'tool_completed', uiEventLabel: 'tool', status: 'success' }
            } as any]);
            await settleDynamicMessages(consoleRef);

            surface = new TuiTerminalSurface({
                renderer,
                root: consoleRef.elementRef.nativeElement,
                width: 120,
                output: { write() {} }
            });
            await Promise.resolve();
            await Promise.resolve();

            const lines = surface.lastRenderedLines;
            // Regression: the collapsed row used to render ONLY the toggle, dropping
            // the tool summary. Both the summary and the toggle must be present.
            expect(lines.some(line => line.includes('stdout=1'))).toBe(true);
            expect(lines.some(line => line.includes('stdout=60'))).toBe(false);
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('copies truncated message detail text from terminal copy action')
    async copiesTruncatedMessageDetailTextFromTerminalCopyAction() {
        const tuiCtx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const componentFactory = tuiCtx.get(ComponentFactory);
            const consoleRef = componentFactory.create(AgentConsoleComponent, { injector: tuiCtx });
            await consoleRef.render();
            const renderer = tuiCtx.get(TuiRenderer);
            const copied: Array<{ text: string; label: string }> = [];
            consoleRef.instance.sessionState.copyFocusedTextAction = async (text, label) => {
                copied.push({ text, label });
            };

            consoleRef.instance.sessionState.setMessages([{
                id: 'a1',
                role: 'assistant',
                content: Array.from({ length: 12 }, (_value, index) => `line ${index + 1}`).join('\n'),
                createdAt: 1,
                metadata: { uiEventType: 'reasoning' }
            } as any]);
            await settleDynamicMessages(consoleRef);

            surface = new TuiTerminalSurface({
                renderer,
                root: consoleRef.elementRef.nativeElement,
                width: 80,
                output: { write() {} }
            });
            await Promise.resolve();
            await Promise.resolve();

            expect(surface.lastRenderedLines.some(line => line.includes('line 12'))).toBe(false);
            const expandTarget = surface.clickTargets.find(target =>
                (target.node as any)?.getAttribute?.('class')?.includes('message-line'));
            expect(expandTarget).toBeDefined();
            expect(surface.dispatchClickAt(expandTarget?.node)).toBe(true);
            await Promise.resolve();
            await Promise.resolve();

            consoleRef.instance.sessionState.setMessagesFocused(true);
            expect(await consoleRef.instance.sessionState.handleFocusKey('copy', navigationFor(consoleRef.instance.sessionState))).toBe(true);
            expect(copied).toEqual([{
                text: Array.from({ length: 12 }, (_value, index) => `line ${index + 1}`).join('\n'),
                label: 'selected message'
            }]);
        } finally {
            surface?.destroy();
            await tuiCtx.close();
        }
    }

    @Test('viewport renders the full transcript and lets the platform clip it')
    async viewportRendersFullTranscript() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setConsoleOptions({ messagesVisibleItems: 4, messageLayout: 'viewport' });
        navigationFor(ref.instance.sessionState).setFocused(false);
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: '设计一个在线考试系统', createdAt: 1 } as any,
            { id: 'a1', role: 'assistant', content: '第一段方案', createdAt: 2 } as any,
            { id: 'u2', role: 'user', content: '继续', createdAt: 3 } as any,
            { id: 'a2', role: 'assistant', content: '第二段方案', createdAt: 4 } as any,
            { id: 'u3', role: 'user', content: '继续', createdAt: 5 } as any,
            { id: 'a3', role: 'assistant', content: '第三段方案', createdAt: 6 } as any
        ]);
        await ref.render();
        await Promise.resolve();

        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const visibleIds = messagesPanel.instance.visibleMessages.map(message => message.id);

        expect(visibleIds).toEqual(['u1', 'a1', 'u2', 'a2', 'u3', 'a3']);
    }

    @Test('viewport renders the full transcript regardless of terminal window items')
    async viewportUsesTerminalWindowItems() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setConsoleOptions({ messageLayout: 'viewport', messagesVisibleItems: 2 });
        ref.instance.sessionState.setMessages(Array.from({ length: 12 }, (_, index) => ({
            id: `msg-${index + 1}`,
            role: index % 2 === 0 ? 'user' : 'assistant',
            content: `message ${index + 1}`,
            createdAt: index + 1
        })) as any);
        await settleDynamicMessages(ref);

        const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        expect(panel.instance.visibleMessages.length).toBe(12);

        expect(panel.instance.visibleMessages.length).toBe(12);
    }


}
