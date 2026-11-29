/**
 * Attachment type table shared by every host.
 *
 * The terminal resolves `/attach <path>` through the file adapter; the browser
 * receives a `File` from drag/drop or the clipboard. Both must agree on which
 * files are attachments and what media type they carry, so the table lives here
 * instead of being re-declared per platform.
 */

export type AgentConsoleAttachmentKind = 'image' | 'file';

export interface AgentConsoleAttachmentType {
    kind: AgentConsoleAttachmentKind;
    mediaType: string;
}

/** Images the model adapters accept as `image` parts. */
export const AGENT_CONSOLE_IMAGE_MIME_TYPES: Readonly<Record<string, string>> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.bmp': 'image/bmp',
    '.ico': 'image/x-icon'
};

/** Documents forwarded as `file` parts (text/pdf payloads). */
export const AGENT_CONSOLE_DOCUMENT_MIME_TYPES: Readonly<Record<string, string>> = {
    '.txt': 'text/plain',
    '.csv': 'text/csv',
    '.json': 'application/json',
    '.jsonl': 'application/x-ndjson',
    '.yaml': 'text/yaml',
    '.yml': 'text/yaml',
    '.xml': 'application/xml',
    '.html': 'text/html',
    '.htm': 'text/html',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.ts': 'text/typescript',
    '.md': 'text/markdown',
    '.pdf': 'application/pdf'
};

/** Classify a file by name (browser drops often carry a weak/empty MIME). */
export function resolveAgentConsoleAttachmentType(fileName: string): AgentConsoleAttachmentType | undefined {
    const normalized = String(fileName || '').trim().toLowerCase();
    for (const extension of Object.keys(AGENT_CONSOLE_IMAGE_MIME_TYPES)) {
        if (normalized.endsWith(extension)) {
            return { kind: 'image', mediaType: AGENT_CONSOLE_IMAGE_MIME_TYPES[extension] };
        }
    }
    for (const extension of Object.keys(AGENT_CONSOLE_DOCUMENT_MIME_TYPES)) {
        if (normalized.endsWith(extension)) {
            return { kind: 'file', mediaType: AGENT_CONSOLE_DOCUMENT_MIME_TYPES[extension] };
        }
    }
    return undefined;
}

/** Extensions attachments accept, surfaced so a rejected file says what works. */
export function supportedAgentConsoleAttachmentFormats(): string {
    return Object.keys({ ...AGENT_CONSOLE_IMAGE_MIME_TYPES, ...AGENT_CONSOLE_DOCUMENT_MIME_TYPES })
        .map(extension => extension.replace(/^\./, ''))
        .sort()
        .join(', ');
}
