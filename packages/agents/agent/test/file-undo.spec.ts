import { RandomUuidGenerator, ApplicationContext, ApplicationArguments, Application } from '@tsdi/core';
import expect = require('expect');
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Suite, Test } from '@tsdi/unit';
import { FileAdapter, IReadable } from '@tsdi/common';
import { FileSnapshotStore } from '../src/harness/FileSnapshotStore';
import { AgentRuntime } from '../src/runtime/AgentRuntime';
import { SessionStore } from '../src/memory/SessionStore';
import { replaySessionMessages, verifySessionEventReplay } from '../src/session/SessionEventProjector';
import { MemoryStore } from '../src/memory/MemoryStore';
import { SimpleSessionSummarizer } from '../src/memory/SimpleSessionSummarizer';
import { ToolRegistry } from '../src/tools/ToolRegistry';
import { EchoModelAdapter } from '../src/model/EchoModelAdapter';
import { ModelAdapter } from '../src/model/ModelAdapter';
import { defaultAgentOptions } from '../src/options';
import { AgentModule } from '../src/agent.module';
import { provideAgentOrm } from '../src/orm.module';

class FakeApp {
    events: any[] = [];
    async publishEvent(event?: any): Promise<void> {
        if (event) {
            this.events.push(event);
        }
        return;
    }
}

function snapshot(filePath: string, before: string | null, after: string | null, ts = 1): any {
    return { filePath, before, after, timestamp: ts };
}

class NodeTestFileAdapter extends FileAdapter {
    isAbsolute(target: string): boolean {
        return path.isAbsolute(target);
    }

    normalize(target: string): string {
        return path.normalize(target);
    }

    join(...targets: string[]): string {
        return path.join(...targets);
    }

    resolve(...targets: string[]): string {
        return path.resolve(...targets);
    }

    extname(target: string): string {
        return path.extname(target);
    }

    existsSync(target: string): boolean {
        return fs.existsSync(target);
    }

    read(target: string, options?: any): IReadable {
        return fs.createReadStream(target, options) as any;
    }

    async find(): Promise<null> {
        return null;
    }

    async readText(target: string, encoding: any = 'utf-8'): Promise<string> {
        return (await fs.promises.readFile(target, encoding)).toString();
    }

    readTextSync(target: string, encoding: any = 'utf-8'): string {
        return fs.readFileSync(target, encoding).toString();
    }

    async readJSON<T = any>(target: string): Promise<T> {
        return JSON.parse(await this.readText(target));
    }

    readJSONSync<T = any>(target: string): T {
        return JSON.parse(this.readTextSync(target));
    }

    async writeText(target: string, content: string, encoding: any = 'utf-8'): Promise<void> {
        await fs.promises.writeFile(target, content, encoding);
    }

    async mkdir(target: string, options?: { recursive?: boolean }): Promise<void> {
        await fs.promises.mkdir(target, { recursive: options?.recursive ?? false });
    }

    async remove(target: string, options?: { recursive?: boolean; force?: boolean }): Promise<void> {
        await fs.promises.rm(target, {
            recursive: options?.recursive ?? false,
            force: options?.force ?? false
        });
    }

    override async stat(target: string): Promise<any | null> {
        try {
            return await fs.promises.stat(target);
        } catch {
            return null;
        }
    }
}

@Suite('FileSnapshotStore')
export class FileSnapshotStoreTest {
    @Test('push records on undo stack and undo/redo moves between stacks')
    pushUndoRedoMovesBetweenStacks() {
        const store = new FileSnapshotStore();
        store.push('s1', snapshot('/a', 'v0', 'v1'));
        store.push('s1', snapshot('/b', null, 'x'));

        const undone = store.undo('s1');
        expect(undone?.filePath).toEqual('/b');
        expect(store.list('s1').length).toEqual(1);
        expect(store.listRedo('s1').length).toEqual(1);

        const redone = store.redo('s1');
        expect(redone?.filePath).toEqual('/b');
        expect(store.list('s1').length).toEqual(2);
        expect(store.listRedo('s1').length).toEqual(0);
    }

    @Test('undo returns null when the stack is empty and redo when empty')
    undoRedoReturnNullWhenEmpty() {
        const store = new FileSnapshotStore();
        expect(store.undo('s1')).toEqual(null);
        expect(store.redo('s1')).toEqual(null);
        store.push('s1', snapshot('/a', 'v0', 'v1'));
        store.undo('s1');
        expect(store.redo('s1')?.filePath).toEqual('/a');
        expect(store.redo('s1')).toEqual(null);
    }

