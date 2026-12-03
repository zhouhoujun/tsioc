import expect = require('expect');
import { execFileSync } from 'child_process';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Suite, Test } from '@tsdi/unit';
import { diffWorkspaceFiles, parseWorkspaceDiff } from '../src/app-rpc/workspace-diff';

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
