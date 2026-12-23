export type WorkspaceDiffTone = 'add' | 'del' | 'hunk' | 'meta' | 'context';

export interface WorkspaceDiffRow {
    text: string;
    tone: WorkspaceDiffTone;
    hunkHeader: boolean;
    hunk: string;
}

/** Flatten a unified diff into renderable rows, attaching each hunk's patch. */
export function buildWorkspaceDiffRows(diff: string | undefined): WorkspaceDiffRow[] {
    const lines = String(diff || '').split('\n');
    const rows = lines.map(line => ({
        text: line,
        tone: (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff ') || line.startsWith('index ')
            ? 'meta'
            : line.startsWith('@@')
                ? 'hunk'
                : line.startsWith('+')
                    ? 'add'
                    : line.startsWith('-')
                        ? 'del'
                        : 'context') as WorkspaceDiffTone,
        hunkHeader: line.startsWith('@@'),
        hunk: ''
    }));
    const starts = rows.map((row, index) => row.hunkHeader ? index : -1).filter(index => index >= 0);
    starts.forEach((start, index) => {
        const end = starts[index + 1] ?? rows.length;
        rows[start].hunk = lines.slice(start, end).join('\n');
    });
    return rows;
}