    @Test('a new push drops the redo branch')
    newPushDropsRedoBranch() {
        const store = new FileSnapshotStore();
        store.push('s1', snapshot('/a', 'v0', 'v1'));
        store.undo('s1');
        store.push('s1', snapshot('/c', 'y', 'z'));
        expect(store.listRedo('s1').length).toEqual(0);
        expect(store.undo('s1')?.filePath).toEqual('/c');
    }

    @Test('stacks are isolated per session')
    stacksArePerSession() {
        const store = new FileSnapshotStore();
        store.push('s1', snapshot('/a', 'v0', 'v1'));
        expect(store.undo('s2')).toEqual(null);
        store.push('s2', snapshot('/b', 'x', 'y'));
        expect(store.undo('s2')?.filePath).toEqual('/b');
        expect(store.list('s1').length).toEqual(1);
        store.clear('s1');
        expect(store.list('s1').length).toEqual(0);
        expect(store.list('s2').length).toEqual(0);
    }

    @Test('depth limit evicts the oldest snapshots')
    depthLimitEvictsOldest() {
        const store = new FileSnapshotStore(3);
        for (let i = 0; i < 5; i++) {
            store.push('s1', snapshot(`/f${i}`, 'a', 'b', i));
        }
        const listed = store.list('s1');
        expect(listed.length).toEqual(3);
        expect(listed[0].filePath).toEqual('/f2');
        expect(listed[2].filePath).toEqual('/f4');
    }

    @Test('total byte limit evicts the oldest snapshots')
    byteLimitEvictsOldest() {
        const store = new FileSnapshotStore(50, 10);
        store.push('s1', snapshot('/a', '12345', '12345'));
        store.push('s1', snapshot('/b', '12345', '12345'));
        const listed = store.list('s1');
        expect(listed.length).toEqual(1);
        expect(listed[0].filePath).toEqual('/b');
    }

    @Test('snapshot/restore round-trips both stacks and clamps the undo depth')
    snapshotRestoreRoundTrip() {
        const store = new FileSnapshotStore(2);
        store.push('s1', snapshot('/a', 'v0', 'v1'));
        store.push('s1', snapshot('/b', 'v1', 'v2'));
        store.push('s1', snapshot('/c', 'v2', 'v3'));
        store.undo('s1');
        const saved = store.snapshot('s1');
        expect(saved.undo.map(item => item.filePath)).toEqual(['/b']);
        expect(saved.redo.map(item => item.filePath)).toEqual(['/c']);

        const restored = new FileSnapshotStore(2);
        restored.restore('s1', saved);
        expect(restored.list('s1').map(item => item.filePath)).toEqual(['/b']);
        expect(restored.listRedo('s1').map(item => item.filePath)).toEqual(['/c']);
        restored.restore('s1', null);
        expect(restored.list('s1')).toEqual([]);
    }
}

class SnapshotWriteTool {
    name = 'snapshot_write';
    filePath: string;

    constructor(filePath: string) {
        this.filePath = filePath;
    }

    getDefinition() {
        return {
            name: this.name,
            description: 'writes a known string',
            activation: { kind: 'always', scope: 'session', activated: true },
            execution: { sideEffect: true }
        };
    }

    async captureFileSnapshot(): Promise<any> {
        try {
            return { filePath: this.filePath, before: await fs.promises.readFile(this.filePath, 'utf8') };
        } catch (error: any) {
            if (error?.code === 'ENOENT') {
                return { filePath: this.filePath, before: null };
            }
            return null;
        }
    }

    async invoke(): Promise<any> {
        await fs.promises.writeFile(this.filePath, 'updated', 'utf8');
        return { ok: true };
    }
}

class SnapshotWriteRegistry extends ToolRegistry {
    constructor(private tool: SnapshotWriteTool) {
        super();
    }
    getTools(): any[] {
        return [this.tool];
    }
    getTool(name: string): any {
        return this.tool.name === name ? this.tool : undefined;
    }
    async invoke(name: string): Promise<any> {
        return this.tool.name === name ? this.tool.invoke() : null;
    }
}

class SingleToolCallModelAdapter extends EchoModelAdapter {
    requests: any[] = [];
    constructor(private toolName: string) {
        super();
    }
    async complete(request: any): Promise<any> {
        this.requests.push(request);
        const messages: any[] = request.messages || [];
        const last = messages[messages.length - 1];
        if (!last || last.role === 'user') {
            return {
                message: '',
                stopReason: 'tool_use',
                toolCalls: [{ id: 'tc-1', name: this.toolName, input: {} }]
            };
        }
        return { message: 'done', stopReason: 'end' };
    }
}

