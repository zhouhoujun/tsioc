import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { ResizeHandleComponent, ResizeHandleModule } from '../resize-handle';

@Component({
    selector: 'resize-handle-host',
    imports: [ResizeHandleComponent],
    template: `
    <ui-resize-handle value="200" :min="100" :max="400" @resizeAction="onResize"
        @resizeStartAction="onStart" @resizeEndAction="onEnd"></ui-resize-handle>
    <ui-resize-handle direction="vertical" value="300" :min="100" :max="500" @resizeAction="onVertical"></ui-resize-handle>
    <ui-resize-handle value="200" disabled @resizeAction="onDisabled"></ui-resize-handle>`
})
class ResizeHandleHostComponent {
    widths: number[] = [];
    heights: number[] = [];
    disabled: number[] = [];
    starts = 0;
    ends = 0;
    onResize = (value: number) => { this.widths.push(value); };
    onVertical = (value: number) => { this.heights.push(value); };
    onDisabled = (value: number) => { this.disabled.push(value); };
    onStart = () => { this.starts += 1; };
    onEnd = () => { this.ends += 1; };
}

@Suite('common resize handle')
export class ResizeHandleTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(ResizeHandleHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, ResizeHandleModule],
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
        host: ResizeHandleHostComponent;
        roots: HTMLElement[];
        components: ResizeHandleComponent[];
        doc: Document;
    }> {
        const ref = this.ctx.get(ComponentFactory).create(ResizeHandleHostComponent, { injector: this.ctx }) as ComponentRef<ResizeHandleHostComponent>;
        await ref.render();
        await Promise.resolve();
        const refs = ref.hostView.queryAll(ResizeHandleComponent) as ComponentRef<ResizeHandleComponent>[];
        return {
            host: ref.instance as ResizeHandleHostComponent,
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
            expect(doc.documentElement.classList.contains('ui-resize-dragging')).toEqual(false);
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
}
