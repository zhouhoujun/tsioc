import expect = require('expect');
import { createInjector, Injector, InjectUtil } from '@tsdi/ioc';
import { WorkflowModule } from '../src/workflow.module';
import { WorkflowNodeRegistry } from '../src/visual/node-registry';
import { WorkflowDesigner, createDefaultWorkflowDefinition } from '../src/visual/workflow-designer';
import { VisualWorkflowService } from '../src/visual/VisualWorkflowService';
import { validateVisualWorkflow } from '../src/visual/workflow-runtime';
import { compileVisualWorkflow, layoutVisualWorkflow } from '../src/visual/workflow-compiler';
import { buildWorkflowCanvasModel, buildWorkflowStatusModel } from '../src/visual/workflow-view-models';
import { InMemoryWorkflowDefinitionStore } from '../src/visual/workflow-store';

describe('Visual Workflow Designer', () => {
    let injector: Injector;
    let registry: WorkflowNodeRegistry;
    let service: VisualWorkflowService;
    let designer: WorkflowDesigner;

    beforeEach(() => {
        injector = createInjector();
        InjectUtil.use(injector, WorkflowModule);
        registry = injector.get(WorkflowNodeRegistry);
        service = injector.get(VisualWorkflowService);
        designer = new WorkflowDesigner({ registry, service });
    });

    describe('Generic node registry', () => {
        it('registers built-in generic node components', () => {
            const types = registry.list().map(item => item.type);
            ['start', 'end', 'inject', 'task', 'function', 'template', 'json', 'csv', 'change', 'statistics', 'merge', 'event-emit', 'event-wait', 'command', 'split', 'map', 'filter', 'sort', 'range', 'batch', 'trigger', 'comment', 'condition', 'delay', 'log', 'debug', 'junction', 'sequence', 'link', 'html', 'xml', 'scale', 'yaml', 'rbe', 'combine', 'http-in', 'http-response', 'tcp-in', 'udp-in', 'websocket-in', 'router', 'complete', 'catch', 'status', 'http-request', 'assign', 'transform', 'switch', 'parallel', 'join', 'loop', 'trycatch', 'subprocess', 'custom']
                .forEach(type => expect(types).toContain(type));
            expect(registry.palette('zh-CN').length).toBeGreaterThan(0);

            const url = registry.get('http-request')?.fields?.find(field => field.key === 'url');
            expect(url?.type).toBe('url');
            expect(url?.required).toBe(true);
            expect(url?.typed).toBe(true);
            expect(registry.get('condition')?.fields?.find(field => field.key === 'field')?.typed).toBe(true);
            expect(registry.get('filter')?.fields?.find(field => field.key === 'path')?.typed).toBe(true);

            const delayKeys = registry.get('delay')?.fields?.map(field => field.key);
            expect(delayKeys).toEqual(['mode', 'delay', 'override', 'randomMin', 'randomMax', 'rateCount', 'rateWindow', 'rateAction']);
            const templateKeys = registry.get('template')?.fields?.map(field => field.key);
            expect(templateKeys).toEqual(['template', 'syntax', 'target', 'output']);
        });

        it('builds a node with cloned ports and config defaults', () => {
            const node = registry.createNode('condition', { x: 10, y: 20 });
            expect(node.type).toBe('condition');
            expect(node.position).toEqual({ x: 10, y: 20 });
            expect(node.outputs?.map(port => port.id)).toEqual(['true', 'false']);
            expect(node.config?.operator).toBe('truthy');
            node.outputs![0].id = 'changed';
            const another = registry.createNode('condition', { x: 0, y: 0 });
            expect(another.outputs?.[0].id).toBe('true');
        });

        it('exposes only the main code editor on function nodes', () => {
            // The Function node intentionally has a single code editor; the old
            // initialize/finalize code hooks were removed from the inspector.
            const definition = registry.get('function');
            expect(definition?.fields?.filter(field => field.type === 'code').map(field => field.key))
                .toEqual(['code']);
            expect(definition?.fields?.some(field => field.key === 'initialize')).toBe(false);
            expect(definition?.fields?.some(field => field.key === 'finalize')).toBe(false);
        });

        it('hides inline websocket host/port when a listener is selected', () => {
            const fields = registry.get('websocket-in')?.fields || [];
            const listener = fields.find(field => field.key === 'websocket');
            const host = fields.find(field => field.key === 'host');
            const port = fields.find(field => field.key === 'port');
            expect(listener?.reference?.resource).toBe('websocket-listener');
            expect(host?.visibleWhen).toEqual({ key: 'websocket', equals: '' });
            expect(port?.visibleWhen).toEqual({ key: 'websocket', equals: '' });
            // The node path stays per-node; the listener owns host/port/TLS.
            expect(fields.find(field => field.key === 'path')?.visibleWhen).toBeUndefined();
        });

        it('accepts HTTP and WebSocket paths through the shared path pattern', () => {
            for (const type of ['http-in', 'websocket-in', 'websocket']) {
                const pattern = registry.get(type)?.fields?.find(field => field.key === 'path')?.pattern;
                expect(pattern).toBeTruthy();
                expect(new RegExp(pattern!).test('')).toBe(true);
                expect(new RegExp(pattern!).test('/ws')).toBe(true);
                expect(new RegExp(pattern!).test('no-slash')).toBe(false);
            }
        });

        it('keeps every shared config node out of the canvas and layout', () => {
            const out = designer.addNode('mqtt-out', { x: 240, y: 120 })!;
            const configs: Array<{ id: string }> = [];
            (['http', 'tcp', 'udp', 'mqtt', 'tls', 'websocket', 'websocket-client'] as const)
                .forEach((type, index) => {
                    configs.push(designer.createConfigNode(type, { x: 40, y: 40 + index * 40 }, {
                        config: type === 'mqtt' ? { url: 'mqtt://localhost:1883' } : {}
                    })!);
                });
            const canvas = buildWorkflowCanvasModel(designer, registry, 'zh-CN');
            const canvasIds = canvas.nodes.map(node => node.id);
            for (const config of configs) {
                expect(canvasIds).not.toContain(config.id);
            }
            expect(canvasIds).toContain(out.id);
            // The status bar counts canvas nodes, not hidden shared records.
            expect(buildWorkflowStatusModel(designer, 'zh-CN').nodeCount)
                .toBe(designer.nodes.length - configs.length);

            const positions = layoutVisualWorkflow(designer.definition, { exclude: configs.map(node => node.id) });
            for (const config of configs) {
                expect(positions[config.id]).toBeUndefined();
            }
            expect(positions[out.id]).toBeDefined();
        });

        it('hides inline client/broker overrides when a shared config is selected', () => {
            const outFields = registry.get('websocket-out')?.fields || [];
            for (const key of ['url', 'subprotocol', 'headers', 'tls']) {
                expect(outFields.find(field => field.key === key)?.visibleWhen).toEqual([
                    { key: 'websocket', equals: '' },
                    { key: 'wsClient', equals: '' }
                ]);
            }
            for (const type of ['mqtt-in', 'mqtt-out']) {
                const fields = registry.get(type)?.fields || [];
                for (const key of ['url', 'clientId', 'username', 'password']) {
                    expect(fields.find(field => field.key === key)?.visibleWhen)
                        .toEqual({ key: 'mqtt', equals: '' });
                }
            }
            expect((registry.get('mqtt-out')?.fields || []).find(field => field.key === 'tls')?.visibleWhen)
                .toEqual({ key: 'mqtt', equals: '' });
        });

        it('supports custom node definitions with palette metadata', () => {
            registry.register({
                type: 'custom',
                label: 'Robot',
                category: 'action',
                icon: 'R',
                color: '#123456',
                inputs: [{ id: 'in', name: 'in', type: 'input' }],
                outputs: [{ id: 'out', name: 'out', type: 'output' }],
                fields: [{ key: 'name', label: 'Name', type: 'text' }]
            });
            const node = registry.createNode('custom', { x: 1, y: 2 }, { name: 'Move' });
            expect(node.name).toBe('Move');
            expect(registry.nodeLabel('custom', 'zh-CN')).toBe('Robot');
        });
    });

    describe('Editing model', () => {
        it('starts from a valid default document', () => {
            expect(designer.nodes.length).toBe(6);
            expect(designer.connections.length).toBe(6);
            expect(designer.validate().valid).toBe(true);
        });

        it('adds, removes, undoes and redoes nodes', () => {
            const node = designer.addNode('log', { x: 900, y: 500 });
            expect(node).toBeDefined();
            expect(designer.nodes.length).toBe(7);
            expect(designer.selection.nodeId).toBe(node!.id);

            expect(designer.undo()).toBe(true);
            expect(designer.nodes.length).toBe(6);
            expect(designer.redo()).toBe(true);
            expect(designer.nodes.length).toBe(7);

            expect(designer.removeNode(node!.id)).toBe(true);
            expect(designer.nodes.length).toBe(6);
        });

        it('replaces undo/redo stacks so reactive reads observe the change', () => {
            const stack = () => (designer as any).undoStack as any[];
            const redo = () => (designer as any).redoStack as any[];
            const beforeUndo = stack();
            const beforeRedo = redo();

            designer.addNode('log', { x: 900, y: 500 });
            expect(stack()).not.toBe(beforeUndo);
            expect(redo()).not.toBe(beforeRedo);
            expect(designer.canUndo).toBe(true);

            const afterEdit = stack();
            expect(designer.undo()).toBe(true);
            expect(stack()).not.toBe(afterEdit);
            expect(redo().length).toBeGreaterThan(beforeRedo.length);

            const afterUndo = stack();
            expect(designer.redo()).toBe(true);
            expect(stack()).not.toBe(afterUndo);
        });

        it('prevents a second singleton start node', () => {
            const added = designer.addNode('start', { x: 0, y: 0 });
            expect(added).toBeUndefined();
            expect(designer.error).toBe('workflow.error.singleton');
        });

        it('moves nodes through drag gestures without flooding undo history', () => {
            const original = designer.nodes.find(node => node.id === 'task_1')!.position;
            expect(designer.beginNodeDrag('task_1', { x: original.x + 10, y: original.y + 10 })).toBe(true);
            designer.dragNodeTo({ x: original.x + 60, y: original.y + 40 });
            expect(designer.endNodeDrag()).toBe(true);
            const moved = designer.nodes.find(node => node.id === 'task_1')!.position;
            expect(moved).toEqual({ x: original.x + 50, y: original.y + 30 });
            designer.undo();
            expect(designer.nodes.find(node => node.id === 'task_1')!.position).toEqual(original);
        });

        it('selects multiple nodes additively and drags them together', () => {
            designer.selectNode('task_1');
            designer.selectNode('task_2', { additive: true });
            expect(designer.selectedNodeIds).toEqual(['task_1', 'task_2']);
            expect(designer.selectionCount).toBe(2);

            const first = { ...designer.nodes.find(node => node.id === 'task_1')!.position };
            const second = { ...designer.nodes.find(node => node.id === 'task_2')!.position };
            expect(designer.beginNodeDrag('task_1', { x: first.x + 5, y: first.y + 5 })).toBe(true);
            designer.dragNodeTo({ x: first.x + 45, y: first.y + 25 });
            expect(designer.endNodeDrag()).toBe(true);

            expect(designer.nodes.find(node => node.id === 'task_1')!.position).toEqual({ x: first.x + 40, y: first.y + 20 });
            expect(designer.nodes.find(node => node.id === 'task_2')!.position).toEqual({ x: second.x + 40, y: second.y + 20 });
            designer.undo();
            expect(designer.nodes.find(node => node.id === 'task_1')!.position).toEqual(first);
            expect(designer.nodes.find(node => node.id === 'task_2')!.position).toEqual(second);
        });

        it('deletes and duplicates a multi-node selection', () => {
            const local = new WorkflowDesigner({ registry, service });
            local.selectNodes(['task_1', 'condition_1']);
            const duplicate = local.duplicateSelection();
            expect(duplicate).toBeDefined();
            expect(local.selectionCount).toBe(2);
            expect(local.nodes.length).toBe(8);
            expect(local.connections.some(connection =>
                connection.sourceNodeId === duplicate!.id
                && connection.targetNodeId === local.selectedNodeIds[1]
            )).toBe(true);

            local.selectNodes(['task_1', 'condition_1']);
            expect(local.deleteSelection()).toBe(true);
            expect(local.nodes.some(node => node.id === 'task_1' || node.id === 'condition_1')).toBe(false);
            expect(local.connections.every(connection =>
                connection.sourceNodeId !== 'task_1'
                && connection.targetNodeId !== 'task_1'
                && connection.sourceNodeId !== 'condition_1'
                && connection.targetNodeId !== 'condition_1'
            )).toBe(true);
        });

        it('toggles disabled state for every selected node', () => {
            designer.selectNodes(['task_1', 'task_2']);
            expect(designer.toggleSelectionDisabled()).toBe(true);
            expect(designer.nodes.find(node => node.id === 'task_1')?.disabled).toBe(true);
            expect(designer.nodes.find(node => node.id === 'task_2')?.disabled).toBe(true);
            designer.toggleSelectionDisabled();
            expect(designer.nodes.find(node => node.id === 'task_1')?.disabled).toBe(false);
            expect(designer.nodes.find(node => node.id === 'task_2')?.disabled).toBe(false);
        });

        it('treats mousedown without movement as a selection, not an undoable edit', () => {
            const original = designer.nodes.find(node => node.id === 'task_2')!.position;
            designer.selectNode('task_1');
            const canUndoBefore = designer.canUndo;
            // The undo snapshot is captured lazily on the first real move, so a
            // plain click must not serialize the document or push history.
            expect(designer.beginNodeDrag('task_2', { x: original.x + 4, y: original.y + 4 })).toBe(true);
            expect(designer.selection.nodeId).toBe('task_2');
            expect(designer.endNodeDrag()).toBe(false);
            expect(designer.canUndo).toBe(canUndoBefore);
            expect(designer.nodes.find(node => node.id === 'task_2')!.position).toEqual(original);
        });

        it('does not rebuild selection state when the dragged node is already selected', () => {
            designer.selectNode('task_1');
            const selection = designer.selection;
            expect(designer.beginNodeDrag('task_1', { x: 10, y: 10 })).toBe(true);
            expect(designer.selection).toBe(selection);
            designer.endNodeDrag();
        });

        it('connects ports and rejects self-links', () => {
            const log = designer.addNode('log', { x: 900, y: 500 })!;
            const connection = designer.addConnection('task_2', 'out', log.id, 'in');
            expect(connection).toBeDefined();
            expect(designer.connections.some(item => item.id === connection!.id)).toBe(true);

            const duplicate = designer.addConnection('task_2', 'out', log.id, 'in');
            expect(duplicate?.id).toBe(connection!.id);
            expect(designer.connections.filter(item => item.id === connection!.id).length).toBe(1);

            expect(designer.addConnection(log.id, 'out', log.id, 'in')).toBeUndefined();
            expect(designer.error).toBe('workflow.error.selfLink');
        });

        it('supports connection gestures from output to input ports', () => {
            const log = designer.addNode('log', { x: 900, y: 500 })!;
            expect(designer.beginConnection('task_2', 'out', { x: 500, y: 300 })).toBe(true);
            designer.updateConnectionDraft({ x: 760, y: 420 });
            const connection = designer.completeConnection(log.id, 'in');
            expect(connection?.targetNodeId).toBe(log.id);
            expect(designer.connectionDraft).toBeUndefined();
        });

        it('supports reverse input-to-output gestures and node-body drops', () => {
            const log = designer.addNode('log', { x: 900, y: 500 })!;
            expect(designer.beginConnection(log.id, 'in', { x: 900, y: 500 }, 'input')).toBe(true);
            const reverse = designer.completeConnection('task_2', 'out');
            expect(reverse?.sourceNodeId).toBe('task_2');
            expect(reverse?.targetNodeId).toBe(log.id);

            const fallbackTarget = designer.addNode('log', { x: 1100, y: 620 })!;
            designer.beginConnection('task_2', 'out', { x: 500, y: 300 });
            const fallback = designer.completeConnection(fallbackTarget.id);
            expect(fallback?.targetNodeId).toBe(fallbackTarget.id);
            expect(fallback?.targetPort).toBe('in');
        });

        it('removes dangling connections when a node is deleted', () => {
            const log = designer.addNode('log', { x: 900, y: 500 })!;
            designer.addConnection('task_2', 'out', log.id, 'in');
            expect(designer.removeNode(log.id)).toBe(true);
            expect(designer.connections.some(item => item.targetNodeId === log.id)).toBe(false);
        });

        it('serializes and reloads a visual document', () => {
            designer.addNode('log', { x: 1000, y: 600 });
            const json = designer.serialize();
            const restored = new WorkflowDesigner({ registry, service, definition: JSON.parse(json) });
            expect(restored.nodes.length).toBe(designer.nodes.length);
            expect(restored.connections.length).toBe(designer.connections.length);
            expect(validateVisualWorkflow(restored.definition).valid).toBe(true);
        });
    });

    describe('Default document factory', () => {
        it('creates a runnable approval workflow', () => {
            const definition = createDefaultWorkflowDefinition(registry, 'en');
            expect(definition.nodes.length).toBe(6);
            expect(validateVisualWorkflow(definition).valid).toBe(true);
        });
    });

    describe('Compiled execution plan', () => {
        it('compiles entry, adjacency and reachability once', () => {
            const local = new WorkflowDesigner({ registry, service });
            const plan = compileVisualWorkflow(local.definition);
            expect(plan.valid).toBe(true);
            expect(plan.entry?.id).toBe('start_1');
            expect(plan.entries.map(node => node.id)).toEqual(['start_1']);
            expect(plan.nodes.size).toBe(6);
            expect(plan.outgoing.get('condition_1')?.map(edge => edge.sourcePort)).toEqual(['true', 'false']);
            expect(plan.incoming.get('end_1')?.length).toBe(2);
            expect(plan.reachable.has('task_2')).toBe(true);
            expect(plan.order[0]).toBe('start_1');
        });

        it('lays out reachable nodes in columns', () => {
            const local = new WorkflowDesigner({ registry, service });
            const positions = layoutVisualWorkflow(local.definition, { originX: 0, originY: 0, columnGap: 200, rowGap: 100 });
            expect(positions.start_1).toEqual({ x: 0, y: 0 });
            expect(positions.task_1.x).toBe(200);
            expect(positions.condition_1.x).toBe(400);
            expect(positions.end_1.x).toBeGreaterThan(positions.condition_1.x);
        });
    });

    describe('Workflow definition store', () => {
        it('saves, lists, loads and removes definitions', async () => {
            const local = new WorkflowDesigner({ registry, service });
            const store = new InMemoryWorkflowDefinitionStore();
            const saved = await local.saveTo(store);
            expect(saved.id).toBe(local.definition.id);

            const list = await local.listSaved(store);
            expect(list.length).toBe(1);
            expect(list[0].nodeCount).toBe(6);

            local.updateNodeConfig('task_1', { result: { approved: true } });
            const restored = new WorkflowDesigner({ registry, service, definition: { id: 'empty', name: 'empty', nodes: [], connections: [] } });
            expect(await restored.openFrom(store, saved.id)).toBe(true);
            expect(restored.nodes.length).toBe(6);

            expect(await local.removeSaved(store, saved.id)).toBe(true);
            expect((await local.listSaved(store)).length).toBe(0);
        });

        it('keeps edits made while an async save is in flight', async () => {
            const local = new WorkflowDesigner({ registry, service });
            let release: (() => void) | undefined;
            const pending = new Promise<void>(resolve => { release = resolve; });
            const store = {
                list: async () => [],
                get: async () => undefined,
                remove: async () => true,
                clear: async () => { },
                save: async (definition: any) => {
                    await pending;
                    return {
                        id: definition.id,
                        name: definition.name,
                        description: definition.description,
                        nodeCount: definition.nodes.length,
                        connectionCount: definition.connections.length
                    };
                }
            };

            const saving = local.saveTo(store);
            local.renameNode('task_1', 'Edited during save');
            release!();
            await saving;

            expect(local.nodes.find(node => node.id === 'task_1')?.name).toBe('Edited during save');
            expect(local.dirty).toBe(true);
        });

        it('validates required node configuration before running', async () => {
            const local = new WorkflowDesigner({ registry, service });
            const node = local.addNode('function', { x: 40, y: 40 })!;
            local.updateNodeConfig(node.id, { code: '' });

            const validation = local.validate();
            expect(validation.valid).toBe(false);
            expect(validation.errors.some(error => error.includes('Code'))).toBe(true);

            const result = await local.run({});
            expect(result.success).toBe(false);
            expect(String(result.error?.message || '')).toContain('Code');
        });

        it('validates nested list rule fields', async () => {
            const local = new WorkflowDesigner({ registry, service });
            const node = local.addNode('change', { x: 40, y: 40 })!;
            local.updateNodeConfig(node.id, { rules: [{ action: 'set', field: '', value: 1 }] });
            const validation = local.validate();
            expect(validation.valid).toBe(false);
            expect(validation.errors.some(error => error.includes('Field'))).toBe(true);
        });

        it('saves a copy with a new id', async () => {
            const local = new WorkflowDesigner({ registry, service });
            const store = new InMemoryWorkflowDefinitionStore();
            const original = await local.saveTo(store);
            const copy = await local.saveTo(store, { as: true, name: 'Copy' });
            expect(copy.id).not.toBe(original.id);
            expect(copy.name).toBe('Copy');
            expect((await local.listSaved(store)).length).toBe(2);
        });

        it('skips a save when the document is unchanged', async () => {
            const local = new WorkflowDesigner({ registry, service });
            const store = new InMemoryWorkflowDefinitionStore();
            let writes = 0;
            const counting = {
                list: () => store.list(),
                get: (id: string) => store.get(id),
                remove: (id: string) => store.remove(id),
                clear: () => store.clear(),
                save: (definition: any) => {
                    writes += 1;
                    return store.save(definition);
                }
            };

            const beforeFirstSave = local.definition;
            await local.saveTo(counting);
            expect(writes).toBe(1);
            // A successful save must not re-materialize the document; replacing
            // it broadcast every binding and re-rendered the whole canvas.
            expect(local.definition).toBe(beforeFirstSave);
            const savedDefinition = local.definition;

            // A no-op save (Ctrl+S on an untouched document, or an autosave that
            // raced a manual save) must not hit the store, and must not replace
            // the definition object: replacing it re-rendered the whole canvas.
            local.dirty = true;
            await local.saveTo(counting);
            expect(writes).toBe(1);
            expect(local.definition).toBe(savedDefinition);
            expect(local.dirty).toBe(false);

            // Real edits still persist.
            local.renameNode('task_1', 'Changed task');
            await local.saveTo(counting);
            expect(writes).toBe(2);
            expect((await store.get(savedDefinition.id))?.nodes.find(node => node.id === 'task_1')?.name)
                .toBe('Changed task');
        });

        it('records a version on explicit save and publishes a release', async () => {
            const local = new WorkflowDesigner({ registry, service });
            const store = new InMemoryWorkflowDefinitionStore();

            // Draft autosave alone must not create versions.
            await local.saveTo(store);
            expect(await store.listVersions(local.definition.id)).toEqual({ items: [], release: undefined });

            local.renameNode('task_1', 'Versioned task');
            await local.saveTo(store, { version: true });
            const saved = await store.listVersions(local.definition.id);
            expect(saved.items.length).toBe(1);
            expect(saved.items[0].kind).toBe('save');
            expect(local.dirty).toBe(false);

            const release = await local.publishTo(store);
            expect(release?.version).toBe(1);
            expect(release?.version).toBe(1);
            const published = await store.listVersions(local.definition.id);
            expect(published.release?.version).toBe(1);
            expect(published.items[0].kind).toBe('publish');
            expect(local.dirty).toBe(false);
            expect(local.message).toBe('workflow.message.published');
        });

        it('refuses to publish a graph that does not validate', async () => {
            const local = new WorkflowDesigner({ registry, service });
            const store = new InMemoryWorkflowDefinitionStore();
            const node = local.addNode('function', { x: 40, y: 40 })!;
            local.updateNodeConfig(node.id, { code: '' });

            const release = await local.publishTo(store);
            expect(release).toBeUndefined();
            expect(local.error).toContain('Code');
            expect((await store.listVersions(local.definition.id)).release).toBeFalsy();
        });

        it('stamps updatedAt once per drag instead of on every pointer move', async () => {
            const local = new WorkflowDesigner({ registry, service });
            const before = local.definition.metadata?.updatedAt;
            await new Promise(resolve => setTimeout(resolve, 5));

            local.beginNodeDrag('task_1', { x: 40, y: 40 });
            local.dragNodeTo({ x: 120, y: 140 });
            local.dragNodeTo({ x: 220, y: 240 });
            expect(local.definition.metadata?.updatedAt).toBe(before);
            expect(local.dirty).toBe(false);

            local.endNodeDrag();
            expect(local.dirty).toBe(true);
            expect(local.definition.metadata?.updatedAt).not.toBe(before);
        });
    });

    describe('Editing helpers', () => {        it('duplicates the selected node with a new id and offset', () => {
            const local = new WorkflowDesigner({ registry, service });
            local.selectNode('task_1');
            const duplicate = local.duplicateSelection();
            expect(duplicate).toBeDefined();
            expect(duplicate!.id).not.toBe('task_1');
            expect(duplicate!.name).toContain('copy');
            expect(duplicate!.position.x).toBeGreaterThan(local.nodes.find(node => node.id === 'task_1')!.position.x);
            expect(local.nodes.length).toBe(7);
        });

        it('accepts typed value references for validated fields', () => {
            const local = new WorkflowDesigner({ registry, service });
            const node = local.addNode('http-request', { x: 40, y: 40 })!;
            local.updateNodeConfig(node.id, { url: 'msg.payload.endpoint' });
            expect(local.validate().valid).toBe(true);
            local.updateNodeConfig(node.id, { url: 'not a url' });
            expect(local.validate().valid).toBe(false);
        });

        it('stores workflow description and default timeout', async () => {
            const local = new WorkflowDesigner({ registry, service });
            expect(local.updateSettings({ description: 'Runs nightly', timeout: 1200 })).toBe(true);
            expect(local.definition.description).toBe('Runs nightly');
            expect((local.definition.metadata as any).timeout).toBe(1200);
            expect(local.defaultTimeout).toBe(1200);
            expect(local.updateSettings({ timeout: -1 })).toBe(false);
            expect(local.updateSettings({ timeout: 0 })).toBe(true);
            expect((local.definition.metadata as any).timeout).toBeUndefined();

            const definition = {
                id: 'timeout-settings',
                name: 'Timeout settings',
                nodes: [
                    registry.createNode('start', { x: 0, y: 0 }, { id: 'start_ts' }),
                    registry.createNode('delay', { x: 200, y: 0 }, { id: 'delay_ts', config: { delay: 300 } })
                ],
                connections: [{
                    id: 'ts1', sourceNodeId: 'start_ts', sourcePort: 'out',
                    targetNodeId: 'delay_ts', targetPort: 'in'
                }]
            };
            const timed = new WorkflowDesigner({ registry, service, definition });
            timed.updateSettings({ timeout: 50 });
            const result = await timed.run({ context: {} });
            expect(result.success).toBe(false);
            expect(result.data?.status).toBe('cancelled');
        });

        it('saves and validates workflow and group environment variables', () => {
            const local = new WorkflowDesigner({ registry, service });
            expect(local.updateSettings({
                env: [{ name: 'REGION', value: 'eu' }, { name: 'BUCKET', value: '${REGION}-logs' }]
            })).toBe(true);
            expect(local.definition.env).toEqual([
                { name: 'REGION', value: 'eu' },
                { name: 'BUCKET', value: '${REGION}-logs' }
            ]);
            expect(local.updateSettings({ env: [{ name: '1bad', value: 'x' }] })).toBe(false);
            expect(local.updateSettings({ env: [{ name: 'DUP', value: '1' }, { name: 'DUP', value: '2' }] })).toBe(false);
            expect(local.updateSettings({ env: [{ name: 'TEMP', value: 'x' }] })).toBe(true);
            expect(local.updateSettings({ env: [] })).toBe(true);
            expect(local.definition.env).toBeUndefined();

            local.selectNodes(['task_1', 'task_2']);
            const group = local.groupSelection()!;
            expect(local.updateGroup(group.id, { env: [{ name: 'GROUP_VAR', value: 'yes' }] })).toBe(true);
            expect(local.groups[0].env).toEqual([{ name: 'GROUP_VAR', value: 'yes' }]);
            expect(local.updateGroup(group.id, { env: [{ name: 'DUP', value: '1' }, { name: 'DUP', value: '2' }] })).toBe(false);
            expect(local.groups[0].env).toEqual([{ name: 'GROUP_VAR', value: 'yes' }]);
            expect(local.updateGroup(group.id, { env: [] })).toBe(true);
            expect(local.groups[0].env).toBeUndefined();

            // Invalid documents passed to the designer are sanitized and reported.
            const invalid = new WorkflowDesigner({
                registry,
                service,
                definition: {
                    ...local.definition,
                    env: [{ name: '1BAD', value: 'x' }]
                } as any
            });
            expect(invalid.validate().errors.some(error => error.includes('Environment variables'))).toBe(true);
        });

        it('renames and recolors groups', () => {
            const local = new WorkflowDesigner({ registry, service });
            local.selectNodes(['task_1', 'task_2']);
            const group = local.groupSelection()!;
            expect(local.renameGroup(group.id, 'Review')).toBe(true);
            expect(local.groups[0].name).toBe('Review');
            expect(local.renameGroup(group.id, '  ')).toBe(false);
            expect(local.groups[0].name).toBe('Review');
            expect(local.setGroupColor(group.id, '#ef4444')).toBe(true);
            expect(local.groups[0].color).toBe('#ef4444');
        });

        it('collapses groups without deleting their nodes', () => {
            const local = new WorkflowDesigner({ registry, service });
            local.selectNodes(['task_1', 'task_2']);
            const group = local.groupSelection()!;
            local.selectNodes(['task_1', 'task_2']);
            expect(local.setGroupCollapsed(group.id, true)).toBe(true);
            expect(local.groups[0].collapsed).toBe(true);
            expect(local.selectionCount).toBe(0);
            expect(local.nodes.length).toBe(6);
            expect(local.toggleGroupCollapsed(group.id)).toBe(true);
            expect(local.groups[0].collapsed).toBe(false);
            expect(local.nodes.length).toBe(6);
        });

        it('inserts a node on an existing wire', () => {
            const local = new WorkflowDesigner({ registry, service });
            expect(local.nodes.length).toBe(6);
            expect(local.connections.length).toBe(6);

            const inserted = local.spliceNode('log', { x: 520, y: 240 }, 'conn_2');
            expect(inserted).toBeDefined();
            expect(local.nodes.length).toBe(7);
            expect(local.connections.length).toBe(7);
            expect(local.connections.some(connection => connection.id === 'conn_2')).toBe(false);

            const incoming = local.connections.find(connection => connection.targetNodeId === inserted!.id);
            const outgoing = local.connections.find(connection => connection.sourceNodeId === inserted!.id);
            expect(incoming?.sourceNodeId).toBe('task_1');
            expect(outgoing?.targetNodeId).toBe('condition_1');

            local.undo();
            expect(local.nodes.length).toBe(6);
            expect(local.connections.length).toBe(6);
            expect(local.connections.some(connection => connection.id === 'conn_2')).toBe(true);
        });

        it('groups, moves and ungroups node frames', () => {
            const local = new WorkflowDesigner({ registry, service });
            local.selectNodes(['task_1', 'task_2']);
            const group = local.groupSelection('Review');
            expect(group).toBeDefined();
            expect(local.groups.length).toBe(1);
            expect(local.groups[0].nodeIds.sort()).toEqual(['task_1', 'task_2']);

            const first = { ...local.nodes.find(node => node.id === 'task_1')!.position };
            expect(local.beginNodeDrag('task_1', { x: first.x + 5, y: first.y + 5 })).toBe(true);
            local.dragNodeTo({ x: first.x + 45, y: first.y + 25 });
            local.endNodeDrag();
            expect(local.nodes.find(node => node.id === 'task_2')!.position.x).toBeGreaterThan(850);

            local.selectNodes(['task_1', 'task_2']);
            expect(local.ungroupSelection()).toBe(true);
            expect(local.groups.length).toBe(0);
            expect(local.nodes.some(node => node.id === 'task_1')).toBe(true);

            local.groupSelection();
            local.removeNode('task_1');
            expect(local.groups[0].nodeIds).toEqual(['task_2']);
            local.removeNode('task_2');
            expect(local.groups.length).toBe(0);
        });

        it('aligns and distributes the selected nodes', () => {
            const local = new WorkflowDesigner({ registry, service });
            local.selectNodes(['task_1', 'task_2', 'task_3']);
            expect(local.alignSelection('left')).toBe(true);
            const xs = ['task_1', 'task_2', 'task_3'].map(id =>
                local.nodes.find(node => node.id === id)!.position.x
            );
            expect(new Set(xs).size).toBe(1);
            local.undo();

            local.moveNode('task_1', { x: 100, y: 400 });
            local.moveNode('task_2', { x: 300, y: 400 });
            local.moveNode('task_3', { x: 600, y: 400 });
            local.selectNodes(['task_1', 'task_2', 'task_3']);
            expect(local.distributeSelection('horizontal')).toBe(true);
            const distributed = ['task_1', 'task_2', 'task_3'].map(id =>
                local.nodes.find(node => node.id === id)!.position.x
            );
            expect(distributed[0]).toBe(100);
            expect(distributed[2]).toBe(600);
            expect(distributed[1] - distributed[0]).toBe(distributed[2] - distributed[1]);
            local.undo();
            expect(local.nodes.find(node => node.id === 'task_2')!.position.x).toBe(300);
        });

        it('copies, cuts and pastes selections across documents', () => {
            const source = new WorkflowDesigner({ registry, service });
            const target = new WorkflowDesigner({ registry, service });
            source.selectNodes(['task_1', 'condition_1', 'task_2']);
            source.groupSelection('Copied');
            source.selectNodes(['task_1', 'condition_1', 'task_2']);
            expect(source.copySelection()).toBe(3);

            const pasted = target.pasteClipboard();
            expect(pasted.length).toBe(3);
            expect(target.nodes.length).toBe(9);
            // Only connections with both endpoints in the selection are copied.
            expect(target.connections.length).toBe(8);
            expect(new Set(pasted.map(node => node.id)).size).toBe(3);
            expect(target.selectionCount).toBe(3);
            expect(target.nodes.filter(node => pasted.includes(node)).length).toBe(3);
            expect(target.groups.length).toBe(1);
            expect(target.groups[0].name).toBe('Copied');
            expect(target.groups[0].nodeIds.sort()).toEqual(pasted.map(node => node.id).sort());

            target.undo();
            expect(target.nodes.length).toBe(6);
            expect(target.groups.length).toBe(0);
        });

        it('duplicates frames along with their selected nodes', () => {
            const local = new WorkflowDesigner({ registry, service });
            local.selectNodes(['task_1', 'task_2']);
            local.groupSelection('Review');
            local.selectNodes(['task_1', 'task_2']);
            local.duplicateSelection();
            expect(local.groups.length).toBe(2);
            expect(local.groups[1].name).toBe('Review');
            expect(local.groups[1].nodeIds.sort()).toEqual(local.selectedNodeIds.sort());
        });

        it('cuts nodes and pastes them back with new ids', () => {
            const local = new WorkflowDesigner({ registry, service });
            local.selectNodes(['task_1', 'task_2']);
            expect(local.cutSelection()).toBe(2);
            expect(local.nodes.some(node => node.id === 'task_1')).toBe(false);

            const pasted = local.pasteClipboard();
            expect(pasted.length).toBe(2);
            expect(local.nodes.length).toBe(6);
            expect(pasted.every(node => local.nodes.includes(node))).toBe(true);
            expect(new Set(pasted.map(node => node.id)).size).toBe(2);
        });

        it('skips singleton nodes that already exist when pasting', () => {
            const local = new WorkflowDesigner({ registry, service });
            local.selectNode('start_1');
            local.copySelection();
            expect(local.pasteClipboard()).toEqual([]);
            expect(local.nodes.length).toBe(6);
        });

        it('applies auto layout and can undo it', () => {
            const local = new WorkflowDesigner({ registry, service });
            const before = local.nodes.find(node => node.id === 'end_1')!.position;
            expect(local.autoLayout()).toBe(true);
            const after = local.nodes.find(node => node.id === 'end_1')!.position;
            expect(after).not.toEqual(before);
            local.undo();
            expect(local.nodes.find(node => node.id === 'end_1')!.position).toEqual(before);
        });

        it('snaps node positions to the configured grid', () => {
            const local = new WorkflowDesigner({ registry, service });
            local.gridSize = 20;
            local.moveNode('task_1', { x: 137, y: 143 });
            expect(local.nodes.find(node => node.id === 'task_1')!.position).toEqual({ x: 140, y: 140 });
        });
    });
});