@Suite('DefaultAgentRuntime file undo/redo')
export class RuntimeFileUndoRedoTest {
    @Test('undoFileChange restores the pre-write content and redo re-applies it')
    async undoRestoresAndRedoReapplies() {
        const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'undo-'));
        const filePath = path.join(tmp, 'note.txt');
        await fs.promises.writeFile(filePath, 'original', 'utf8');
        const fileAdapter = new NodeTestFileAdapter();
        const store = new FileSnapshotStore();
        const tool = new SnapshotWriteTool(filePath);
        const ctx = await Application.run(AgentModule, { providers: [...provideAgentOrm({ type: 'sqljs' as any, autoLoadEntities: false as any, synchronize: true, autoSave: false, entities: [] } as any), ...[{ provide: ModelAdapter, useValue: new SingleToolCallModelAdapter('snapshot_write') },
            { provide: ToolRegistry, useValue: new SnapshotWriteRegistry(tool) },
            { provide: FileSnapshotStore, useValue: store },
            { provide: FileAdapter, useValue: fileAdapter }]] });
        try {
            const runtime = ctx.get(AgentRuntime);

            await runtime.runTurn('s1', 'write it');
            expect(await fs.promises.readFile(filePath, 'utf8')).toEqual('updated');
            expect(runtime.listFileSnapshots('s1').length).toEqual(1);

            const undone = await runtime.undoFileChange('s1');
            expect(undone.restored).toEqual('content');
            expect(await fs.promises.readFile(filePath, 'utf8')).toEqual('original');

            const redone = await runtime.redoFileChange('s1');
            expect(redone.restored).toEqual('content');
            expect(await fs.promises.readFile(filePath, 'utf8')).toEqual('updated');
        } finally {
            await ctx.close();
            await fs.promises.rm(tmp, { recursive: true, force: true });
        }
    }

@Test('undoFileChange returns none when no snapshot exists')
    async undoWithNoSnapshots() {
        const ctx = await Application.run(AgentModule, { providers: [...provideAgentOrm({ type: 'sqljs' as any, autoLoadEntities: false as any, synchronize: true, autoSave: false, entities: [] } as any), ...[{ provide: ModelAdapter, useValue: new EchoModelAdapter() },
            { provide: ToolRegistry, useValue: new SnapshotWriteRegistry(new SnapshotWriteTool('/tmp/none.txt')) },
            { provide: FileAdapter, useValue: new NodeTestFileAdapter() }]] });
        try {
            const runtime = ctx.get(AgentRuntime);
            const result = await runtime.undoFileChange('s1');
            expect(result).toEqual({ filePath: '', restored: 'none' });
            expect(runtime.listFileSnapshots('s1')).toEqual([]);
        } finally { await ctx.close(); }
    }

    @Test('runTurn stores workspace from ApplicationArguments cwd when console workspace is unset')
    async runTurnStoresWorkspaceFromAppArgsCwd() {
        const appArgs = Object.assign(Object.create(ApplicationArguments.prototype), { cwd: '/tmp/app-args-workspace' });
        const ctx = await Application.run(AgentModule, { providers: [...provideAgentOrm({ type: 'sqljs' as any, autoLoadEntities: false as any, synchronize: true, autoSave: false, entities: [] } as any), ...[{ provide: ModelAdapter, useValue: new EchoModelAdapter() },
            { provide: ToolRegistry, useValue: new SnapshotWriteRegistry(new SnapshotWriteTool('/tmp/none.txt')) },
            { provide: FileAdapter, useValue: new NodeTestFileAdapter() },
            { provide: ApplicationArguments, useValue: appArgs }]] });
        try {
            const sessions = ctx.get(SessionStore);
            const runtime = ctx.get(AgentRuntime);

            await runtime.runTurn('s1', 'hello');

            expect((await sessions.get('s1')).workspace).toEqual('/tmp/app-args-workspace');
        } finally { await ctx.close(); }
    }
}

@Suite('DefaultAgentRuntime turn undo/redo')
export class RuntimeTurnUndoRedoTest {
    private async createRuntime(tmp: string, filePath: string) {
        const store = new FileSnapshotStore();
        const tool = new SnapshotWriteTool(filePath);
        const ctx = await Application.run(AgentModule, { providers: [...provideAgentOrm({ type: 'sqljs' as any, autoLoadEntities: false as any, synchronize: true, autoSave: false, entities: [] } as any), ...[{ provide: ModelAdapter, useValue: new SingleToolCallModelAdapter('snapshot_write') },
            { provide: ToolRegistry, useValue: new SnapshotWriteRegistry(tool) },
            { provide: FileSnapshotStore, useValue: store },
            { provide: FileAdapter, useValue: new NodeTestFileAdapter() }]] });
        return { ctx, runtime: ctx.get(AgentRuntime) };
    }

