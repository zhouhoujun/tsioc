/**
 * Trigger a browser file download from an exported transcript or attachment.
 * Shared by the shell session menu and the console `/export` command so both
 * deliver the same bytes/name to the user's machine.
 */
export function downloadAgentWebFile(fileName: string, content: string, contentType = 'application/octet-stream'): void {
    const doc = (globalThis as { document?: Document }).document;
    if (!doc?.createElement || !doc.body) {
        throw new Error('Downloads are unavailable in this host.');
    }
    const blob = new Blob([content], { type: contentType });
    const url = URL.createObjectURL(blob);
    const link = doc.createElement('a');
    link.href = url;
    link.download = fileName;
    link.rel = 'noopener';
    doc.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
