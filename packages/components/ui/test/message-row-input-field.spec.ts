import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { MessageRowComponent, MessageRowModule, MessageToken } from '../message-row';
import { TextareaComponent, TextareaModule } from '../textarea';

@Component({
    selector: 'message-primitives-host',
    imports: [MessageRowComponent, TextareaComponent],
    template: `
    <message-row :tokens="tokens" status="✓" role="assistant" prefix="›" meta="1s"
        toggleContent="▶" ariaLabel="Rendered row" :hoverable="true"
        @toggleAction="onToggle"></message-row>
    <ui-textarea composer :value="value" prompt="›" placeholder="Ask anything"
        :cursorPos="3" :mask="mask" continuationPrompt="  "
        @inputAction="onInput" @cursorAction="onCursor" @keydownAction="onKeydown"></ui-textarea>`
})
class MessagePrimitivesHostComponent {
    toggles = 0;
    inputs = 0;
    cursors = 0;
    keys: string[] = [];
    value = 'hello';
    mask = false;
    tokens: MessageToken[] = [
        { text: 'done', tone: 'success' },
        { text: ' in 1s', tone: 'muted' }
    ];

    onToggle = (): void => { this.toggles += 1; };
    onInput = (): void => { this.inputs += 1; };
    onCursor = (): void => { this.cursors += 1; };
    onKeydown = (event: KeyboardEvent): void => { this.keys.push(String(event?.key || '')); };
}

@Suite('common message row and input field')
export class MessageRowInputFieldTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(MessagePrimitivesHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, MessageRowModule, TextareaModule],
            providers: [{
                provide: DOCUMENT,
                useFactory: () => {
                    const { JSDOM } = require('jsdom');
                    return new JSDOM('<!DOCTYPE html><html><body></body></html>').window.document;
                }
            }]
        });
    }

    @After()
    async clean() {
        await this.ctx.close();
    }

    protected async mount(): Promise<{
        host: MessagePrimitivesHostComponent;
        row: HTMLElement;
        field: HTMLTextAreaElement;
    }> {
        const ref = this.ctx.get(ComponentFactory).create(MessagePrimitivesHostComponent, {
            injector: this.ctx
        }) as ComponentRef<MessagePrimitivesHostComponent>;
        await ref.render();
        await Promise.resolve();
        const rowRef = ref.hostView.query(MessageRowComponent) as ComponentRef<MessageRowComponent>;
        const fieldRef = ref.hostView.query(TextareaComponent) as ComponentRef<TextareaComponent>;
        const row = rowRef.hostView.rootNodes.find((node: any) => node?.nodeType === 1) as HTMLElement;
        const fieldRoot = fieldRef.hostView.rootNodes.find((node: any) => node?.nodeType === 1) as HTMLElement;
        const field = (fieldRoot.querySelector?.('textarea.agent-input') || fieldRoot) as HTMLTextAreaElement;
        return { host: ref.instance as MessagePrimitivesHostComponent, row, field };
    }

    @Test('renders tokens, status, role and toggle meta through the shared row')
    async rendersRow() {
        const { row } = await this.mount();
        expect(row.getAttribute('aria-label')).toEqual('Rendered row');
        expect(row.getAttribute('data-hover')).toEqual('fade');
        expect(row.querySelector('.message-status')?.textContent).toEqual('✓');
        expect(row.querySelector('.message-role')?.textContent).toEqual('assistant');
        expect(row.querySelector('.message-prefix')?.textContent).toEqual('›');
        expect(row.querySelector('.message-meta')?.textContent).toEqual('1s');
        expect(row.querySelector('.message-detail-toggle')?.textContent).toEqual('▶');
        const tokens = Array.from(row.querySelectorAll('.message-token')) as HTMLElement[];
        expect(tokens.map(token => token.textContent)).toEqual(['done', ' in 1s']);
        expect(tokens[0].classList.contains('tone-success')).toEqual(true);
        expect(tokens[1].classList.contains('tone-muted')).toEqual(true);
    }

    @Test('emits toggleAction instead of taking a callback attribute')
    async emitsToggle() {
        const { host, row } = await this.mount();
        row.click();
        expect(host.toggles).toEqual(1);
        row.dispatchEvent(new (row.ownerDocument.defaultView as any).Event('click', { bubbles: true }));
        expect(host.toggles).toEqual(2);
    }

    @Test('forwards composer value, prompt and cursor attributes')
    async rendersField() {
        const { field } = await this.mount();
        expect(field.tagName).toEqual('TEXTAREA');
        // `value` interpolation writes the live property, not the default attribute.
        expect(field.value).toEqual('hello');
        expect(field.getAttribute('prompt')).toEqual('›');
        expect(field.getAttribute('placeholder')).toEqual('Ask anything');
        expect(field.getAttribute('cursorpos')).toEqual('3');
        expect(field.getAttribute('continuationprompt')).toEqual('  ');
        expect(field.getAttribute('cursortarget')).toEqual('input');
    }

    @Test('emits input, cursor and keydown events from the field')
    async emitsFieldEvents() {
        const { host, field } = await this.mount();
        const view = field.ownerDocument.defaultView as any;
        field.dispatchEvent(new view.Event('input', { bubbles: true }));
        field.dispatchEvent(new view.Event('click', { bubbles: true }));
        field.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await Promise.resolve();
        expect(host.inputs).toEqual(1);
        expect(host.cursors).toBeGreaterThan(0);
        expect(host.keys).toEqual(['Enter']);
    }
}