    @Test('undoTurn reverts the prompt/messages and file work, redo restores both')
    async undoAndRedo() {
        const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'turn-undo-'));
        const filePath = path.join(tmp, 'note.txt');
        await fs.promises.writeFile(filePath, 'original', 'utf8');
        const { ctx, runtime } = await this.createRuntime(tmp, filePath);
        try {
            await runtime.runTurn('s1', 'write it');
            const turnMessages = await runtime.getMessages('s1');
            expect(turnMessages.length).toBeGreaterThan(0);
            expect(await fs.promises.readFile(filePath, 'utf8')).toEqual('updated');

            const undone = await runtime.undoTurn('s1');
            expect(undone).toEqual({ restored: true, prompt: 'write it', files: 1 });
            expect(await runtime.getMessages('s1')).toEqual([]);
            expect(await fs.promises.readFile(filePath, 'utf8')).toEqual('original');

            const redone = await runtime.redoTurn('s1');
            expect(redone).toEqual({ restored: true, prompt: 'write it', files: 1 });
            const restored = await runtime.getMessages('s1');
            expect(restored.length).toEqual(turnMessages.length);
            expect(restored[0].role).toEqual('user');
            expect(restored[0].content).toEqual('write it');
            expect(await fs.promises.readFile(filePath, 'utf8')).toEqual('updated');

            const sessions = ctx.get(SessionStore);
            const replayed = replaySessionMessages(await sessions.listSessionEvents('s1'));
            expect(verifySessionEventReplay(replayed, restored).matches).toEqual(true);
        } finally {
            await ctx.close();
            await fs.promises.rm(tmp, { recursive: true, force: true });
        }
    }

    @Test('sending a new prompt clears the redo branch')
    async newPromptAcceptsRevert() {
        const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'turn-undo-'));
        const filePath = path.join(tmp, 'note.txt');
        await fs.promises.writeFile(filePath, 'original', 'utf8');
        const { ctx, runtime } = await this.createRuntime(tmp, filePath);
        try {
            await runtime.runTurn('s1', 'write it');
            await runtime.undoTurn('s1');
            await runtime.runTurn('s1', 'write again');
            expect((await runtime.redoTurn('s1')).restored).toEqual(false);
            expect((await runtime.getMessages('s1')).length).toBeGreaterThan(0);
        } finally {
            await ctx.close();
            await fs.promises.rm(tmp, { recursive: true, force: true });
        }
    }

    @Test('turn undo and file snapshots survive a process restart')
    async persistsAcrossRestart() {
        const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'turn-undo-persist-'));
        const filePath = path.join(tmp, 'note.txt');
        const dbFile = path.join(tmp, 'agent.db');
        await fs.promises.writeFile(filePath, 'original', 'utf8');
        const create = async () => {
            const tool = new SnapshotWriteTool(filePath);
            const ctx = await Application.run(AgentModule, {
                providers: [
                    ...provideAgentOrm({
                        type: 'sqljs' as any,
                        autoLoadEntities: false as any,
                        synchronize: true,
                        autoSave: true,
                        location: dbFile,
                        entities: [] as any
                    } as any),
                    { provide: ModelAdapter, useValue: new SingleToolCallModelAdapter('snapshot_write') },
                    { provide: ToolRegistry, useValue: new SnapshotWriteRegistry(tool) },
                    { provide: FileAdapter, useValue: new NodeTestFileAdapter() }
                ]
            });
            return { ctx, runtime: ctx.get(AgentRuntime) };
        };
        const first = await create();
        await first.runtime.runTurn('s1', 'write it');
        expect(await fs.promises.readFile(filePath, 'utf8')).toEqual('updated');
        await first.ctx.close();

        const second = await create();
        try {
            const undone = await second.runtime.undoTurn('s1');
            expect(undone).toEqual({ restored: true, prompt: 'write it', files: 1 });
            expect(await second.runtime.getMessages('s1')).toEqual([]);
            expect(await fs.promises.readFile(filePath, 'utf8')).toEqual('original');

            const redone = await second.runtime.redoTurn('s1');
            expect(redone.restored).toEqual(true);
            expect(await fs.promises.readFile(filePath, 'utf8')).toEqual('updated');
        } finally {
            await second.ctx.close();
            await fs.promises.rm(tmp, { recursive: true, force: true });
        }
    }
}
