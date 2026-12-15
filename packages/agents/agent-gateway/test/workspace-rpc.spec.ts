import expect = require('expect');
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Suite, Test } from '@tsdi/unit';
import { createWorkspaceDirectory, createWorkspaceFile, deleteWorkspaceFile, listWorkspacePath, listWorkspaceTrash, moveWorkspacePath, purgeWorkspaceTrash, readWorkspaceFile, renameWorkspaceFile, restoreWorkspaceTrash, searchWorkspaceContent, searchWorkspaceFiles, searchWorkspaceSymbols, statWorkspacePath, writeWorkspaceFile } from '../src/app-rpc/workspace-rpc';
import { browseWorkspaceRoot } from '../src/app-rpc/workspace-browse';

@Suite('workspace filesystem rpc')
export class WorkspaceRpcTest {
    protected async withWorkspace(run: (host: any, root: string) => Promise<void>): Promise<void> {
        const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-rpc-'));
        try {
            await run({ resolveWorkspace: () => root }, root);
        } finally {
            await fs.rm(root, { recursive: true, force: true });
        }
    }

    @Test('lists, stats and reads files inside the workspace')
    async readsWorkspace() {
        await this.withWorkspace(async (host, root) => {
            await fs.mkdir(path.join(root, 'src'));
            await fs.writeFile(path.join(root, 'src', 'app.ts'), 'export const answer = 42;\n');
            const stat = await statWorkspacePath(host, { path: 'src/app.ts' });
            expect(stat.kind).toEqual('file');
            const list = await listWorkspacePath(host, { path: 'src' });
            expect(list.map((entry: any) => entry.name)).toEqual(['app.ts']);
            const file = await readWorkspaceFile(host, { path: path.join(root, 'src', 'app.ts') });
            expect(file.content).toEqual('export const answer = 42;\n');
            expect(file.binary).toEqual(false);
        });
    }

    @Test('browses allowed workspace roots without escaping them')
    async browsesRoots() {
        const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-browse-'));
        const extra = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-browse-extra-'));
        const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-browse-outside-'));
        try {
            await fs.mkdir(path.join(root, 'apps', 'web'), { recursive: true });
            await fs.mkdir(path.join(root, '.tsdi-agent'));
            await fs.mkdir(path.join(extra, 'docs'));
            await fs.symlink(outside, path.join(root, 'link'));
            const host: any = {
                resolveWorkspace: () => root,
                options: { workspaceRoots: [extra] }
            };
            const top = await browseWorkspaceRoot(host, { root, path: '.' });
            expect(top.path).toEqual('');
            expect(top.entries.map((entry: any) => entry.name)).toEqual(['apps']);
            const apps = await browseWorkspaceRoot(host, { root, path: 'apps' });
            expect(apps.path).toEqual('apps');
            expect(apps.entries).toEqual([{ name: 'web', path: 'apps/web' }]);
            const siblings = await browseWorkspaceRoot(host, { root: extra, path: '.' });
            expect(siblings.entries).toEqual([{ name: 'docs', path: 'docs' }]);
            await expect(browseWorkspaceRoot(host, { root: outside, path: '.' })).rejects.toThrow();
            await expect(browseWorkspaceRoot(host, { root, path: '../outside' })).rejects.toThrow();
            await expect(browseWorkspaceRoot(host, { root, path: '.tsdi-agent' })).rejects.toThrow();
            await expect(browseWorkspaceRoot(host, { root, path: 'link' })).rejects.toThrow();
        } finally {
            await fs.rm(root, { recursive: true, force: true });
            await fs.rm(extra, { recursive: true, force: true });
            await fs.rm(outside, { recursive: true, force: true });
        }
    }

