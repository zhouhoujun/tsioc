/** Copy only bounded diff text from a completed file-tool result. */
export function toolDiffPreview(toolName: string, output: unknown): { fileDiff?: string } {
    if (toolName !== 'edit_file' && toolName !== 'apply_patch') return {};
    const diff = (output as { diff?: unknown } | null)?.diff;
    return typeof diff === 'string' && diff ? { fileDiff: diff.slice(0, 8192) } : {};
}
