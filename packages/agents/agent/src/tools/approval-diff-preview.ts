/** Bounded diff text attached to an approval request before the tool runs. */
export const MAX_APPROVAL_DIFF_PREVIEW_CHARS = 8192;

/**
 * Build a preview of the change a file tool is about to make.
 *
 * Approval happens before `invoke`, so the completed-tool `diff` is not
 * available yet. `edit_file` carries the exact old/new text and `apply_patch`
 * carries the minidiff; both can be rendered truthfully from the input alone.
 * Non-file tools return `undefined` and keep their command/path summary.
 */
export function buildApprovalDiffPreview(toolName: string, input: any): string | undefined {
    if (toolName === 'edit_file') {
        return bounded(buildEditFileDiff(input));
    }
    if (toolName === 'apply_patch') {
        return bounded(minidiffToUnifiedPatch(input?.patch));
    }
    return undefined;
}

function buildEditFileDiff(input: any): string | undefined {
    const path: string = typeof input?.path === 'string' ? input.path.trim() : '';
    const oldText: string = typeof input?.oldString === 'string' ? input.oldString : '';
    const newText: string = typeof input?.newString === 'string' ? input.newString : '';
    if (!path || (!oldText && !newText)) {
        return undefined;
    }
    const oldLines = oldText.replace(/\r\n/g, '\n').split('\n');
    const newLines = newText.replace(/\r\n/g, '\n').split('\n');
    return [
        `--- a/${path}`,
        `+++ b/${path}`,
        ...oldLines.map(line => `-${line}`),
        ...newLines.map(line => `+${line}`)
    ].join('\n');
}

function minidiffToUnifiedPatch(patch: unknown): string | undefined {
    const lines = String(patch || '').replace(/\r\n/g, '\n').split('\n');
    if (!lines.some(line => /^\*\*\* (?:Begin Patch|Update File: |Add File: |Delete File: )/.test(line))) {
        return undefined;
    }
    const output: string[] = [];
    const pushHeader = (path: string, mode: 'update' | 'add' | 'delete') => {
        output.push(`diff --git a/${path} b/${path}`);
        output.push(mode === 'add' ? '--- /dev/null' : `--- a/${path}`);
        output.push(mode === 'delete' ? '+++ /dev/null' : `+++ b/${path}`);
    };
    for (const line of lines) {
        const update = /^\*\*\* Update File: (.+)$/.exec(line);
        if (update) {
            pushHeader(update[1].trim(), 'update');
            continue;
        }
        const add = /^\*\*\* Add File: (.+)$/.exec(line);
        if (add) {
            pushHeader(add[1].trim(), 'add');
            continue;
        }
        const remove = /^\*\*\* Delete File: (.+)$/.exec(line);
        if (remove) {
            pushHeader(remove[1].trim(), 'delete');
            continue;
        }
        if (/^\*\*\* (?:Begin Patch|End Patch|Move to: )/.test(line)) {
            continue;
        }
        output.push(line);
    }
    return output.length ? output.join('\n') : undefined;
}

function bounded(value: string | undefined): string | undefined {
    if (!value) {
        return undefined;
    }
    return value.length > MAX_APPROVAL_DIFF_PREVIEW_CHARS
        ? `${value.slice(0, MAX_APPROVAL_DIFF_PREVIEW_CHARS)}...[truncated]`
        : value;
}