    @Test('operates inside additional allowed roots')
    async additionalRoots() {
        const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-default-'));
        const extra = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-extra-'));
        try {
            await fs.mkdir(path.join(extra, '.tsdi-agent'));
            await fs.writeFile(path.join(extra, 'README.md'), 'extra\n');
            const host: any = { resolveWorkspace: () => root, options: { workspaceRoots: [extra] } };
            const stat = await statWorkspacePath(host, { path: extra });
            expect(stat.kind).toEqual('directory');
            const file = await readWorkspaceFile(host, { path: path.join(extra, 'README.md') });
            expect(file.content).toEqual('extra\n');
            const created = await createWorkspaceFile(host, { path: path.join(extra, 'next.ts') });
            expect(created.created).toEqual(true);
            await expect(readWorkspaceFile(host, { path: path.join(extra, '.tsdi-agent', 'x') })).rejects.toThrow();
            await expect(statWorkspacePath(host, { path: path.join(extra, '..', 'outside') })).rejects.toThrow();
        } finally {
            await fs.rm(root, { recursive: true, force: true });
            await fs.rm(extra, { recursive: true, force: true });
        }
    }

    @Test('rejects traversal, private storage and symlink escapes')
    async rejectsEscapes() {
        const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-outside-'));
        try {
            await fs.writeFile(path.join(outside, 'secret.txt'), 'secret');
            await this.withWorkspace(async (host, root) => {
                await fs.mkdir(path.join(root, '.tsdi-agent'));
                await fs.writeFile(path.join(root, '.tsdi-agent', 'settings.json'), '{}');
                await fs.symlink(outside, path.join(root, 'link'));
                await expect(statWorkspacePath(host, { path: '../outside' })).rejects.toThrow();
                await expect(readWorkspaceFile(host, { path: '.tsdi-agent/settings.json' })).rejects.toThrow();
                await expect(readWorkspaceFile(host, { path: 'link/secret.txt' })).rejects.toThrow();
            });
        } finally {
            await fs.rm(outside, { recursive: true, force: true });
        }
    }

    @Test('writes text files with an optional mtime guard')
    async writesFiles() {
        await this.withWorkspace(async (host, root) => {
            await fs.writeFile(path.join(root, 'app.ts'), 'before');
            const first = await readWorkspaceFile(host, { path: 'app.ts' });
            const written = await writeWorkspaceFile(host, { path: 'app.ts', content: 'after', expectedMtimeMs: first.updatedAt });
            expect(written.written).toEqual(true);
            expect((await readWorkspaceFile(host, { path: 'app.ts' })).content).toEqual('after');
            // The guard tolerates ±1ms. A write that lands in the same
            // millisecond as the baseline keeps the mtime identical, so use a
            // clearly older expectation to assert the rejection deterministically.
            await expect(writeWorkspaceFile(host, { path: 'app.ts', content: 'stale', expectedMtimeMs: first.updatedAt - 5000 })).rejects.toThrow();
            expect((await readWorkspaceFile(host, { path: 'app.ts' })).content).toEqual('after');
        });
    }

    @Test('refuses writes to paths outside the workspace and through symlinks')
    async rejectsWrites() {
        const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-write-outside-'));
        try {
            await fs.writeFile(path.join(outside, 'secret.txt'), 'secret');
            await this.withWorkspace(async (host, root) => {
                await fs.symlink(path.join(outside, 'secret.txt'), path.join(root, 'link.txt'));
                await expect(writeWorkspaceFile(host, { path: '../outside.txt', content: 'x' })).rejects.toThrow();
                await expect(writeWorkspaceFile(host, { path: 'link.txt', content: 'x' })).rejects.toThrow();
                expect(await fs.readFile(path.join(outside, 'secret.txt'), 'utf8')).toEqual('secret');
            });
        } finally {
            await fs.rm(outside, { recursive: true, force: true });
        }
    }

    @Test('creates, renames and deletes files inside the workspace')
    async managesFiles() {
        await this.withWorkspace(async (host, root) => {
            const created = await createWorkspaceFile(host, { path: 'new.ts' });
            expect(created.created).toEqual(true);
            await expect(createWorkspaceFile(host, { path: 'new.ts' })).rejects.toThrow();
            const renamed = await renameWorkspaceFile(host, { from: 'new.ts', to: 'renamed.ts' });
            expect(renamed.renamed).toEqual(true);
            expect(await fs.readFile(path.join(root, 'renamed.ts'), 'utf8')).toEqual('');
            await deleteWorkspaceFile(host, { path: 'renamed.ts' });
            await expect(fs.stat(path.join(root, 'renamed.ts'))).rejects.toThrow();
            const folder = await createWorkspaceDirectory(host, { path: 'components' });
            expect(folder.created).toEqual(true);
            await expect(createWorkspaceDirectory(host, { path: 'components' })).rejects.toThrow();
            await createWorkspaceFile(host, { path: 'components/button.ts' });
        });
    }

