import expect = require('expect');
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Suite, Test } from '@tsdi/unit';
import { readWorkspaceProjectMetadata, workspaceInfo, writeWorkspaceProjectMetadata, countUserWorkspaceChanges } from '../src/app-rpc/workspace-info';
import { CORE_EXTRA_CONTRACTS, CORE_EXTRA_CONTRACT_METHOD_IDS } from '../src/app-rpc/rpc-core-contracts';

@Suite('workspace info rpc')
export class WorkspaceInfoTest {
    @Test('reports git state and sanitizes stored metadata')
    async reports(): Promise<void> {
        const base = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-info-'));
        const host: any = { resolveWorkspace: () => base, options: {} };
        try {
            const info = await workspaceInfo(host);
            expect(info.workspace).toEqual(path.resolve(base));
            expect(info.git.available).toEqual(false);
            await fs.mkdir(path.join(base, '.tsdi-agent'), { recursive: true });
            await fs.writeFile(
                path.join(base, '.tsdi-agent', 'project.json'),
                JSON.stringify({ name: ' Demo ', color: 'red', startup: 'x'.repeat(40000), unknown: true }),
                'utf8'
            );
            const metadata = await readWorkspaceProjectMetadata(host);
            expect(metadata.name).toEqual('Demo');
            expect(metadata.color).toBeUndefined();
            expect(metadata.startup?.length).toEqual(32768);
            expect((metadata as any).unknown).toBeUndefined();
        } finally {
            await fs.rm(base, { recursive: true, force: true });
        }
    }

    @Test('counts only user changes, not the agent internals')
    countsChanges(): void {
        const status = [
            ' M README.md',
            '?? .tsdi-agent/project.json',
            '?? .tsdi-agent/settings.json',
            '?? notes.md',
            'R  old.txt -> src/new.ts',
            '?? ".tsdi-agent/command output.json"',
            ''
        ].join('\n');
        expect(countUserWorkspaceChanges(status)).toEqual(3);
        expect(countUserWorkspaceChanges('')).toEqual(0);
    }

    @Test('persists sanitized metadata inside its own workspace')
    async persists(): Promise<void> {
        const base = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-project-'));
        const host: any = { resolveWorkspace: () => base, options: {} };
        try {
            const saved = await writeWorkspaceProjectMetadata(host, { name: 'Project', color: '#AABBCC', icon: 'folder', startup: 'git status' });
            expect(saved).toEqual({ name: 'Project', color: '#aabbcc', icon: 'folder', startup: 'git status' });
            expect(await readWorkspaceProjectMetadata(host)).toEqual(saved);
        } finally {
            await fs.rm(base, { recursive: true, force: true });
        }
    }

    @Test('rejects a workspace outside the configured roots')
    async rejectsOutsideRoots(): Promise<void> {
        const base = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-scope-'));
        const allowed = path.join(base, 'allowed');
        const outside = path.join(base, 'outside');
        await fs.mkdir(allowed);
        await fs.mkdir(outside);
        const host: any = { resolveWorkspace: () => allowed, options: { workspaceRoots: [] } };
        try {
            await expect(workspaceInfo(host, { workspace: outside })).rejects.toThrow(/allowed roots/);
            // The default workspace still works, and a subdirectory of an allowed root is accepted.
            expect((await workspaceInfo(host)).workspace).toEqual(path.resolve(allowed));
            const nested = path.join(allowed, 'nested');
            await fs.mkdir(nested);
            expect((await workspaceInfo(host, { workspace: nested })).workspace).toEqual(path.resolve(nested));
        } finally {
            await fs.rm(base, { recursive: true, force: true });
        }
    }

    @Test('registers info and project metadata contracts')
    async contracts(): Promise<void> {
        const base = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-contract-'));
        try {
            expect(CORE_EXTRA_CONTRACT_METHOD_IDS).toContain('workspace.info');
            expect(CORE_EXTRA_CONTRACT_METHOD_IDS).toContain('workspace.project.get');
            expect(CORE_EXTRA_CONTRACT_METHOD_IDS).toContain('workspace.project.set');
            const info = CORE_EXTRA_CONTRACTS.find(item => item.method === 'workspace.info')!;
            const get = CORE_EXTRA_CONTRACTS.find(item => item.method === 'workspace.project.get')!;
            const set = CORE_EXTRA_CONTRACTS.find(item => item.method === 'workspace.project.set')!;
            const host: any = { resolveWorkspace: () => base, options: {} };
            expect((await info.handler({ host, params: {} } as any)).workspace).toEqual(path.resolve(base));
            expect(await get.handler({ host, params: {} } as any)).toEqual({});
            expect(await set.handler({ host, params: { metadata: { name: 'x' } } } as any)).toEqual({ name: 'x' });
            expect(await get.handler({ host, params: {} } as any)).toEqual({ name: 'x' });
        } finally {
            await fs.rm(base, { recursive: true, force: true });
        }
    }
}
