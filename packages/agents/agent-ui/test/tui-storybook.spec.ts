import expect = require('expect');
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { TuiRenderer, TuiTerminalSurface, TuiTemplateModule } from '@tsdi/components/console';
import { AgentModule } from '@tsdi/agent';
import { AgentConsoleComponent, AgentUiModule } from '../src';
import { createAnsiScreenBuffer, feedAnsiScreen, ansiScreenLines } from './ansi-screen';

async function settle(ref?: ComponentRef<unknown>): Promise<void> {
    void ref;
    for (let index = 0; index < 48; index++) await Promise.resolve();
}

/**
 * Collapse the single-line status rail (which may wrap on narrow terminals)
 * into a stable placeholder so golden frames assert layout, not model ids.
 */
function collapseStatusRail(rows: string[], placeholder: string): string[] {
    const statusStart = rows.findIndex(row => row.startsWith('model: '));
    // The composer is the first left-bordered row after the status rail; the
    // shell no longer paints a full rounded frame.
    const composerTop = statusStart < 0 ? -1 : rows.findIndex((row, index) =>
        index > statusStart && row.trimStart().startsWith('│'));
    if (composerTop < 0 || statusStart >= composerTop) {
        return rows;
    }
    return [
        ...rows.slice(0, statusStart),
        placeholder,
        ...rows.slice(composerTop)
    ];
}

/**
 * P4 headless frame capture/storybook: renders a real console screen to plain
 * rows, so visual changes can be reviewed/asserted without a terminal.
 */
@Suite('tui storybook frame capture')
export class TuiStorybookTest {
    @Test('captures the pending-question overlay as a keyframe')
    async capturesQuestionFrame() {
        const ctx = await Application.run(AgentModule, { deps: [AgentUiModule, TuiTemplateModule, ComponentsModule] });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = ctx.get(ComponentFactory).create(AgentConsoleComponent, { injector: ctx });
            await consoleRef.render();
            const state = consoleRef.instance.sessionState;
            state.sessionId = 'storybook-question';
            state.setMessages([
                { id: 'u1', role: 'user', content: 'storybook-question-prompt', createdAt: 1 }
            ] as any);
            state.setPendingQuestion({
                questionId: 'storybook-q1',
                sessionId: 'storybook-question',
                question: 'Which database should we use?',
                options: ['postgres', 'sqlite'],
                context: 'affects schema migrations',
                severity: 'high',
                createdAt: 2,
                status: 'pending',
                updatedAt: 2
            });
            await settle(consoleRef);
            const renderer = ctx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: consoleRef.elementRef.nativeElement,
                width: 60,
                output: { write() {} }
            });
            await settle(consoleRef);
            const buffer = createAnsiScreenBuffer(24, 60);
            feedAnsiScreen(buffer, surface.lastRenderedLines.join('\n'));
            const rows = ansiScreenLines(buffer);
            const frame = collapseStatusRail(rows, 'status: <model>')
                .map(row => row.replace(/\s+$/, ''))
                .join('\n')
                .trimEnd();
            const expected = readFileSync(join(__dirname, 'fixtures', 'tui-storybook-question.txt'), 'utf8').trimEnd();
            expect(frame).toEqual(expected);
            expect(rows.every(row => row.length <= 60)).toEqual(true);
        } finally {
            surface?.destroy();
            await (ctx as ApplicationContext).close();
        }
    }

    @Test('pending attachments and stop controls stay out of the terminal composer')
    async hidesWebComposerControls() {
        const ctx = await Application.run(AgentModule, { deps: [AgentUiModule, TuiTemplateModule, ComponentsModule] });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = ctx.get(ComponentFactory).create(AgentConsoleComponent, { injector: ctx });
            await consoleRef.render();
            const state = consoleRef.instance.sessionState;
            state.sessionId = 'storybook-attachments';
            state.setMessages([{ id: 'u1', role: 'user', content: 'storybook-user', createdAt: 1 }] as any);
            state.setPendingAttachments([
                { id: 'a1', kind: 'image', path: 'shot.png', name: 'shot.png', mediaType: 'image/png' } as any
            ]);
            state.setStatus('running');
            await settle(consoleRef);
            const renderer = ctx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: consoleRef.elementRef.nativeElement,
                width: 60,
                output: { write() {} }
            });
            await settle(consoleRef);
            const frame = surface.lastRenderedLines.join('\n');
            expect(frame).not.toContain('shot.png');
            expect(frame).not.toContain('Attach');
            expect(frame).not.toContain('Stop');
        } finally {
            surface?.destroy();
            await (ctx as ApplicationContext).close();
        }
    }

    @Test('captures a transcript screen as fixed-width plain rows')
    async capturesTranscriptFrame() {
        const ctx = await Application.run(AgentModule, { deps: [AgentUiModule, TuiTemplateModule, ComponentsModule] });
        let surface: TuiTerminalSurface | undefined;
        try {
            const consoleRef = ctx.get(ComponentFactory).create(AgentConsoleComponent, { injector: ctx });
            await consoleRef.render();
            const state = consoleRef.instance.sessionState;
            state.sessionId = 'storybook';
            state.setMessages([
                { id: 'u1', role: 'user', content: 'storybook-user', createdAt: 1 },
                { id: 'a1', role: 'assistant', content: 'storybook-answer', createdAt: 2 }
            ] as any);
            await settle(consoleRef);
            const renderer = ctx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: consoleRef.elementRef.nativeElement,
                width: 60,
                output: { write() {} }
            });
            await settle(consoleRef);
            const buffer = createAnsiScreenBuffer(20, 60);
            feedAnsiScreen(buffer, surface.lastRenderedLines.join('\n'));
            const rows = ansiScreenLines(buffer);
            const frame = collapseStatusRail(rows, 'status: <model>')
                .map(row => row.replace(/\s+$/, ''))
                .join('\n')
                .replace(/^\d{2}:\d{2}/m, 'HH:MM')
                .trimEnd();
            const expected = readFileSync(join(__dirname, 'fixtures', 'tui-storybook-basic.txt'), 'utf8').trimEnd();
            expect(frame).toEqual(expected);
            expect(rows.every(row => row.length <= 60)).toEqual(true);
        } finally {
            surface?.destroy();
            await (ctx as ApplicationContext).close();
        }
    }
}