    @Test('moves deleted files and directories to trash and restores them')
    async trashesAndRestores() {
        await this.withWorkspace(async (host, root) => {
            await fs.mkdir(path.join(root, 'src', 'nested'), { recursive: true });
            await fs.writeFile(path.join(root, 'src', 'nested', 'app.ts'), 'export const answer = 42;\n');
            const deleted = await deleteWorkspaceFile(host, { path: 'src' });
            expect(deleted.deleted).toEqual(true);
            expect(deleted.kind).toEqual('directory');
            await expect(fs.stat(path.join(root, 'src'))).rejects.toThrow();
            let trash = await listWorkspaceTrash(host);
            expect(trash.length).toEqual(1);
            expect(trash[0].kind).toEqual('directory');
            expect(trash[0].name).toEqual('src');
            expect(trash[0].originalPath).toEqual('src');

            const restored = await restoreWorkspaceTrash(host, { id: trash[0].id });
            expect(restored.restored).toEqual(true);
            expect(await fs.readFile(path.join(root, 'src', 'nested', 'app.ts'), 'utf8')).toContain('42');
            trash = await listWorkspaceTrash(host);
            expect(trash).toEqual([]);
            await expect(restoreWorkspaceTrash(host, { id: deleted.trashId })).rejects.toThrow();

            await deleteWorkspaceFile(host, { path: 'src/nested/app.ts' });
            trash = await listWorkspaceTrash(host);
            expect(trash.length).toEqual(1);
            expect(trash[0].kind).toEqual('file');
            await expect(deleteWorkspaceFile(host, { path: '.' })).rejects.toThrow(/workspace root/);
        });
    }

    @Test('purges one trash entry and empties the trash')
    async purgesTrash() {
        await this.withWorkspace(async (host, root) => {
            await fs.writeFile(path.join(root, 'a.ts'), 'a');
            await fs.writeFile(path.join(root, 'b.ts'), 'b');
            await deleteWorkspaceFile(host, { path: 'a.ts' });
            await deleteWorkspaceFile(host, { path: 'b.ts' });
            let trash = await listWorkspaceTrash(host);
            expect(trash.length).toEqual(2);
            await purgeWorkspaceTrash(host, { id: trash[0].id });
            trash = await listWorkspaceTrash(host);
            expect(trash.length).toEqual(1);
            await purgeWorkspaceTrash(host, {});
            expect(await listWorkspaceTrash(host)).toEqual([]);
            await expect(purgeWorkspaceTrash(host, { id: '../escape' })).rejects.toThrow(/valid trash entry id/);
        });
    }

    @Test('moves files and directories and rejects unsafe moves')
    async movesPaths() {
        await this.withWorkspace(async (host, root) => {
            await fs.mkdir(path.join(root, 'src', 'nested'), { recursive: true });
            await fs.writeFile(path.join(root, 'src', 'app.ts'), 'app');
            const moved = await moveWorkspacePath(host, { from: 'src/app.ts', to: 'src/main.ts' });
            expect(moved.moved).toEqual(true);
            expect(await fs.readFile(path.join(root, 'src', 'main.ts'), 'utf8')).toEqual('app');
            const unchanged = await moveWorkspacePath(host, { from: 'src/main.ts', to: 'src/main.ts' });
            expect(unchanged.moved).toEqual(false);
            await createWorkspaceDirectory(host, { path: 'dest' });
            await expect(moveWorkspacePath(host, { from: 'src/main.ts', to: 'dest' })).rejects.toThrow(/destination already exists/i);
            await expect(moveWorkspacePath(host, { from: 'src/main.ts', to: 'missing/main.ts' })).rejects.toThrow(/parent directory/);
            await expect(moveWorkspacePath(host, { from: 'src', to: 'src/nested/src' })).rejects.toThrow(/inside itself/);
            await expect(moveWorkspacePath(host, { from: 'src', to: 'dest' })).rejects.toThrow(/destination already exists/i);
            const movedDir = await moveWorkspacePath(host, { from: 'src', to: 'moved' });
            expect(movedDir.kind).toEqual('directory');
            expect(await fs.readFile(path.join(root, 'moved', 'main.ts'), 'utf8')).toEqual('app');
        });
    }

