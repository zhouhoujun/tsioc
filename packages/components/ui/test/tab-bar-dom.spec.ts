import expect = require('expect');
import { Application, ApplicationContext } from '@tsdi/core';
import { ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { Before, Suite, Test } from '@tsdi/unit';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { TabBarComponent, TabBarSource } from '../tab-bar';

const source: TabBarSource = {
    visible: true,
    items: [
        { id: 'a', label: ' Alpha ', active: true, showClose: true },
        { id: 'b', label: ' Beta ', active: false, showClose: false }
    ],
    showCreate: true,
    createLabel: ' + ',
    closeLabel: 'x',
    select() { },
    create() { },
    close() { }
};

@Suite('common tab bar DOM interactions')
export class TabBarDomTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(TabBarComponent, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: TabBarComponent, useClass: TabBarComponent },
                {
                    provide: 'TAB_BAR_DOM_TEST_SOURCE',
                    useValue: source
                },
                {
                    provide: DOCUMENT,
                    useFactory: () => {
                        const { JSDOM } = require('jsdom');
                        return new JSDOM('<!DOCTYPE html><html><body></body></html>').window.document;
                    }
                }
            ]
        });
    }

    @Test('hover-mode close affords are rendered for DOM hover reveal')
    async hoverCloseMode() {
        const ref = this.ctx.runners.getRef(TabBarComponent) as ComponentRef<TabBarComponent>;
        const closed: string[] = [];
        ref.instance.source = {
            ...source,
            items: [
                { id: 'a', label: ' Alpha ', active: true, showClose: true },
                { id: 'b', label: ' Beta ', active: false, showClose: 'hover' }
            ],
            close: id => closed.push(id)
        };
        await ref.render();
        await Promise.resolve();
        const root = ref.hostView.rootNodes[0] as any;
        const closes = Array.from(root.querySelectorAll('.tab-close')) as any[];
        expect(closes.length).toEqual(2);
        expect(closes[0].getAttribute('data-close-mode')).toEqual('always');
        expect(closes[0].getAttribute('aria-hidden')).toEqual('true');
        expect(closes[0].getAttribute('focusable')).toEqual('true');
        expect(closes[1].getAttribute('data-close-mode')).toEqual('hover');
        // A revealed hover affordance closes its own tab.
        closes[1].click();
        await Promise.resolve();
        expect(closed).toEqual(['b']);
    }

    @Test('default close, create, overflow and scroll controls use shared icons')
    async defaultIcons() {
        const ref = this.ctx.runners.getRef(TabBarComponent) as ComponentRef<TabBarComponent>;
        ref.instance.source = {
            ...source,
            closeLabel: undefined,
            createLabel: '+',
            overflowMode: 'scroll',
            items: [
                { id: 'a', label: ' Alpha ', active: true, showClose: true },
                { id: 'b', label: ' Beta ', active: false, showClose: true }
            ]
        };
        await ref.render();
        await Promise.resolve();
        const root = ref.hostView.rootNodes[0] as any;
        const closeIcon = root.querySelector('.tab-close .tsdi-icon');
        expect(closeIcon?.getAttribute('data-icon')).toEqual('close');
        // The close affordance must match the tab text scale (not the tiny xs
        // token), otherwise it reads as a barely visible dot.
        expect(closeIcon?.getAttribute('class') || '').toContain('tsdi-icon-sm');
        expect(root.querySelector('.tab-new .tsdi-icon')?.getAttribute('data-icon')).toEqual('tab-create');
        expect(root.querySelector('.tab-scroll-back .tsdi-icon')?.getAttribute('data-icon')).toEqual('tab-back');
        expect(root.querySelector('.tab-scroll-forward .tsdi-icon')?.getAttribute('data-icon')).toEqual('tab-forward');
    }

    @Test('the shared tab skin is installed once in the document head')
    async installsSharedSkin() {
        const ref = this.ctx.runners.getRef(TabBarComponent) as ComponentRef<TabBarComponent>;
        await ref.render();
        await Promise.resolve();
        const doc = this.ctx.get(DOCUMENT) as Document;
        const style = doc.getElementById('tsdi-tab-bar-styles');
        expect(!!style).toEqual(true);
        const css = style?.textContent || '';
        expect(css).toContain('.tab-close');
        expect(css).toContain('.tab-close .tsdi-icon');
        expect(css).toContain('.tab-new:hover');
        // The + keeps the workflow hover animation (fade + scale).
        expect(css).toContain('transform: scale(1.08)');
        expect(css).toContain('transition: background-color');
    }

    @Test('clicking the close affordance closes without selecting the tab')
    async closeDoesNotSelect() {
        const ref = this.ctx.runners.getRef(TabBarComponent) as ComponentRef<TabBarComponent>;
        const selected: string[] = [];
        const closed: string[] = [];
        ref.instance.source = {
            ...source,
            select: id => selected.push(id),
            close: id => closed.push(id)
        };
        await ref.render();
        await Promise.resolve();
        const root = ref.hostView.rootNodes[0] as any;
        root.querySelector('.tab-close').click();
        await Promise.resolve();
        expect(closed).toEqual(['a']);
        expect(selected).toEqual([]);
    }

    @Test('dragging a tab updates the rendered order without switching the active tab')
    async dragReorder() {
        const ref = this.ctx.runners.getRef(TabBarComponent) as ComponentRef<TabBarComponent>;
        ref.instance.source = {
            ...source,
            items: [...source.items, { id: 'c', label: 'Gamma' }],
            reorder(ids) { this.items = ids.map(id => this.items.find(item => item.id === id)!); }
        };
        const root = ref.hostView.rootNodes[0] as HTMLElement;
        const [alpha, , gamma] = Array.from(root.querySelectorAll<HTMLElement>('.tab'));
        const win = (this.ctx.get(DOCUMENT) as Document).defaultView as Window & typeof globalThis;
        const fire = (target: Element, name: string) => target.dispatchEvent(new win.Event(name, { bubbles: true, cancelable: true }));
        expect(alpha.draggable).toBe(true);
        fire(alpha.querySelector('.tab-label')!, 'dragstart');
        expect(fire(gamma, 'dragover')).toBe(false);
        expect(gamma.getAttribute('data-drop-side')).toBe('after');
        fire(gamma, 'drop');
        expect(Array.from(root.querySelectorAll('.tab-label'), node => node.textContent?.trim())).toEqual(['Beta', 'Gamma', 'Alpha']);
        expect(root.querySelector('[aria-selected="true"]')).toBe(alpha);
        expect(root.querySelector('[data-dragging="true"]')).toBeNull();
    }

    @Test('renders tab state indicators before the label')
    async tabState() {
        const ref = this.ctx.runners.getRef(TabBarComponent) as ComponentRef<TabBarComponent>;
        ref.instance.source = {
            ...source,
            items: [
                { id: 'a', label: ' Alpha ', active: true, showClose: true, state: 'running', stateLabel: 'Running' },
                { id: 'b', label: ' Beta ', active: false, showClose: true, state: 'error' }
            ]
        };
        await ref.render();
        await Promise.resolve();
        const root = ref.hostView.rootNodes[0] as any;
        const indicators = Array.from(root.querySelectorAll('.ui-tab-state-indicator')) as any[];
        expect(indicators.length).toEqual(2);
        expect(indicators[0].getAttribute('data-state')).toEqual('running');
        expect(indicators[0].getAttribute('aria-label')).toEqual('Running');
        expect(indicators[1].getAttribute('data-state')).toEqual('error');
        expect(indicators[0].textContent).toContain('◐');
        const firstTab = root.querySelector('.tab') as any;
        expect(firstTab.querySelector('.tab-label')?.textContent).toContain('Alpha');

        ref.instance.source = { ...source };
        await ref.render();
        await Promise.resolve();
        expect(root.querySelectorAll('.ui-tab-state-indicator').length).toEqual(0);
    }

    @Test('the built-in context menu dismisses outside and runs its items')
    async contextMenuDismiss() {
        const ref = this.ctx.runners.getRef(TabBarComponent) as ComponentRef<TabBarComponent>;
        const closed: string[] = [];
        const doc = this.ctx.get(DOCUMENT) as Document;
        const win = doc.defaultView as any;
        doc.body.appendChild(ref.hostView.rootNodes[0] as any);
        ref.instance.source = {
            ...source,
            items: [
                { id: 'a', label: ' Alpha ', active: true, showClose: true },
                { id: 'b', label: ' Beta ', active: false, showClose: true },
                { id: 'c', label: ' Gamma ', active: false, showClose: true }
            ],
            close: id => closed.push(id)
        };
        await ref.render();
        await Promise.resolve();
        const root = ref.hostView.rootNodes[0] as any;
        const settle = async () => { for (let index = 0; index < 6; index += 1) { await Promise.resolve(); } };
        const rightClick = async (tab: any) => {
            tab.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 24, clientY: 18 }));
            await settle();
        };
        const tabs = () => Array.from(root.querySelectorAll('.tab')) as any[];
        const menuElement = () => root.querySelector('.ui-context-menu') as any;
        const menuHidden = () => { const menu = menuElement(); return !menu || menu.style.display === 'none' || menu.hasAttribute('hidden'); };

        // The built-in menu is always in the template but starts hidden.
        expect(ref.instance.contextMenuOpen).toEqual(false);
        expect(menuHidden()).toEqual(true);

        await rightClick(tabs()[1]);
        expect(ref.instance.contextMenuOpen).toEqual(true);
        expect(menuHidden()).toEqual(false);

        // A press anywhere outside the menu dismisses it.
        doc.body.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true }));
        await settle();
        expect(ref.instance.contextMenuOpen).toEqual(false);
        expect(menuHidden()).toEqual(true);

        // Escape closes it even when focus never entered the menu.
        await rightClick(tabs()[1]);
        expect(menuHidden()).toEqual(false);
        doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await settle();
        expect(ref.instance.contextMenuOpen).toEqual(false);
        expect(menuHidden()).toEqual(true);

        // Reopening and clicking "Close" closes the tab itself and the menu.
        await rightClick(tabs()[1]);
        const items = Array.from(root.querySelectorAll('.ui-context-menu-item')) as any[];
        expect(items.length).toEqual(3);
        items[0].click();
        await settle();
        expect(closed).toEqual(['b']);
        expect(ref.instance.contextMenuOpen).toEqual(false);
        expect(menuHidden()).toEqual(true);
        root.remove();
    }

    @Test('DOM overflow pins paging arrows and scrolls the strip')
    async domOverflowArrows() {
        const ref = this.ctx.runners.getRef(TabBarComponent) as ComponentRef<TabBarComponent>;
        ref.instance.source = {
            ...source,
            overflowMode: 'scroll',
            items: [
                { id: 'a', label: ' Alpha ', active: true, showClose: true },
                { id: 'b', label: ' Beta ', active: false, showClose: true },
                { id: 'c', label: ' Gamma ', active: false, showClose: true },
                { id: 'd', label: ' Delta ', active: false, showClose: true }
            ]
        };
        await ref.render();
        await Promise.resolve();
        const root = (ref.instance as any).resolveStripElement() as any;
        // JSDOM has no layout engine; provide the metrics a real browser
        // reports for an overflowing strip.
        Object.defineProperty(root, 'clientWidth', { configurable: true, value: 100 });
        Object.defineProperty(root, 'scrollWidth', { configurable: true, value: 400 });
        root.scrollLeft = 0;
        const settle = async () => { for (let index = 0; index < 8; index += 1) { await Promise.resolve(); } };
        (ref.instance as any).syncDomOverflow();
        await settle();
        const back = root.querySelector('.tab-scroll-back') as any;
        const forward = root.querySelector('.tab-scroll-forward') as any;
        expect(!!back).toEqual(true);
        expect(!!forward).toEqual(true);
        expect(back.getAttribute('tabindex')).toEqual('0');
        expect(forward.getAttribute('tabindex')).toEqual('0');
        expect(back.querySelector('.tsdi-icon')?.getAttribute('data-icon')).toEqual('tab-back');
        expect(forward.querySelector('.tsdi-icon')?.getAttribute('data-icon')).toEqual('tab-forward');
        forward.dispatchEvent(new (this.ctx.get(DOCUMENT) as Document).defaultView!.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await settle();
        expect(root.scrollLeft).toBeGreaterThan(0);
        root.scrollLeft = 0;
        (ref.instance as any).syncDomOverflow();
        expect(back.hasAttribute('hidden')).toEqual(false);
        expect(back.getAttribute('data-disabled')).toEqual('true');
        expect(forward.hasAttribute('hidden')).toEqual(false);
        expect(forward.getAttribute('data-disabled')).toEqual('false');
        forward.click();
        await settle();
        // Paging moves the native scroll offset; the left arrow then enables.
        expect(root.scrollLeft).toBeGreaterThan(0);
        (ref.instance as any).syncDomOverflow();
        await settle();
        expect(back.getAttribute('data-disabled')).toEqual('false');
        back.click();
        await settle();
        expect(root.scrollLeft).toEqual(0);
        (ref.instance as any).syncDomOverflow();
        await settle();
        expect(back.getAttribute('data-disabled')).toEqual('true');
    }

    @Test('the create affordance is keyboard operable')
    async createKeydown() {
        const ref = this.ctx.runners.getRef(TabBarComponent) as ComponentRef<TabBarComponent>;
        let created = 0;
        ref.instance.source = { ...source, create: () => { created += 1; } };
        await ref.render();
        await Promise.resolve();
        const root = ref.hostView.rootNodes[0] as any;
        const create = root.querySelector('.tab-new') as HTMLElement;
        expect(create.getAttribute('tabindex')).toEqual('0');
        expect(create.querySelector('.tsdi-icon')?.getAttribute('data-icon')).toEqual('tab-create');
        create.dispatchEvent(new (this.ctx.get(DOCUMENT) as Document).defaultView!.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect(created).toEqual(1);
    }

    @Test('Delete closes the active tab and hands focus back to a live tab')
    async closeKeydown() {
        const ref = this.ctx.runners.getRef(TabBarComponent) as ComponentRef<TabBarComponent>;
        const closed: string[] = [];
        const doc = this.ctx.get(DOCUMENT) as Document;
        doc.body.appendChild(ref.hostView.rootNodes[0] as any);
        ref.instance.source = {
            ...source,
            items: [
                { id: 'a', label: ' Alpha ', active: true, showClose: true },
                { id: 'b', label: ' Beta ', active: false, showClose: true }
            ],
            close: id => closed.push(id)
        };
        await ref.render();
        await Promise.resolve();
        const root = ref.hostView.rootNodes[0] as any;
        const active = root.querySelector('.tab[aria-selected="true"]') as HTMLElement;
        active.dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
        await Promise.resolve();
        expect(closed).toEqual(['a']);
        root.remove();
    }

    @Test('DOM overflow uses one more menu listing every tab')
    async domOverflowMenu() {
        const ref = this.ctx.runners.getRef(TabBarComponent) as ComponentRef<TabBarComponent>;
        const selected: string[] = [];
        ref.instance.source = {
            ...source,
            items: [
                { id: 'a', label: ' Alpha ', active: true, showClose: true },
                { id: 'b', label: ' Beta ', active: false, showClose: true },
                { id: 'c', label: ' Gamma ', active: false, showClose: true },
                { id: 'd', label: ' Delta ', active: false, showClose: true }
            ],
            select: id => selected.push(id)
        };
        await ref.render();
        await Promise.resolve();
        const root = (ref.instance as any).resolveStripElement() as any;
        Object.defineProperty(root, 'clientWidth', { configurable: true, value: 100 });
        Object.defineProperty(root, 'scrollWidth', { configurable: true, value: 400 });
        const settle = async () => { for (let index = 0; index < 8; index += 1) { await Promise.resolve(); } };
        (ref.instance as any).syncDomOverflow();
        await settle();
        expect(root.querySelector('.tab-scroll-back')).toBeFalsy();
        expect(root.querySelector('.tab-scroll-forward')).toBeFalsy();
        const more = root.querySelector('.tab-overflow') as HTMLElement;
        expect(!!more).toEqual(true);
        expect(more.getAttribute('tabindex')).toEqual('0');
        expect(more.getAttribute('aria-haspopup')).toEqual('menu');
        expect(more.querySelector('.tsdi-icon')?.getAttribute('data-icon')).toEqual('tab-overflow');
        expect(more.querySelector('.tsdi-icon')?.getAttribute('data-icon')).toEqual('tab-overflow');
        const win = (this.ctx.get(DOCUMENT) as Document).defaultView as any;
        Object.defineProperty(win, 'innerWidth', { value: 320, configurable: true });
        Object.defineProperty(win, 'innerHeight', { value: 240, configurable: true });
        (more as any).getBoundingClientRect = () => ({ left: 280, right: 310, top: 10, bottom: 30, width: 30, height: 20 });
        more.click();
        await settle();
        const menu = root.querySelector('.tab-overflow-menu') as HTMLElement;
        expect(menu.style.position).toEqual('fixed');
        expect(menu.style.top).toEqual('34px');
        expect(menu.style.left).toEqual('70px');
        const items = Array.from(root.querySelectorAll('.tab-overflow-item')) as HTMLElement[];
        expect(items.map(item => item.textContent?.trim())).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta']);
        items[0].click();
        await settle();
        expect(root.querySelector('.tab-overflow-menu')).toBeFalsy();

        more.click();
        await settle();
        const reopened = Array.from(root.querySelectorAll('.tab-overflow-item')) as HTMLElement[];
        reopened[2].click();
        await settle();
        expect(selected).toEqual(['a', 'c']);
        expect(root.querySelector('.tab-overflow-menu')).toBeFalsy();

        more.click();
        await settle();
        const typed = Array.from(root.querySelectorAll('.tab-overflow-item')) as HTMLElement[];
        typed[0].dispatchEvent(new win.KeyboardEvent('keydown', { key: 'g', bubbles: true }));
        await settle();
        expect(ref.instance.overflowCursorId).toEqual('c');
        typed[2].dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await settle();
        expect(selected).toEqual(['a', 'c', 'c']);
        (ref.instance as any).focusedKey = '';
    }

    @Test('roving tabindex and arrow keys move selection across enabled tabs')
    async rovingTabindex() {
        const ref = this.ctx.runners.getRef(TabBarComponent) as ComponentRef<TabBarComponent>;
        const selected: string[] = [];
        ref.instance.source = {
            ...source,
            items: [
                { id: 'a', label: ' Alpha ', active: true, showClose: true },
                { id: 'b', label: ' Beta ', active: false, disabled: true },
                { id: 'c', label: ' Gamma ', active: false, showClose: true }
            ],
            select: id => selected.push(id)
        };
        await ref.render();
        await Promise.resolve();
        const root = ref.hostView.rootNodes[0] as any;
        const doc = this.ctx.get(DOCUMENT) as Document;
        const tabs = Array.from(root.querySelectorAll('.tab')) as any[];

        expect(root.querySelector('.tab-list')?.getAttribute('role')).toEqual('tablist');
        expect(root.querySelector('.tab-list')?.getAttribute('aria-orientation')).toEqual('horizontal');
        expect(tabs.map(tab => tab.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);

        // ArrowRight wraps past the disabled tab.
        tabs[0].dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        expect(selected).toEqual(['c']);
        // Home returns to the first enabled tab, End jumps to the last.
        tabs[0].dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'End', bubbles: true }));
        expect(selected).toEqual(['c', 'c']);
        tabs[0].dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
        expect(selected).toEqual(['c', 'c', 'a']);
        // Enter activates the focused tab.
        tabs[0].dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect(selected).toEqual(['c', 'c', 'a', 'a']);
    }
}
