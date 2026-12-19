import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { SplitterComponent, SplitterModule } from '../splitter';

@Component({
    selector: 'splitter-host',
    imports: [SplitterComponent],
    template: `
    <ui-splitter value="200" :min="100" :max="400" @resizeAction="onResize"
        @resizeStartAction="onStart" @resizeEndAction="onEnd"></ui-splitter>
    <ui-splitter direction="vertical" value="300" :min="100" :max="500" @resizeAction="onVertical"></ui-splitter>
    <ui-splitter value="200" disabled @resizeAction="onDisabled"></ui-splitter>
    <ui-splitter pane="end" value="200" :min="100" :max="400" :step="10" @resizeAction="onPaneEnd"></ui-splitter>
    <ui-splitter direction="vertical" pane="end" value="300" :min="100" :max="500" :step="10" @resizeAction="onVerticalEnd"></ui-splitter>
    <ui-splitter collapsible :collapsedSize="0" value="220" :min="100" :max="400"
        @resizeAction="onCollapseResize" @collapseAction="onCollapse" @resizeEndAction="onCollapseEnd"></ui-splitter>
    <ui-splitter resetValue="180" value="220" :min="100" :max="400" @resizeAction="onReset"></ui-splitter>`
})
class SplitterHostComponent {
    widths: number[] = [];
    heights: number[] = [];
    disabled: number[] = [];
    endWidths: number[] = [];
    verticalEndWidths: number[] = [];
    collapseResize: number[] = [];
    collapseChanges: boolean[] = [];
    collapseEnds = 0;
    resetWidths: number[] = [];
    starts = 0;
    ends = 0;
    onResize = (value: number) => { this.widths.push(value); };
    onVertical = (value: number) => { this.heights.push(value); };
    onDisabled = (value: number) => { this.disabled.push(value); };
    onPaneEnd = (value: number) => { this.endWidths.push(value); };
    onVerticalEnd = (value: number) => { this.verticalEndWidths.push(value); };
    onCollapseResize = (value: number) => { this.collapseResize.push(value); };
    onCollapse = (collapsed: boolean) => { this.collapseChanges.push(collapsed); };
    onCollapseEnd = () => { this.collapseEnds += 1; };
    onReset = (value: number) => { this.resetWidths.push(value); };
    onStart = () => { this.starts += 1; };
    onEnd = () => { this.ends += 1; };
}

