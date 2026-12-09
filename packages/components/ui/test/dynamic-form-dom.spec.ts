import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Attribute, Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DYNAMIC_FORM_WIDGETS, DynamicFormComponent, DynamicFormModule } from '../dynamic-form';
import { auditA11y, formatViolations } from './support/a11y-audit';

@Component({
    selector: 'dynamic-form-test-widget',
    template: `<textarea class="test-widget" [value]="value"
        @input="input($event)"></textarea>`
})
class DynamicFormTestWidgetComponent {
    @Attribute() value: any = '';
    @Attribute() changeAction?: (value: any) => void;
    input(event: any): void {
        this.changeAction?.(event?.target?.value);
    }
}

@Component({
    selector: 'dynamic-form-dom-host',
    imports: [DynamicFormComponent],
    template: `<dynamic-form :schema="schema" :value="value"></dynamic-form>`
})
class DynamicFormDomHostComponent {
    schema = {
        fields: [
            {
                key: 'email',
                type: 'text',
                label: 'Email',
                required: true,
                description: 'Work address'
            }
        ]
    };
    value = { email: '' };
}

@Suite('common dynamic form DOM a11y')
export class DynamicFormDomTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(DynamicFormDomHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, DynamicFormModule],
            providers: [{
                provide: DYNAMIC_FORM_WIDGETS,
                useValue: [{ type: 'token-widget', component: DynamicFormTestWidgetComponent }]
            }, {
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

    @Test('rendered form fields pass the shared accessibility audit')
    async a11y() {
        const ref = this.ctx.get(ComponentFactory).create(DynamicFormDomHostComponent, {
            injector: this.ctx
        }) as ComponentRef<DynamicFormDomHostComponent>;
        await ref.render();
        for (let index = 0; index < 8; index++) {
            await Promise.resolve();
        }
        const form = ref.hostView.query(DynamicFormComponent) as ComponentRef<DynamicFormComponent>;
        form.instance.schema = {
            fields: [
                { key: 'email', type: 'text', label: 'Email', required: true },
                { key: 'retries', type: 'number', label: 'Retries', defaultValue: 0 },
                { key: 'enabled', type: 'checkbox', label: 'Enabled', defaultValue: false },
                { key: 'mode', type: 'select', label: 'Mode', options: [
                    { label: 'Fast', value: 'fast' },
                    { label: 'Safe', value: 'safe' }
                ] }
            ]
        };
        form.instance.value = { email: '', retries: 0, enabled: false, mode: 'fast' };
        for (let index = 0; index < 10; index++) {
            await Promise.resolve();
        }
        const root = form.hostView.rootNodes[0] as HTMLElement;
        expect(formatViolations(auditA11y(root, this.ctx.get(DOCUMENT)))).toEqual('');
    }

    @Test('renders multiple selects through the shared select field')
    async multiSelectField() {
        const ref = this.ctx.get(ComponentFactory).create(DynamicFormDomHostComponent, {
            injector: this.ctx
        }) as ComponentRef<DynamicFormDomHostComponent>;
        await ref.render();
        const form = ref.hostView.query(DynamicFormComponent) as ComponentRef<DynamicFormComponent>;
        form.instance.schema = {
            fields: [{
                key: 'scope',
                type: 'select',
                label: 'Scope',
                multiple: true,
                options: [
                    { label: 'Task 1', value: 'task_1' },
                    { label: 'Task 2', value: 'task_2' }
                ]
            }]
        };
        form.instance.value = { scope: 'task_1' };
        for (let index = 0; index < 20; index++) await Promise.resolve();

        const root = form.hostView.rootNodes[0] as HTMLElement;
        const field = root.querySelector('.df-multi-select') as HTMLElement;
        expect(field).toBeTruthy();
        expect(field.textContent).toContain('Task 1');
        (field.querySelector('.ui-select-trigger') as HTMLElement).click();
        for (let index = 0; index < 12; index++) await Promise.resolve();
        const options = Array.from(field.querySelectorAll('.select-option')) as HTMLElement[];
        expect(options.length).toBe(2);
        options[1].click();
        for (let index = 0; index < 12; index++) await Promise.resolve();
        expect(form.instance.getValue().scope).toBe('task_1,task_2');
        expect(field.textContent).toContain('Task 2');
        const remove = field.querySelector('.ui-select-chip-remove[data-value="task_1"]') as HTMLElement;
        remove.click();
        for (let index = 0; index < 12; index++) await Promise.resolve();
        expect(form.instance.getValue().scope).toBe('task_2');
        const triggerText = field.querySelector('.ui-select-trigger')?.textContent || '';
        expect(triggerText).toContain('Task 2');
        expect(triggerText).not.toContain('Task 1');
        expect(formatViolations(auditA11y(root, this.ctx.get(DOCUMENT)))).toEqual('');
    }

    @Test('renders a registered field widget and falls back for unknown types')
    async fieldWidgets() {
        const ref = this.ctx.get(ComponentFactory).create(DynamicFormDomHostComponent, {
            injector: this.ctx
        }) as ComponentRef<DynamicFormDomHostComponent>;
        await ref.render();
        for (let index = 0; index < 4; index++) {
            await Promise.resolve();
        }
        const form = ref.hostView.query(DynamicFormComponent) as ComponentRef<DynamicFormComponent>;
        form.instance.schema = {
            fields: [
                { key: 'custom', type: 'widget', widget: 'test', label: 'Custom' },
                { key: 'unknown', type: 'widget', widget: 'missing', label: 'Unknown' },
                { key: 'tokenCustom', type: 'widget', widget: 'token-widget', label: 'Token widget' }
            ],
            widgets: [{ type: 'test', component: DynamicFormTestWidgetComponent }]
        };
        form.instance.value = { custom: 'initial', unknown: 'fallback', tokenCustom: 'from-token' };
        for (let index = 0; index < 20; index++) {
            await Promise.resolve();
        }
        await new Promise(resolve => setTimeout(resolve, 0));

        const root = form.hostView.rootNodes[0] as HTMLElement;
        const widget = root.querySelector('.test-widget') as HTMLTextAreaElement;
        expect(widget).toBeTruthy();
        expect(widget.value).toBe('initial');
        widget.value = 'typed';
        widget.dispatchEvent(new ((this.ctx.get(DOCUMENT) as any).defaultView as any).Event('input', { bubbles: true }));
        for (let index = 0; index < 4; index++) {
            await Promise.resolve();
        }
        expect(form.instance.getValue().custom).toBe('typed');

        // A missing widget degrades to a text input instead of rendering nothing.
        const fallback = root.querySelector('[data-field-key="unknown"] input') as HTMLInputElement;
        expect(fallback).toBeTruthy();
        expect(fallback.value).toBe('fallback');

        // Host-wide DI registry resolves widgets without schema.widgets.
        const tokenWidget = root.querySelector('[data-field-key="tokenCustom"] .test-widget') as HTMLTextAreaElement;
        expect(tokenWidget).toBeTruthy();
        expect(tokenWidget.value).toBe('from-token');
    }

    @Test('renders widgets inside repeatable list rows and updates the row value')
    async listFieldWidgets() {
        const ref = this.ctx.get(ComponentFactory).create(DynamicFormDomHostComponent, {
            injector: this.ctx
        }) as ComponentRef<DynamicFormDomHostComponent>;
        await ref.render();
        for (let index = 0; index < 4; index++) {
            await Promise.resolve();
        }
        const form = ref.hostView.query(DynamicFormComponent) as ComponentRef<DynamicFormComponent>;
        form.instance.schema = {
            fields: [{
                key: 'rules',
                type: 'list',
                label: 'Rules',
                itemFields: [{ key: 'value', type: 'widget', widget: 'token-widget', label: 'Value' }]
            }]
        };
        form.instance.value = { rules: [{ value: 'first' }, { value: 'second' }] };
        for (let index = 0; index < 20; index++) {
            await Promise.resolve();
        }
        await new Promise(resolve => setTimeout(resolve, 0));

        const root = form.hostView.rootNodes[0] as HTMLElement;
        const widgets = Array.from(root.querySelectorAll('.test-widget')) as HTMLTextAreaElement[];
        expect(widgets.length).toBe(2);
        expect(widgets[0].value).toBe('first');
        widgets[1].value = 'changed';
        widgets[1].dispatchEvent(new ((this.ctx.get(DOCUMENT) as any).defaultView as any).Event('input', { bubbles: true }));
        for (let index = 0; index < 4; index++) {
            await Promise.resolve();
        }
        expect(form.instance.getValue().rules).toEqual([{ value: 'first' }, { value: 'changed' }]);
    }

    @Test('links field errors and descriptions through aria-describedby')
    async describedByErrorAndHint() {
        const ref = this.ctx.get(ComponentFactory).create(DynamicFormDomHostComponent, {
            injector: this.ctx
        }) as ComponentRef<DynamicFormDomHostComponent>;
        await ref.render();
        for (let index = 0; index < 4; index++) {
            await Promise.resolve();
        }
        const form = ref.hostView.query(DynamicFormComponent) as ComponentRef<DynamicFormComponent>;
        const root = form.hostView.rootNodes[0] as HTMLElement;
        const field = (form.instance as any).schema.fields[0];
        const input = root.querySelector('input') as HTMLInputElement;

        // Required + blurred blank value raises the field error.
        form.instance.changeText(field, { target: { value: 'a' } });
        form.instance.changeText(field, { target: { value: '' } });
        form.instance.blurField(field);
        for (let index = 0; index < 4; index++) {
            await Promise.resolve();
        }

        const error = root.querySelector('.df-field-error') as HTMLElement;
        const hint = root.querySelector('.df-field-hint') as HTMLElement;
        expect(input.getAttribute('aria-invalid')).toEqual('true');
        expect(error).toBeTruthy();
        expect(error.getAttribute('role')).toEqual('alert');
        expect(hint).toBeTruthy();
        expect(error.id).toContain('-error-email');
        expect(hint.id).toContain('-hint-email');
        expect(input.getAttribute('aria-describedby')).toEqual(`${hint.id} ${error.id}`);
    }
    @Test('renders an opt-in error summary and focuses the clicked field')
    async errorSummaryDom() {
        const ref = this.ctx.get(ComponentFactory).create(DynamicFormDomHostComponent, {
            injector: this.ctx
        }) as ComponentRef<DynamicFormDomHostComponent>;
        await ref.render();
        for (let index = 0; index < 8; index++) await Promise.resolve();
        const form = ref.hostView.query(DynamicFormComponent) as ComponentRef<DynamicFormComponent>;
        form.instance.showErrorSummary = true;
        form.instance.submit();
        for (let index = 0; index < 8; index++) await Promise.resolve();
        const root = ref.hostView.rootNodes[0] as HTMLElement;
        const summary = root.querySelector('.df-error-summary') as HTMLElement;
        expect(!!summary).toEqual(true);
        expect(summary.textContent).toContain('Email');
        const item = summary.querySelector('.df-error-summary-item') as HTMLElement;
        item.click();
        (ref.hostView.rootNodes[0] as HTMLElement).ownerDocument.body.appendChild(root);
        expect((ref.hostView.rootNodes[0] as HTMLElement).querySelector('input')?.getAttribute('aria-invalid')).toEqual('true');
        root.remove();
    }

}
