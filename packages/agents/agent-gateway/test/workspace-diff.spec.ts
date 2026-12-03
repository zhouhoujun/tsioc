import expect = require('expect');
import { execFileSync } from 'child_process';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Suite, Test } from '@tsdi/unit';
import { commitWorkspace, diffWorkspaceFiles, parseWorkspaceDiff, revertWorkspaceHunk, stageWorkspaceFile, stageWorkspaceHunk, unstageWorkspaceFile, unstageWorkspaceHunk } from '../src/app-rpc/workspace-diff';

function git(cwd: string, args: string[]): void {
    execFileSync('git', args, { cwd, stdio: 'ignore' });
}

@Suite('workspace diff rpc')
export class WorkspaceDiffTest {
    @Test('parses modified, added and deleted file chunks')
    parsesDiff() {
        const text = [
            'diff --git a/src/app.ts b/src/app.ts',
            '--- a/src/app.ts',
            '+++ b/src/app.ts',
            '@@ -1 +1 @@',
            '-old',
            '+new',
            'diff --git a/added.ts b/added.ts',
            'new file mode 100644',
            '--- /dev/null',
            '+++ b/added.ts',
            '@@ -0,0 +1 @@',
            '+hello'
        ].join('\n');
        const files = parseWorkspaceDiff(text);
        expect(files.map(file => file.path)).toEqual(['src/app.ts', 'added.ts']);
        expect(files[0].status).toEqual('modified');
        expect(files[0].additions).toEqual(1);
        expect(files[0].deletions).toEqual(1);
        expect(files[1].status).toEqual('added');
    }

    @Test('returns tracked changes and untracked files from git')
    async readsRepository() {
        const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-diff-'));
        try {
            git(root, ['init']);
            git(root, ['config', 'user.email', 'test@example.com']);
            git(root, ['config', 'user.name', 'Test']);
            await fs.writeFile(path.join(root, 'app.ts'), 'before');
            git(root, ['add', '.']);
            git(root, ['commit', '-m', 'init']);
            await fs.writeFile(path.join(root, 'app.ts'), 'after');
            await fs.writeFile(path.join(root, 'new.ts'), 'new');
            await fs.mkdir(path.join(root, '.tsdi-agent'));
            await fs.writeFile(path.join(root, '.tsdi-agent', 'settings.json'), '{}');
            const result = await diffWorkspaceFiles({ resolveWorkspace: () => root }, {});
            expect(result.available).toEqual(true);
            expect(result.files.map(file => file.status).sort()).toEqual(['modified', 'untracked']);
            expect(result.files.some(file => file.path.startsWith('.tsdi-agent'))).toEqual(false);
            const modified = result.files.find(file => file.path === 'app.ts');
            expect(modified?.additions).toEqual(1);
            expect(modified?.deletions).toEqual(1);
        } finally {
            await fs.rm(root, { recursive: true, force: true });
        }
    }

    @Test('reverts a single hunk without touching other changes')
    async revertsHunk() {
        const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-hunk-'));
        try {
            git(root, ['init']);
            git(root, ['config', 'user.email', 'test@example.com']);
            git(root, ['config', 'user.name', 'Test']);
            const original = Array.from({ length: 12 }, (_, index) => `line ${index + 1}`).join('\n') + '\n';
            await fs.writeFile(path.join(root, 'app.txt'), original);
            git(root, ['add', '.']);
            git(root, ['commit', '-m', 'init']);
            const changed = original.replace('line 2', 'line 2 changed').replace('line 11', 'line 11 changed');
            await fs.writeFile(path.join(root, 'app.txt'), changed);
            const diff = await diffWorkspaceFiles({ resolveWorkspace: () => root }, {});
            const file = diff.files.find(item => item.path === 'app.txt');
            expect(file).toBeTruthy();
            const hunks = String(file?.diff || '').split(/\n(?=@@ )/);
            expect(hunks.length).toBeGreaterThan(1);
            await revertWorkspaceHunk({ resolveWorkspace: () => root }, { path: 'app.txt', hunk: hunks[2] });
            const content = await fs.readFile(path.join(root, 'app.txt'), 'utf8');
            expect(content).toContain('line 2 changed');
            expect(content).not.toContain('line 11 changed');
        } finally {
            await fs.rm(root, { recursive: true, force: true });
        }
    }

