import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    buildApprovalDiffPreview,
    MAX_APPROVAL_DIFF_PREVIEW_CHARS
} from '../src/tools/approval-diff-preview';

@Suite('approval diff preview')
export class ApprovalDiffPreviewTest {
    @Test('edit_file builds a unified diff from the exact replacement')
    editFile() {
        const diff = buildApprovalDiffPreview('edit_file', {
            path: 'src/app.ts',
            oldString: 'const x = 1;',
            newString: 'const x = 2;'
        });
        expect(diff).toEqual([
            '--- a/src/app.ts',
            '+++ b/src/app.ts',
            '-const x = 1;',
            '+const x = 2;'
        ].join('\n'));
    }

    @Test('apply_patch converts minidiff file markers into unified sections')
    applyPatch() {
        const diff = buildApprovalDiffPreview('apply_patch', {
            patch: [
                '*** Begin Patch',
                '*** Update File: src/app.ts',
                '@@',
                '-alpha',
                '+ALPHA',
                '*** End Patch'
            ].join('\n')
        });
        expect(diff).toContain('diff --git a/src/app.ts b/src/app.ts');
        expect(diff).toContain('--- a/src/app.ts');
        expect(diff).toContain('+++ b/src/app.ts');
        expect(diff).toContain('-alpha');
        expect(diff).toContain('+ALPHA');
        expect(diff).not.toContain('*** Begin Patch');
    }

    @Test('apply_patch marks added and deleted files with /dev/null')
    addAndDelete() {
        const diff = buildApprovalDiffPreview('apply_patch', {
            patch: [
                '*** Begin Patch',
                '*** Add File: notes.md',
                '+hello',
                '*** Delete File: old.md',
                '-bye',
                '*** End Patch'
            ].join('\n')
        });
        expect(diff).toContain('--- /dev/null');
        expect(diff).toContain('+++ b/notes.md');
        expect(diff).toContain('--- a/old.md');
        expect(diff).toContain('+++ /dev/null');
    }

    @Test('non-file tools and empty inputs have no preview')
    none() {
        expect(buildApprovalDiffPreview('shell', { command: 'npm test' })).toBeUndefined();
        expect(buildApprovalDiffPreview('edit_file', { path: '', oldString: '', newString: '' })).toBeUndefined();
        expect(buildApprovalDiffPreview('apply_patch', { patch: '' })).toBeUndefined();
    }

    @Test('previews are bounded before they cross the event boundary')
    bounded() {
        const oldString = Array.from({ length: 5000 }, (_, index) => `old ${index}`).join('\n');
        const diff = buildApprovalDiffPreview('edit_file', {
            path: 'src/big.ts', oldString, newString: `${oldString}\nnew`
        });
        expect(diff!.length).toBeLessThanOrEqual(MAX_APPROVAL_DIFF_PREVIEW_CHARS + '...[truncated]'.length);
        expect(diff!.endsWith('...[truncated]')).toEqual(true);
    }
}
