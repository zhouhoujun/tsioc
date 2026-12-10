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

    it('delivers node drag movement before a node mouseup, even within one animation frame', () => {
        const canvas = new WorkflowCanvasComponent();
        const actions: any[] = [];
        canvas.pointerAction.subscribe(payload => actions.push(payload.type));
        const originalRaf = (globalThis as any).requestAnimationFrame;
        (globalThis as any).requestAnimationFrame = () => 1;
        try {
            canvas.pointerMove({ clientX: 40, clientY: 50 });
            canvas.nodeUp({ stopPropagation() {} }, { id: 'node' } as any);
            expect(actions).toEqual(['pointer-move', 'node-up']);
        } finally {
            (globalThis as any).requestAnimationFrame = originalRaf;
        }
    });

    it('emits node-trigger for the inject button and stops the node drag', () => {
        const canvas = new WorkflowCanvasComponent();
        const actions: any[] = [];
        canvas.pointerAction.subscribe(payload => actions.push(payload));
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
