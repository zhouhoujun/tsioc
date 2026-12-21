import expect = require('expect');
import { After, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { AnimationClock, ComponentRef, ComponentsModule } from '@tsdi/components';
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
import { AgentConsoleWebMarkdownComponent } from '../web-console/AgentConsoleWebMarkdown';

async function settle(): Promise<void> {
    for (let index = 0; index < 160; index++) await Promise.resolve();
}

class FakeAnimationClock {
    listeners = new Set<() => void>();
    subscribe(listener: () => void): void { this.listeners.add(listener); }
    unsubscribe(listener: () => void): void { this.listeners.delete(listener); }
    tick(): void { for (const listener of [...this.listeners]) listener(); }
}

function withClipboard<T>(clipboard: unknown, run: () => Promise<T>): Promise<T> {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard } });
    return run().finally(() => {
        if (descriptor) {
            Object.defineProperty(globalThis, 'navigator', descriptor);
        } else {
            delete (globalThis as { navigator?: unknown }).navigator;
        }
    });
}

@Suite('web Markdown surface injection')
export class WebMarkdownSurfaceTest {
    ctx!: ApplicationContext;
    dom!: JSDOM;

    @Test('the host-provided Markdown component renders native tables and code')
    async injectedMarkdownSurface() {
        this.dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.ctx = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: DOCUMENT, useValue: this.dom.window.document },
                { provide: AGENT_CONSOLE_MARKDOWN_COMPONENT, useValue: AgentConsoleWebMarkdownComponent }
            ]
        });
        try {
            const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
            ref.instance.sessionState.setMessages([
                { id: 'u1', role: 'user', content: 'show a table', createdAt: 1 } as any,
                {
                    id: 'a1', role: 'assistant', createdAt: 2,
                    content: '# Result\n\n## Details\n\n1. ordered one\n2. ordered two\n   - nested one\n\n- one\n- two\n\n---\n\n```ts\nconst x = 1;\n```\n\n| Model | Latency |\n| --- | --- |\n| **fake** | `26ms` |'
                } as any
            ]);
            await ref.render();
            await settle();
            const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
            const root = panel.hostView.rootNodes[0] as any;
            expect(root.querySelector('.web-code-block code')?.textContent).toContain('const x = 1;');
            expect(root.querySelectorAll('.markdown-cell').length).toBeGreaterThanOrEqual(4);
            expect(root.querySelector('.markdown-head')?.textContent).toContain('Model');
            expect(root.querySelector('.markdown-token[data-tone="strong"]')?.textContent).toContain('fake');
            expect(root.querySelector('.markdown-token[data-tone="inline-code"]')?.textContent).toContain('26ms');
            expect(root.querySelector('.message-line[data-code="true"]')).toBeFalsy();
            expect(root.querySelector('.message-line[data-heading-level="1"]')?.textContent).toContain('Result');
            expect(root.querySelector('.message-line[data-heading-level="2"]')?.textContent).toContain('Details');
            const ordered = root.querySelector('.message-line[data-list-kind="ordered"]') as any;
            expect(ordered?.getAttribute('data-list-depth')).toEqual('0');
            expect(ordered?.getAttribute('data-list-marker')).toEqual('1.');
            const nested = root.querySelector('.message-line[data-list-kind="bullet"][data-list-depth="1"]') as any;
            expect(nested?.getAttribute('data-list-marker')).toEqual('◦');
            const rule = root.querySelector('.message-line[data-rule="true"]') as any;
            expect(rule).toBeTruthy();
            // The browser keeps the terminal glyphs in the token model for the
            // TUI, but hides the body so its skin can draw a hairline instead.
            expect(rule?.querySelector('.message-body')?.textContent).toContain('─');
            const markdown = root.querySelector('.message-markdown[data-template-kind="assistant"]');
            expect(markdown.getAttribute('data-turn-index')).toEqual('1');
            expect(markdown.getAttribute('data-turn-start')).toEqual('false');
            expect(markdown.querySelector('.message-line[data-indent="6"]')?.textContent).toContain('one');
            expect(markdown.querySelectorAll('[style]').length).toEqual(0);
            expect(root.querySelectorAll('[style]').length).toEqual(0);

            // The browser host adds response actions; the base markdown scope
            // deliberately omits them, so the web surface must render its own.
            ref.instance.sessionState.webHost = true;
            await ref.render();
            await settle();
            const webRoot = panel.hostView.rootNodes[0] as any;
            const actions = Array.from(webRoot.querySelectorAll('.message-markdown[data-template-kind="assistant"] .message-action')) as any[];
            const labels = actions.map(action => String(action.getAttribute('aria-label') || ''));
            expect(labels).toEqual(['Copy', 'Quote']);
            expect(actions[0].getAttribute('title')).toEqual('Copy');
            expect(actions[0].querySelector('icon[data-icon="copy"] svg.tsdi-icon-svg')).toBeTruthy();
            expect(actions[1].getAttribute('title')).toEqual('Quote');
            expect(actions[1].querySelector('icon[data-icon="speech-bubble"] svg.tsdi-icon-svg')).toBeTruthy();
            actions.forEach(action => {
                expect(action.getAttribute('title')).toEqual(action.getAttribute('aria-label'));
                expect(Array.from(action.childNodes).every((node: any) => node.nodeType !== 3 || !String(node.textContent || '').trim())).toBe(true);
            });

            const copies: Array<[string, string]> = [];
            ref.instance.sessionState.copyFocusedTextAction = async (text: string, label?: string) => { copies.push([text, label || '']); };
            const copyAction = actions.find(action => action.getAttribute('aria-label') === 'Copy') as any;
            copyAction.click();
            await settle();
            expect(copies[0]?.[0]).toContain('Result');

            const quoteAction = actions.find(action => action.getAttribute('aria-label') === 'Quote') as any;
            quoteAction.click();
            await settle();
            expect(ref.instance.sessionState.input).toContain('> # Result');
        } finally {
            await this.ctx.close();
        }
    }

    @Test('renders Markdown links and images as native DOM without unsafe schemes')
    async rendersNativeLinksAndImages() {
        this.dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.ctx = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: DOCUMENT, useValue: this.dom.window.document },
                { provide: AGENT_CONSOLE_MARKDOWN_COMPONENT, useValue: AgentConsoleWebMarkdownComponent }
            ]
        });
        try {
            const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
            ref.instance.sessionState.setMessages([
                { id: 'u1', role: 'user', content: 'show links', createdAt: 1 } as any,
                {
                    id: 'a1', role: 'assistant', createdAt: 2,
                    content: [
                        'Read [the docs](https://example.com/docs) and look at ![diagram](https://example.com/diagram.png).',
                        '',
                        '| Docs |',
                        '| --- |',
                        '| [table link](https://example.com/table) |',
                        '',
                        '[unsafe](javascript:alert(1))'
                    ].join('\n')
                } as any
            ]);
            await ref.render();
            await settle();
            const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
            const root = panel.hostView.rootNodes[0] as any;
            const link = root.querySelector('.message-link') as any;
            expect(link?.getAttribute('href')).toEqual('https://example.com/docs');
            expect(link?.getAttribute('target')).toEqual('_blank');
            expect(String(link?.getAttribute('rel') || '')).toContain('noopener');
            expect(link?.textContent).toEqual('the docs');
            const image = root.querySelector('.message-image-inline') as any;
            expect(image?.getAttribute('src')).toEqual('https://example.com/diagram.png');
            expect(image?.getAttribute('alt')).toEqual('diagram');
            expect(image?.getAttribute('loading')).toEqual('lazy');
            const tableLink = root.querySelector('.markdown-cell a') as any;
            expect(tableLink?.getAttribute('href')).toEqual('https://example.com/table');
            expect(root.querySelectorAll('a[href^="javascript:"]').length).toEqual(0);
            expect(root.textContent).toContain('unsafe');
        } finally {
            await this.ctx.close();
        }
    }

    @Test('copy feedback reports success only after the clipboard write resolves')
    async copyFeedbackIsTruthful() {
        const clock = new FakeAnimationClock();
        this.dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.ctx = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: DOCUMENT, useValue: this.dom.window.document },
                { provide: AnimationClock, useValue: clock },
                { provide: AGENT_CONSOLE_MARKDOWN_COMPONENT, useValue: AgentConsoleWebMarkdownComponent }
            ]
        });
        let written = '';
        await withClipboard({
            writeText(value: string) {
                written = value;
                return Promise.resolve();
            }
        }, async () => {
            try {
                const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
                ref.instance.sessionState.setMessages([
                    { id: 'u1', role: 'user', content: 'show code', createdAt: 1 } as any,
                    { id: 'a1', role: 'assistant', createdAt: 2, content: '```ts\nconst x = 1;\n```' } as any
                ]);
                await ref.render();
                await settle();
                const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
                const root = panel.hostView.rootNodes[0] as any;
                const button = root.querySelector('.web-code-actions button:last-child') as { textContent: string; click(): void };
                expect(button.textContent).toEqual('Copy');

                const realNow = Date.now;
                let now = realNow();
                Date.now = () => now;
                try {
                    button.click();
                    await settle();
                    expect(written).toContain('const x = 1;');
                    expect(button.textContent).toEqual('Copied');

                    now += 1500;
                    clock.tick();
                    await settle();
                    expect(button.textContent).toEqual('Copy');
                } finally {
                    Date.now = realNow;
                }
            } finally {
                await this.ctx.close();
            }
        });
    }

    @Test('a clipboard write that resolves after destroy does not revive the component')
    async copyAfterDestroy() {
        const clock = new FakeAnimationClock();
        const component = new AgentConsoleWebMarkdownComponent(undefined, clock as any);
        let release!: () => void;
        const pending = new Promise<void>(resolve => { release = resolve; });
        await withClipboard({
            writeText() { return pending; }
        }, async () => {
            const copy = component.copyCode('const x = 1;', undefined, 0);
            component.onDestroy();
            release();
            await copy;
            expect(clock.listeners.size).toEqual(0);
        });
    }

    @Test('code blocks toggle soft wrapping without touching the transcript model')
    async codeWrapToggle() {
        this.dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.ctx = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: DOCUMENT, useValue: this.dom.window.document },
                { provide: AGENT_CONSOLE_MARKDOWN_COMPONENT, useValue: AgentConsoleWebMarkdownComponent }
            ]
        });
        try {
            const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
            ref.instance.sessionState.setMessages([
                { id: 'a1', role: 'assistant', createdAt: 2, content: '```sh\necho a-very-long-command --with --many --flags\n```' } as any
            ]);
            await ref.render();
            await settle();
            const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
            const root = panel.hostView.rootNodes[0] as any;
            const block = root.querySelector('.web-code-block') as { getAttribute(name: string): string | null };
            const wrap = root.querySelector('.web-code-actions button:first-child') as { textContent: string; getAttribute(name: string): string | null; click(): void };
            expect(block.getAttribute('data-wrapped')).toEqual('false');
            expect(wrap.getAttribute('aria-pressed')).toEqual('false');
            expect(wrap.textContent).toEqual('Wrap');
            wrap.click();
            await settle();
            expect(block.getAttribute('data-wrapped')).toEqual('true');
            expect(wrap.getAttribute('aria-pressed')).toEqual('true');
            expect(wrap.textContent).toEqual('Unwrap');
            wrap.click();
            await settle();
            expect(block.getAttribute('data-wrapped')).toEqual('false');
            expect(wrap.getAttribute('aria-pressed')).toEqual('false');
            expect(wrap.textContent).toEqual('Wrap');
        } finally {
            await this.ctx.close();
        }
    }

    @Test('copy feedback never claims success when the clipboard is unavailable or rejects')
    async copyFeedbackFailure() {
        this.dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.ctx = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: DOCUMENT, useValue: this.dom.window.document },
                { provide: AGENT_CONSOLE_MARKDOWN_COMPONENT, useValue: AgentConsoleWebMarkdownComponent }
            ]
        });
        await withClipboard({
            writeText() { return Promise.reject(new Error('denied')); }
        }, async () => {
            try {
                const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
                ref.instance.sessionState.setMessages([
                    { id: 'a1', role: 'assistant', createdAt: 2, content: '```sh\necho hi\n```' } as any
                ]);
                await ref.render();
                await settle();
                const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
                const root = panel.hostView.rootNodes[0] as any;
                const button = root.querySelector('.web-code-actions button:last-child') as { textContent: string; click(): void };
                button.click();
                await settle();
                expect(button.textContent).toEqual('Copy failed');

                await withClipboard(undefined, async () => {
                    button.click();
                    await settle();
                    expect(button.textContent).toEqual('Copy failed');
                    expect(button.textContent).not.toEqual('Copied');
                });
            } finally {
                await this.ctx.close();
            }
        });
    }

    @After()
    async clean() {
        this.dom?.window.close();
        if (global.gc) global.gc();
    }
}