    @Test('stages and unstages a single hunk')
    async stagesHunk() {
        const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-stage-'));
        try {
            git(root, ['init']);
            git(root, ['config', 'user.email', 'test@example.com']);
            git(root, ['config', 'user.name', 'Test']);
            const original = Array.from({ length: 12 }, (_, index) => `line ${index + 1}`).join('\n') + '\n';
            await fs.writeFile(path.join(root, 'app.txt'), original);
            git(root, ['add', '.']);
            git(root, ['commit', '-m', 'init']);
            const changed = original.replace('line 2', 'line 2 changed').replace('line 11', 'line 11 changed');
            await fs.writeFile(path.join(root, 'app.txt'), changed);
            const diff = await diffWorkspaceFiles({ resolveWorkspace: () => root }, {});
            const file = diff.files.find(item => item.path === 'app.txt');
            const hunks = String(file?.diff || '').split(/\n(?=@@ )/);
            await stageWorkspaceHunk({ resolveWorkspace: () => root }, { path: 'app.txt', hunk: hunks[1] });
            const staged = await diffWorkspaceFiles({ resolveWorkspace: () => root }, { staged: true });
            expect(staged.files.some(item => item.path === 'app.txt')).toEqual(true);
            const unstaged = await diffWorkspaceFiles({ resolveWorkspace: () => root }, {});
            expect(unstaged.files.some(item => item.path === 'app.txt')).toEqual(true);
            await unstageWorkspaceHunk({ resolveWorkspace: () => root }, { path: 'app.txt', hunk: String(staged.files.find(item => item.path === 'app.txt')?.diff || '').split(/\n(?=@@ )/)[1] });
            const after = await diffWorkspaceFiles({ resolveWorkspace: () => root }, { staged: true });
            expect(after.files.some(item => item.path === 'app.txt')).toEqual(false);
        } finally {
            await fs.rm(root, { recursive: true, force: true });
        }
    }

    @Test('stages and unstages a whole file')
    async stagesFile() {
        const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-stage-file-'));
        try {
            git(root, ['init']);
            git(root, ['config', 'user.email', 'test@example.com']);
            git(root, ['config', 'user.name', 'Test']);
            await fs.writeFile(path.join(root, 'app.txt'), 'before\n');
            git(root, ['add', '.']);
            git(root, ['commit', '-m', 'init']);
            await fs.writeFile(path.join(root, 'app.txt'), 'after\n');
            await stageWorkspaceFile({ resolveWorkspace: () => root }, { path: 'app.txt' });
            const staged = await diffWorkspaceFiles({ resolveWorkspace: () => root }, { staged: true });
            expect(staged.files.some(file => file.path === 'app.txt')).toEqual(true);
            await unstageWorkspaceFile({ resolveWorkspace: () => root }, { path: 'app.txt' });
            const after = await diffWorkspaceFiles({ resolveWorkspace: () => root }, { staged: true });
            expect(after.files.some(file => file.path === 'app.txt')).toEqual(false);
        } finally {
            await fs.rm(root, { recursive: true, force: true });
        }
    }

    @Test('commits staged changes with the provided message')
    async commits() {
        const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-commit-'));
        try {
            git(root, ['init']);
            git(root, ['config', 'user.email', 'test@example.com']);
            git(root, ['config', 'user.name', 'Test']);
            await fs.writeFile(path.join(root, 'app.txt'), 'before\n');
            git(root, ['add', '.']);
            git(root, ['commit', '-m', 'init']);
            await fs.writeFile(path.join(root, 'app.txt'), 'after\n');
            await stageWorkspaceFile({ resolveWorkspace: () => root }, { path: 'app.txt' });
            const result = await commitWorkspace({ resolveWorkspace: () => root }, { message: 'update app' });
            expect(result.committed).toEqual(true);
            expect(result.hash.length).toBeGreaterThan(0);
            expect(execFileSync('git', ['log', '-1', '--pretty=%s'], { cwd: root, encoding: 'utf8' }).trim()).toEqual('update app');
            await expect(commitWorkspace({ resolveWorkspace: () => root }, { message: '' })).rejects.toThrow();
        } finally {
            await fs.rm(root, { recursive: true, force: true });
        }
    }

    @Test('reports a non-git workspace as unavailable')
    async nonGit() {
        const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-workspace-nogit-'));
        try {
            await fs.writeFile(path.join(root, 'app.ts'), 'content');
            const result = await diffWorkspaceFiles({ resolveWorkspace: () => root }, {});
            expect(result.available).toEqual(false);
            expect(result.files).toEqual([]);
        } finally {
            await fs.rm(root, { recursive: true, force: true });
        }
    }
}