    @Test('rejects file management through symlinks and private paths')
    async rejectsManagementEscapes() {
        const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-manage-outside-'));
        try {
            await fs.writeFile(path.join(outside, 'secret.txt'), 'secret');
            await this.withWorkspace(async (host, root) => {
                await fs.symlink(path.join(outside, 'secret.txt'), path.join(root, 'link.txt'));
                await expect(createWorkspaceFile(host, { path: '.tsdi-agent/new.txt' })).rejects.toThrow();
                await expect(createWorkspaceFile(host, { path: '../escape.txt' })).rejects.toThrow();
                await expect(deleteWorkspaceFile(host, { path: 'link.txt' })).rejects.toThrow();
                await expect(renameWorkspaceFile(host, { from: 'link.txt', to: 'moved.txt' })).rejects.toThrow();
                expect(await fs.readFile(path.join(outside, 'secret.txt'), 'utf8')).toEqual('secret');
            });
        } finally {
            await fs.rm(outside, { recursive: true, force: true });
        }
    }

    @Test('searches file paths while skipping private and build directories')
    async searchesFiles() {
        await this.withWorkspace(async (host, root) => {
            await fs.mkdir(path.join(root, 'src'));
            await fs.mkdir(path.join(root, 'node_modules'));
            await fs.mkdir(path.join(root, '.tsdi-agent'));
            await fs.writeFile(path.join(root, 'src', 'auth-service.ts'), '');
            await fs.writeFile(path.join(root, 'README.md'), '');
            await fs.writeFile(path.join(root, 'node_modules', 'auth.js'), '');
            await fs.writeFile(path.join(root, '.tsdi-agent', 'auth.json'), '');
            const results = await searchWorkspaceFiles(host, { query: 'auth' });
            expect(results.sort()).toEqual(['src/auth-service.ts']);
            await fs.writeFile(path.join(root, 'src', 'auth-service.ts'), 'export const authToken = 1;\n');
            const content = await searchWorkspaceContent(host, { query: 'authtoken' });
            expect(content).toEqual([{ path: 'src/auth-service.ts', line: 1, text: 'export const authToken = 1;' }]);
        });
    }

    @Test('searches declarations across code files only')
    async searchesSymbols() {
        await this.withWorkspace(async (host, root) => {
            await fs.mkdir(path.join(root, 'src'));
            await fs.mkdir(path.join(root, 'node_modules'));
            await fs.writeFile(path.join(root, 'src', 'auth.ts'), [
                'export class AuthService {}',
                'export function login() {}',
                'const helper = 1;'
            ].join('\n'));
            await fs.writeFile(path.join(root, 'src', 'auth.md'), 'class AuthDoc {}');
            await fs.writeFile(path.join(root, 'node_modules', 'auth.js'), 'class AuthHidden {}');
            const results = await searchWorkspaceSymbols(host, { query: 'auth' });
            expect(results).toEqual([{ path: 'src/auth.ts', line: 1, kind: 'class', name: 'AuthService' }]);
            expect(await searchWorkspaceSymbols(host, { query: '' })).toEqual([]);
            const limited = await searchWorkspaceSymbols(host, { query: 'a', limit: 1 });
            expect(limited.length).toEqual(1);
        });
    }

    @Test('caps reads and marks binary content')    async capsAndBinary() {
        await this.withWorkspace(async (host, root) => {
            await fs.writeFile(path.join(root, 'long.txt'), 'abcdefghij');
            await fs.writeFile(path.join(root, 'binary.bin'), Buffer.from([1, 0, 2, 3]));
            const truncated = await readWorkspaceFile(host, { path: 'long.txt', maxBytes: 4 });
            expect(truncated.content).toEqual('abcd');
            expect(truncated.truncated).toEqual(true);
            const binary = await readWorkspaceFile(host, { path: 'binary.bin' });
            expect(binary.binary).toEqual(true);
            expect(binary.content).toEqual('');
        });
    }
}