@Suite('common splitter')
export class SplitterTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(SplitterHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, SplitterModule],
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
        host: SplitterHostComponent;
        roots: HTMLElement[];
        components: SplitterComponent[];
        doc: Document;
    }> {
        const ref = this.ctx.get(ComponentFactory).create(SplitterHostComponent, { injector: this.ctx }) as ComponentRef<SplitterHostComponent>;
        await ref.render();
        await Promise.resolve();
        const refs = ref.hostView.queryAll(SplitterComponent) as ComponentRef<SplitterComponent>[];
        return {
            host: ref.instance as SplitterHostComponent,
            roots: refs.map(item => item.hostView.rootNodes.find(node => (node as HTMLElement).nodeType === 1) as HTMLElement),
            components: refs.map(item => item.instance),
            doc: this.ctx.get(DOCUMENT) as Document
        };
    }

    @Test('drags horizontally, reports start/end and clamps to bounds')
    async drags() {
        const { host, roots, doc } = await this.mount();
        const root = roots[0];
        const view = doc.defaultView as any;
        expect(root.getAttribute('role')).toEqual('separator');
        expect(root.getAttribute('aria-orientation')).toEqual('vertical');
        expect(root.getAttribute('aria-valuenow')).toEqual('200');

        root.dispatchEvent(new view.MouseEvent('pointerdown', { clientX: 100, bubbles: true }));
        doc.dispatchEvent(new view.MouseEvent('pointermove', { clientX: 160, bubbles: true }));
        expect(host.widths).toEqual([260]);
        expect(host.starts).toEqual(1);
        doc.dispatchEvent(new view.MouseEvent('pointerup', { bubbles: true }));
        expect(host.ends).toEqual(1);
        doc.dispatchEvent(new view.MouseEvent('pointermove', { clientX: 200, bubbles: true }));
        expect(host.widths).toEqual([260]);

        root.dispatchEvent(new view.MouseEvent('pointerdown', { clientX: 0, bubbles: true }));
        doc.dispatchEvent(new view.MouseEvent('pointermove', { clientX: 900, bubbles: true }));
        expect(host.widths).toEqual([260, 400]);
        doc.dispatchEvent(new view.MouseEvent('pointerup', { bubbles: true }));
    }

    @Test('coalesces pointer moves to one animation frame and flushes on release')
    async coalescesDragFrames() {
        const { host, roots, doc } = await this.mount();
        const root = roots[0];
        const view = doc.defaultView as any;
        const frames: Array<() => void> = [];
        const previousFrame = view.requestAnimationFrame;
        const previousCancel = view.cancelAnimationFrame;
        view.requestAnimationFrame = (fn: () => void) => { frames.push(fn); return frames.length; };
        view.cancelAnimationFrame = () => undefined;
        try {
            root.dispatchEvent(new view.MouseEvent('pointerdown', { clientX: 100, bubbles: true }));
            expect(root.classList.contains('is-dragging')).toEqual(true);
            doc.dispatchEvent(new view.MouseEvent('pointermove', { clientX: 120, bubbles: true }));
            doc.dispatchEvent(new view.MouseEvent('pointermove', { clientX: 160, bubbles: true }));
            expect(frames.length).toEqual(1);
            expect(host.widths).toEqual([]);
            frames.shift()!();
            expect(host.widths).toEqual([260]);
            doc.dispatchEvent(new view.MouseEvent('pointermove', { clientX: 180, bubbles: true }));
            expect(frames.length).toEqual(1);
            doc.dispatchEvent(new view.MouseEvent('pointerup', { bubbles: true }));
            expect(host.widths).toEqual([260, 280]);
            expect(host.ends).toEqual(1);
            expect(root.classList.contains('is-dragging')).toEqual(false);
            expect(doc.documentElement.classList.contains('ui-splitter-dragging')).toEqual(false);
        } finally {
            view.requestAnimationFrame = previousFrame;
            view.cancelAnimationFrame = previousCancel;
        }
    }

    @Test('keeps coalesced pointer events raw when reading pointer position')
    async rawCoalescedPointer() {
        const { host, roots, doc } = await this.mount();
        const root = roots[0];
        const view = doc.defaultView as any;
        const frames: Array<() => void> = [];
        const previousFrame = view.requestAnimationFrame;
        const previousCancel = view.cancelAnimationFrame;
        view.requestAnimationFrame = (fn: () => void) => { frames.push(fn); return frames.length; };
        view.cancelAnimationFrame = () => undefined;
        try {
            root.dispatchEvent(new view.MouseEvent('pointerdown', { clientX: 100, bubbles: true }));
            const move = new view.MouseEvent('pointermove', { clientX: 160, bubbles: true });
            Object.defineProperty(move, 'clientX', {
                configurable: true,
                get(this: any) {
                    if (this !== move) {
                        throw new TypeError('Illegal invocation');
                    }
                    return 160;
                }
            });
            doc.dispatchEvent(move);
            expect(frames.length).toEqual(1);
            frames.shift()!();
            expect(host.widths).toEqual([260]);
            doc.dispatchEvent(new view.MouseEvent('pointerup', { bubbles: true }));
            expect(host.ends).toEqual(1);
        } finally {
            view.requestAnimationFrame = previousFrame;
            view.cancelAnimationFrame = previousCancel;
        }
    }

    @Test('supports keyboard resizing and vertical drags')
    async keyboard() {
        const { host, roots, doc } = await this.mount();
        const view = doc.defaultView as any;
        const horizontal = roots[0];
        horizontal.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        horizontal.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
        horizontal.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
        horizontal.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'End', bubbles: true }));
        expect(host.widths).toEqual([210, 250, 100, 400]);
        // Keyboard steps are committed changes, so hosts can persist them.
        expect(host.ends).toEqual(4);

        const vertical = roots[1];
        expect(vertical.getAttribute('aria-orientation')).toEqual('horizontal');
        vertical.dispatchEvent(new view.MouseEvent('pointerdown', { clientY: 10, bubbles: true }));
        doc.dispatchEvent(new view.MouseEvent('pointermove', { clientY: 60, bubbles: true }));
        expect(host.heights).toEqual([350]);
        doc.dispatchEvent(new view.MouseEvent('pointerup', { bubbles: true }));
    }

    @Test('disabled handles are skipped')
    async disabled() {
        const { host, roots, doc } = await this.mount();
        const view = doc.defaultView as any;
        const root = roots[2];
        expect(root.getAttribute('tabindex')).toEqual('-1');
        root.dispatchEvent(new view.MouseEvent('pointerdown', { clientX: 0, bubbles: true }));
        doc.dispatchEvent(new view.MouseEvent('pointermove', { clientX: 100, bubbles: true }));
        root.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        expect(host.disabled).toEqual([]);
    }

    @Test('pane="end" grows on drag left/up and uses physical keyboard direction')
    async paneEnd() {
        const { host, roots, doc } = await this.mount();
        const view = doc.defaultView as any;
        const root = roots[3];
        root.dispatchEvent(new view.MouseEvent('pointerdown', { clientX: 100, bubbles: true }));
        doc.dispatchEvent(new view.MouseEvent('pointermove', { clientX: 40, bubbles: true }));
        expect(host.endWidths).toEqual([260]);
        doc.dispatchEvent(new view.MouseEvent('pointerup', { bubbles: true }));
        root.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
        root.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        expect(host.endWidths).toEqual([260, 270, 260]);
        const vertical = roots[4];
        vertical.dispatchEvent(new view.MouseEvent('pointerdown', { clientY: 100, bubbles: true }));
        doc.dispatchEvent(new view.MouseEvent('pointermove', { clientY: 40, bubbles: true }));
        expect(host.verticalEndWidths).toEqual([360]);
        doc.dispatchEvent(new view.MouseEvent('pointerup', { bubbles: true }));
        vertical.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
        vertical.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        expect(host.verticalEndWidths).toEqual([360, 370, 360]);
    }

    @Test('pointer capture tracks the active pointer and ignores secondary pointers')
    async pointerCapture() {
        const { host, roots, doc } = await this.mount();
        const view = doc.defaultView as any;
        const root = roots[0];
        const captured: number[] = [];
        const released: number[] = [];
        (root as any).setPointerCapture = (id: number) => { captured.push(id); };
        (root as any).releasePointerCapture = (id: number) => { released.push(id); };
        const pointerDown = new view.MouseEvent('pointerdown', { clientX: 100, bubbles: true });
        Object.defineProperty(pointerDown, 'pointerId', { value: 7 });
        root.dispatchEvent(pointerDown);
        expect(captured).toEqual([7]);
        const otherMove = new view.MouseEvent('pointermove', { clientX: 260, bubbles: true });
        Object.defineProperty(otherMove, 'pointerId', { value: 8 });
        doc.dispatchEvent(otherMove);
        // No rAF in JSDOM: an accepted move flushes synchronously; the other pointer is ignored.
        expect(host.widths).toEqual([]);
        const move = new view.MouseEvent('pointermove', { clientX: 140, bubbles: true });
        Object.defineProperty(move, 'pointerId', { value: 7 });
        doc.dispatchEvent(move);
        expect(host.widths).toEqual([240]);
        const otherUp = new view.MouseEvent('pointerup', { bubbles: true });
        Object.defineProperty(otherUp, 'pointerId', { value: 8 });
        doc.dispatchEvent(otherUp);
        expect(host.ends).toEqual(0);
        const up = new view.MouseEvent('pointerup', { bubbles: true });
        Object.defineProperty(up, 'pointerId', { value: 7 });
        doc.dispatchEvent(up);
        expect(released).toEqual([7]);
        expect(host.ends).toEqual(1);
    }

    @Test('double-click toggles collapse and reset without breaking ARIA bounds')
    async collapseAndReset() {
        const { host, roots, doc } = await this.mount();
        const view = doc.defaultView as any;
        const collapsible = roots[5];
        collapsible.dispatchEvent(new view.MouseEvent('dblclick', { bubbles: true }));
        expect(host.collapseChanges).toEqual([true]);
        expect(host.collapseResize).toEqual([0]);
        expect(collapsible.getAttribute('aria-valuenow')).toEqual('0');
        expect(collapsible.getAttribute('aria-valuemin')).toEqual('0');
        collapsible.dispatchEvent(new view.MouseEvent('dblclick', { bubbles: true }));
        expect(host.collapseChanges).toEqual([true, false]);
        expect(host.collapseResize).toEqual([0, 220]);
        expect(collapsible.getAttribute('aria-valuenow')).toEqual('220');
        expect(host.collapseEnds).toEqual(2);
        const reset = roots[6];
        reset.dispatchEvent(new view.MouseEvent('dblclick', { bubbles: true }));
        expect(host.resetWidths).toEqual([180]);
    }

}
