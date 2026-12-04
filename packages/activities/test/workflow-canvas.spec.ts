import expect = require('expect');
import { WorkflowCanvasComponent } from '../src/visual/components/workflow-canvas';

describe('Workflow canvas coordinates', () => {
    it('converts drop coordinates using the canvas rect, scroll, pan and zoom', () => {
        const canvas = new WorkflowCanvasComponent();
        // The injected ElementRef is unreliable in nested templates; coordinate
        // math must use the canvas root captured from this component's view.
        (canvas as any).canvasRoot = {
            nativeElement: {
                getBoundingClientRect: () => ({ left: 100, top: 50 }),
                scrollLeft: 20,
                scrollTop: 10
            }
        };
        canvas.model = {
            nodes: [],
            groups: [],
            edges: [],
            width: 1200,
            height: 720,
            zoom: 2,
            pan: { x: 10, y: 6 },
            gridStyle: {}
        };

        const world = canvas.worldFromEvent({ clientX: 220, clientY: 160 });
        expect(world.x).toBe(65);
        expect(world.y).toBe(57);
    });

    it('coalesces pointer moves to one frame and flushes the latest point on pointerup', () => {
        const canvas = new WorkflowCanvasComponent();
        const actions: any[] = [];
        canvas.pointerAction = payload => actions.push(payload);
        const originalRaf = (globalThis as any).requestAnimationFrame;
        const originalCancel = (globalThis as any).cancelAnimationFrame;
        let callback: (() => void) | undefined;
        (globalThis as any).requestAnimationFrame = (next: () => void) => { callback = next; return 1; };
        (globalThis as any).cancelAnimationFrame = () => undefined;
        try {
            canvas.pointerMove({ clientX: 10, clientY: 10 });
            canvas.pointerMove({ clientX: 20, clientY: 30 });
            expect(actions).toHaveLength(0);
            callback?.();
            expect(actions).toHaveLength(1);
            expect(actions[0].type).toBe('pointer-move');
            expect(actions[0].event.clientX).toBe(20);

            canvas.pointerMove({ clientX: 40, clientY: 50 });
            canvas.pointerUp({ clientX: 60, clientY: 70 });
            expect(actions).toHaveLength(3);
            expect(actions[1].type).toBe('pointer-move');
            expect(actions[1].event.clientX).toBe(60);
            expect(actions[2].type).toBe('pointer-up');
        } finally {
            (globalThis as any).requestAnimationFrame = originalRaf;
            (globalThis as any).cancelAnimationFrame = originalCancel;
        }
    });

    it('emits node-trigger for the inject button and stops the node drag', () => {
        const canvas = new WorkflowCanvasComponent();
        const actions: any[] = [];
        canvas.pointerAction = payload => actions.push(payload);
        const event = { stopped: false, defaulted: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.defaulted = true; } };
        canvas.nodeTrigger(event, { id: 'inject_1', type: 'inject', name: 'Inject' } as any);
        expect(event.stopped).toBe(true);
        expect(event.defaulted).toBe(true);
        expect(actions).toHaveLength(1);
        expect(actions[0].type).toBe('node-trigger');
        expect(actions[0].nodeId).toBe('inject_1');
        expect(actions[0].nodeType).toBe('inject');
    });
});
