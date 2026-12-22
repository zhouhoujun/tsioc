import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { TooltipComponent, TooltipModule } from '../tooltip';
import { auditA11y, formatViolations } from './support/a11y-audit';

@Component({
    selector: 'tooltip-host',
    imports: [TooltipComponent],
    template: `
    <ui-tooltip content="Saves the file" focusable="true" placement="bottom"><button>Save</button></ui-tooltip>
    <ui-tooltip content="Disabled tip" disabled focusable="true"><button>Off</button></ui-tooltip>
    <ui-tooltip content="Delayed tip" focusable="true" :openDelay="10" :closeDelay="10"><button>Later</button></ui-tooltip>`
})
class TooltipHostComponent {
}

@Suite('common tooltip')
export class TooltipTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(TooltipHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, TooltipModule],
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

    protected async mount(): Promise<{ roots: HTMLElement[]; components: ComponentRef<TooltipComponent>[] }> {
        const ref = this.ctx.get(ComponentFactory).create(TooltipHostComponent, {
            injector: this.ctx
        }) as ComponentRef<TooltipHostComponent>;
        await ref.render();
        await Promise.resolve();
        const components = ref.hostView.queryAll(TooltipComponent) as ComponentRef<TooltipComponent>[];
        return {
            roots: components.map(component => component.hostView.rootNodes[0] as HTMLElement),
            components
        };
    }

    @Test('open tooltip passes the shared accessibility audit')
    async a11y() {
        const { roots } = await this.mount();
        const doc = this.ctx.get(DOCUMENT) as Document;
        roots[0].dispatchEvent(new (doc.defaultView as any).MouseEvent('mouseenter'));
        expect(formatViolations(auditA11y(roots[0], doc))).toEqual('');
    }

    @Test('opens on hover/focus and links the tooltip through aria-describedby')
    async opensAndLinks() {
        const { roots } = await this.mount();
        const root = roots[0];
        const doc = this.ctx.get(DOCUMENT) as Document;

        expect(root.getAttribute('tabindex')).toEqual('0');
        expect(root.querySelector('.ui-tooltip-popup')).toBeFalsy();
        expect(root.getAttribute('aria-describedby')).toEqual('');
        expect(root.textContent).toContain('Save');
        expect(readFileSync(join(__dirname, '../tooltip/src/tooltip.scss'), 'utf8')).toContain('.ui-tooltip');

        root.dispatchEvent(new (doc.defaultView as any).MouseEvent('mouseenter'));
        let popup = root.querySelector('.ui-tooltip-popup') as HTMLElement;
        expect(popup).toBeTruthy();
        expect(popup.getAttribute('role')).toEqual('tooltip');
        expect(root.getAttribute('aria-describedby')).toEqual(popup.id);
        expect(popup.textContent).toEqual('Saves the file');
        expect(popup.className).toContain('is-bottom');

        root.dispatchEvent(new (doc.defaultView as any).MouseEvent('mouseleave'));
        expect(root.querySelector('.ui-tooltip-popup')).toBeFalsy();
        expect(root.getAttribute('aria-describedby')).toEqual('');

        root.dispatchEvent(new (doc.defaultView as any).FocusEvent('focus'));
        popup = root.querySelector('.ui-tooltip-popup') as HTMLElement;
        expect(popup).toBeTruthy();
        root.dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(root.querySelector('.ui-tooltip-popup')).toBeFalsy();
    }

    @Test('honors hover intent delays and closes immediately on Escape')
    async delayedHover() {
        const { roots } = await this.mount();
        const root = roots[2];
        const doc = this.ctx.get(DOCUMENT) as Document;
        const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
        // Timer-delayed intent is bounded by the requested delay, but a busy
        // suite can starve the macrotask; poll to the bound instead of assuming
        // a fixed 40 ms wall clock.
        const waitFor = async (predicate: () => boolean, timeout = 500) => {
            const started = Date.now();
            while (!predicate() && Date.now() - started < timeout) {
                await wait(10);
            }
            return predicate();
        };

        root.dispatchEvent(new (doc.defaultView as any).MouseEvent('mouseenter'));
        expect(root.querySelector('.ui-tooltip-popup')).toBeFalsy();
        expect(await waitFor(() => !!root.querySelector('.ui-tooltip-popup'))).toEqual(true);
        const popup = root.querySelector('.ui-tooltip-popup') as HTMLElement;
        expect(popup).toBeTruthy();

        root.dispatchEvent(new (doc.defaultView as any).MouseEvent('mouseleave'));
        expect(root.querySelector('.ui-tooltip-popup')).toBeTruthy();
        expect(await waitFor(() => !root.querySelector('.ui-tooltip-popup'))).toEqual(true);

        root.dispatchEvent(new (doc.defaultView as any).MouseEvent('mouseenter'));
        expect(await waitFor(() => !!root.querySelector('.ui-tooltip-popup'))).toEqual(true);
        root.dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(root.querySelector('.ui-tooltip-popup')).toBeFalsy();

        root.dispatchEvent(new (doc.defaultView as any).MouseEvent('mouseenter'));
        root.dispatchEvent(new (doc.defaultView as any).MouseEvent('mouseleave'));
        expect(await waitFor(() => !root.querySelector('.ui-tooltip-popup'))).toEqual(true);
    }

    @Test('flips the popup away from the viewport edge unless disabled')
    async flipsAtEdges() {
        const { roots, components } = await this.mount();
        const root = roots[0];
        const tip = components[0].instance;
        const doc = this.ctx.get(DOCUMENT) as Document;
        const win = doc.defaultView as any;
        Object.defineProperty(win, 'innerHeight', { value: 200, configurable: true });
        Object.defineProperty(win, 'innerWidth', { value: 200, configurable: true });
        (root as any).getBoundingClientRect = () => ({
            left: 20, top: 150, right: 40, bottom: 180, width: 20, height: 30
        });

        root.dispatchEvent(new (win as any).MouseEvent('mouseenter'));
        await Promise.resolve();
        const popup = root.querySelector('.ui-tooltip-popup') as HTMLElement;
        expect(popup).toBeTruthy();
        (popup as any).getBoundingClientRect = () => ({
            left: 0, top: 0, right: 50, bottom: 20, width: 50, height: 20
        });
        (tip as any).resolvePlacement();
        await Promise.resolve();
        expect(popup.className).toContain('is-top');
        expect(popup.style.getPropertyValue('--ui-overlay-shift-x')).toEqual('1px');

        tip.flip = false;
        (tip as any).resolvePlacement();
        await Promise.resolve();
        expect(popup.className).toContain('is-bottom');
    }

    @Test('portal mode positions the popup against the viewport')
    async portals() {
        const { roots, components } = await this.mount();
        const root = roots[0];
        const tip = components[0].instance;
        const doc = this.ctx.get(DOCUMENT) as Document;
        const win = doc.defaultView as any;
        Object.defineProperty(win, 'innerWidth', { value: 300, configurable: true });
        Object.defineProperty(win, 'innerHeight', { value: 200, configurable: true });
        tip.portal = true;
        (root as any).getBoundingClientRect = () => ({ left: 140, top: 100, right: 160, bottom: 120, width: 20, height: 20 });
        root.dispatchEvent(new (win as any).MouseEvent('mouseenter'));
        await Promise.resolve();
        const popup = root.querySelector('.ui-tooltip-popup') as HTMLElement;
        (popup as any).getBoundingClientRect = () => ({ left: 0, top: 0, right: 80, bottom: 20, width: 80, height: 20 });
        (tip as any).resolvePlacement();
        await Promise.resolve();
        expect(popup.style.position).toEqual('fixed');
        expect(popup.style.transform).toEqual('none');
        expect(Number.parseFloat(popup.style.left)).toBeGreaterThan(0);
    }

    @Test('disabled tooltips stay closed and out of the tab order')
    async disabled() {
        const { roots } = await this.mount();
        const root = roots[1];
        const doc = this.ctx.get(DOCUMENT) as Document;

        expect(root.getAttribute('tabindex')).toEqual('-1');
        root.dispatchEvent(new (doc.defaultView as any).MouseEvent('mouseenter'));
        root.dispatchEvent(new (doc.defaultView as any).FocusEvent('focus'));
        expect(root.querySelector('.ui-tooltip-popup')).toBeFalsy();
        expect(root.getAttribute('aria-describedby')).toEqual('');
    }
}
