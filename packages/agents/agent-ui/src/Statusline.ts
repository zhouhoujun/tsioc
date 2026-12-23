import { FileAdapter } from '@tsdi/common';
import { Injectable, Optional } from '@tsdi/ioc';
import { PathProvider, resolveDirectory, resolveStoreFile } from './PathProvider';

export const CONSOLE_STATUSLINE_FIELDS = [
    'model',
    'context',
    'git-branch',
    'tokens',
    'session',
    'workspace',
    'agent'
] as const;

export type StatuslineField = typeof CONSOLE_STATUSLINE_FIELDS[number];

export const defaultStatusline: StatuslineField[] = [...CONSOLE_STATUSLINE_FIELDS];

export function isStatuslineField(value: string): value is StatuslineField {
    return (CONSOLE_STATUSLINE_FIELDS as readonly string[]).includes(value);
}

export function normalizeStatusline(fields?: string[] | null): StatuslineField[] {
    if (!Array.isArray(fields)) {
        return [...defaultStatusline];
    }
    const seen = new Set<string>();
    const normalized: StatuslineField[] = [];
    for (const raw of fields) {
        const field = String(raw || '').trim().toLowerCase();
        if (!isStatuslineField(field) || seen.has(field)) {
            continue;
        }
        seen.add(field);
        normalized.push(field);
    }
    return normalized;
}

@Injectable()
export class StatuslineStore {
    constructor(@Optional() private fileAdapter?: FileAdapter | null, @Optional() private paths?: PathProvider | null) {}

    async load(workspace: string): Promise<StatuslineField[] | undefined> {
        if (!workspace || !this.fileAdapter) return undefined;
        try {
            const parsed = JSON.parse(await this.fileAdapter.readText(this.path(workspace)));
            return normalizeStatusline(parsed?.statusline);
        } catch {
            return undefined;
        }
    }

    async save(workspace: string, statusline: StatuslineField[]): Promise<void> {
        if (!workspace || !this.fileAdapter) return;
        const directory = this.paths?.dotDirectory(workspace) || resolveDirectory(this.fileAdapter, workspace);
        await this.fileAdapter.mkdir(directory, { recursive: true });
        await this.fileAdapter.writeText(this.path(workspace), JSON.stringify({ version: 1, statusline }, null, 2));
    }

    private path(workspace: string): string {
        return this.paths?.storeFile(workspace, 'statusline.json') || resolveStoreFile(this.fileAdapter!, workspace, 'statusline.json');
    }
}
