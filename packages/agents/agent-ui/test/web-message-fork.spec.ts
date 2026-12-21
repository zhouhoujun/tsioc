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
import { forkAgentConsoleMessage } from '../src/AgentConsoleMessageFork';
import { AgentConsoleWebMarkdownComponent } from '../web-console/AgentConsoleWebMarkdown';

async function settle(): Promise<void> {
    for (let index = 0; index < 40; index++) await Promise.resolve();
}

function createFakeHost(options: { busy?: boolean; started?: boolean } = {}) {
    const calls: string[] = [];
    const opened: string[] = [];
    const notices: string[] = [];
    let input = '';
    let cursor = 0;
    const messages: any[] = [
        { id: 'u1', role: 'user', content: 'first prompt', createdAt: 1 },
        { id: 'a1', role: 'assistant', content: 'first answer', createdAt: 2 },
        { id: 'u2', role: 'user', content: 'second prompt', createdAt: 3 }
    ];
    const host: any = {
        state: {
            sessionId: 'session-src',
            messages,
            setInput(value: string, nextCursor?: number) {
                input = value;
                cursor = Number(nextCursor) || 0;
            }
        },
        sessionService: {
            async forkSession(sessionId: string, messageId?: string) {
                calls.push(`fork:${sessionId}:${messageId || ''}`);
                return 'session-branch';
            },
            async ensureSession() {
                calls.push('ensure');
                return { id: 'session-fresh' };
            }
        },
        translator: undefined,
        isTurnInProgress: () => !!options.busy,
        notify: (text: string) => notices.push(text),
        openSession: async (id?: string) => {
            opened.push(String(id || ''));
        }
    };
    return {
        host, calls, opened, notices, messages,
        get input() { return input; },
        get cursor() { return cursor; }
    };
}

@Suite('web message fork action')
export class WebMessageForkTest {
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

    @Test('fork opens a branch before the prompt and seeds its composer')
    async forksBeforePrompt() {
        const fixture = createFakeHost();
        const done = await forkAgentConsoleMessage(fixture.host, fixture.messages[2] as any);
        expect(done).toBe(true);
        expect(fixture.calls).toEqual(['fork:session-src:a1']);
        expect(fixture.opened).toEqual(['session-branch']);
        expect(fixture.input).toEqual('second prompt');
        expect(fixture.cursor).toEqual('second prompt'.length);
        expect(fixture.notices.at(-1)).toContain('session-branch');
    }

    @Test('forking the first prompt opens a fresh session in the same workspace')
    async forksFirstPromptFresh() {
        const fixture = createFakeHost();
        const done = await forkAgentConsoleMessage(fixture.host, fixture.messages[0] as any);
        expect(done).toBe(true);
        expect(fixture.calls).toEqual(['ensure']);
        expect(fixture.opened).toEqual(['session-fresh']);
        expect(fixture.input).toEqual('first prompt');
    }

    @Test('fork is blocked while a turn is running')
    async forkBlockedWhileRunning() {
        const fixture = createFakeHost({ busy: true });
        const done = await forkAgentConsoleMessage(fixture.host, fixture.messages[2] as any);
        expect(done).toBe(false);
        expect(fixture.calls).toEqual([]);
        expect(fixture.notices.length).toBeGreaterThan(0);
    }

    @Test('fork reports a failure instead of opening an unchanged session')
    async forkFailureNotice() {
        const fixture = createFakeHost();
        fixture.host.sessionService.forkSession = async () => '';
        const done = await forkAgentConsoleMessage(fixture.host, fixture.messages[2] as any);
        expect(done).toBe(false);
        expect(fixture.opened).toEqual([]);
        expect(fixture.notices.at(-1)).toContain('Failed to fork');
    }

    @Test('web user message renders Fork from here and runs through the host action')
    async webMessageForkAction() {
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
        const actions = Array.from(root.querySelectorAll('.message-action')) as any[];
        const labels = actions.map((el: any) => String(el.getAttribute('aria-label') || ''));
        expect(labels).toContain('Copy');
        expect(labels).toContain('Quote');
        expect(labels).toContain('Edit');
        expect(labels).toContain('Fork from here');
        expect(labels).toContain('Undo');
        actions.forEach((action: any) => {
            expect(action.getAttribute('title')).toEqual(action.getAttribute('aria-label'));
            expect(action.querySelector('icon[data-icon] svg.tsdi-icon-svg')).toBeTruthy();
            expect(Array.from(action.childNodes).every((node: any) => node.nodeType !== 3 || !String(node.textContent || '').trim())).toBe(true);
        });
        const userActions = (Array.from(root.querySelectorAll('.message-template-user')) as any[])[1].querySelectorAll('.message-action');
        const expectedIcons: Record<string, string> = {
            'Copy': 'copy',
            'Quote': 'speech-bubble',
            'Edit': 'rename',
            'Fork from here': 'git-branch',
            'Undo': 'undo'
        };
        for (const action of Array.from(userActions) as any[]) {
            const label = String(action.getAttribute('aria-label') || '');
            expect(action.querySelector(`icon[data-icon="${expectedIcons[label]}"] svg.tsdi-icon-svg`)).toBeTruthy();
        }
        const assistantFork = root.querySelector('.message-markdown[data-template-kind="assistant"] .message-action[aria-label="Fork from here"]');
        expect(assistantFork).toBeFalsy();
        const forkButtons = Array.from(root.querySelectorAll('.message-action[aria-label="Fork from here"]')) as any[];
        expect(forkButtons.length).toEqual(2);

        const fixture = createFakeHost();
        (ref.instance as any).sessionService = fixture.host.sessionService;
        (ref.instance as any).openSession = fixture.host.openSession;
        (ref.instance as any).isTurnInProgress = () => false;
        await ref.render();
        await settle();
        const refreshed = panel.hostView.rootNodes[0] as any;
        const buttons = Array.from(refreshed.querySelectorAll('.message-action[aria-label="Fork from here"]')) as any[];
        buttons[1].click();
        await settle();
        expect(fixture.opened).toEqual(['session-branch']);
        expect(ref.instance.sessionState.input).toEqual('second prompt');
    }
}
