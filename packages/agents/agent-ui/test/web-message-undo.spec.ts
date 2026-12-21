import expect = require('expect');
import { After, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { JSDOM } from 'jsdom';
import { AgentModule } from '@tsdi/agent';
import {
    AGENT_CONSOLE_MARKDOWN_COMPONENT,
    AgentConsoleComponent,
    AgentConsoleMessagesPanelComponent,
    AgentUiModule
} from '../src';
import { undoAgentConsoleMessage } from '../src/AgentConsoleMessageUndo';
import { AgentConsoleWebMarkdownComponent } from '../web-console/AgentConsoleWebMarkdown';

async function settle(): Promise<void> {
    for (let index = 0; index < 40; index++) await Promise.resolve();
}

const message = (id: string, role: string, content: string): any => ({ id, role, content, createdAt: 1 });

function createHost(options: { busy?: boolean } = {}) {
    const calls: string[] = [];
    const notices: string[] = [];
    const state: any = {
        status: 'idle',
        messages: [
            message('u1', 'user', 'first prompt'),
            message('a1', 'assistant', 'first answer'),
            message('u2', 'user', 'second prompt'),
            message('a2', 'assistant', 'second answer')
        ]
    };
    const host: any = {
        state,
        translator: undefined,
        isTurnInProgress: () => !!options.busy,
        notify: (value: string) => notices.push(value),
        runUndoCommand: async () => { calls.push('undo'); }
    };
    return { host, calls, notices };
}

@Suite('web message undo action')
export class WebMessageUndoTest {
    ctx?: ApplicationContext;
    dom?: JSDOM;

    @After()
    async cleanup() {
        if (this.ctx) {
            await this.ctx.close();
            this.ctx = undefined;
        }
        if (this.dom) {
            this.dom.window.close();
            this.dom = undefined;
        }
    }

    @Test('undo runs on the latest user prompt only')
    async undoesLatestOnly() {
        const fixture = createHost();
        expect(await undoAgentConsoleMessage(fixture.host, fixture.host.state.messages[2])).toEqual(true);
        expect(fixture.calls).toEqual(['undo']);
        expect(await undoAgentConsoleMessage(fixture.host, fixture.host.state.messages[0])).toEqual(false);
        expect(fixture.calls).toEqual(['undo']);
        expect(await undoAgentConsoleMessage(fixture.host, fixture.host.state.messages[1])).toEqual(false);
    }

    @Test('undo is blocked while a turn is running')
    async blockedWhileRunning() {
        const fixture = createHost({ busy: true });
        expect(await undoAgentConsoleMessage(fixture.host, fixture.host.state.messages[2])).toEqual(false);
        expect(fixture.calls).toEqual([]);
        expect(fixture.notices.length).toBeGreaterThan(0);
    }

    @Test('ignore command execution and synthetic user rows when finding the latest prompt')
    async ignoresNonPromptUserRows() {
        const fixture = createHost();
        fixture.host.state.messages = [
            message('u1', 'user', 'first prompt'),
            message('a1', 'assistant', 'answer'),
            message('u2', 'user', 'requested prompt'),
            message('cmd', 'user', '/review')
        ];
        fixture.host.state.messages[3].metadata = { uiKind: 'command-execution' };
        expect(await undoAgentConsoleMessage(fixture.host, fixture.host.state.messages[2])).toEqual(true);
        expect(fixture.calls).toEqual(['undo']);
    }

    @Test('web latest user message renders Undo and runs through the host action')
    async webMessageUndoAction() {
        this.dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.ctx = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: DOCUMENT, useValue: this.dom.window.document },
                { provide: AGENT_CONSOLE_MARKDOWN_COMPONENT, useValue: AgentConsoleWebMarkdownComponent }
            ]
        });
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.webHost = true;
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: 'first prompt', createdAt: 1 } as any,
            { id: 'a1', role: 'assistant', content: 'first answer', createdAt: 2 } as any,
            { id: 'u2', role: 'user', content: 'second prompt', createdAt: 3 } as any
        ]);
        await ref.render();
        await settle();
        const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const root = panel.hostView.rootNodes[0] as any;
        const undoButtons = Array.from(root.querySelectorAll('.message-action[aria-label="Undo"]')) as any[];
        expect(undoButtons.length).toEqual(1);
        expect(undoButtons[0].getAttribute('title')).toEqual('Undo');
        expect(undoButtons[0].querySelector('icon[data-icon="undo"] svg.tsdi-icon-svg')).toBeTruthy();
        expect(Array.from(undoButtons[0].childNodes).every((node: any) => node.nodeType !== 3 || !String(node.textContent || '').trim())).toBe(true);
        const clicked: string[] = [];
        ref.instance.sessionState.undoMessageAction = async (target: any) => { clicked.push(String(target?.id || '')); return true; };
        undoButtons[0].click();
        await settle();
        expect(clicked).toEqual(['u2']);
    }
}
