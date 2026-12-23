import { FileAdapter } from '@tsdi/common';
import { Injectable, Optional } from '@tsdi/ioc';
import { PathProvider, resolveDirectory, resolveStoreFile } from './PathProvider';

export const CONSOLE_TITLE_FIELDS = [
    'project',
    'status',
    'thread',
    'branch',
    'model',
    'context',
    'task'
] as const;

export type TitleField = typeof CONSOLE_TITLE_FIELDS[number];

export const defaultTitle: TitleField[] = [...CONSOLE_TITLE_FIELDS];

export function isTitleField(value: string): value is TitleField {
    return (CONSOLE_TITLE_FIELDS as readonly string[]).includes(value);
}

export function normalizeTitle(fields?: string[] | null): TitleField[] {
    if (!Array.isArray(fields)) {
        return [...defaultTitle];
    }
    const seen = new Set<string>();
    const normalized: TitleField[] = [];
    for (const raw of fields) {
        const field = String(raw || '').trim().toLowerCase();
        if (!isTitleField(field) || seen.has(field)) {
            continue;
        }
        seen.add(field);
        normalized.push(field);
    }
    return normalized;
}

export interface TerminalTitleInput {
    projectKey?: string;
    projectLabel?: string;
    workspace?: string;
    status?: string;
    pendingApprovalCount?: number;
    sessionId?: string;
    gitBranch?: string;
    model?: string;
    title?: string;
}

function basename(value: string): string {
    return value.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || value;
}

function statusLabel(status: string): string {
    if (status === 'running') {
        return 'working';
    }
    if (status === 'reasoning') {
        return 'reasoning';
    }
    if (status === 'error') {
        return 'error';
    }
    return 'idle';
}

export function composeTerminalTitle(
    input: TerminalTitleInput,
    fields?: string[] | null
): string {
    const enabled = normalizeTitle(fields);
    if (!enabled.length) {
        return '';
    }
    const project = input.projectLabel || input.projectKey || basename(String(input.workspace || ''));
    const status = (input.pendingApprovalCount || 0) > 0
        ? 'action_required'
        : statusLabel(String(input.status || ''));
    const parts: Record<TitleField, string> = {
        project,
        status,
        thread: String(input.sessionId || '').trim(),
        branch: String(input.gitBranch || '').trim(),
        model: String(input.model || '').trim(),
        context: String(input.workspace || '').trim(),
        task: String(input.title || '').trim()
    };
    return enabled.map(field => parts[field]).filter(Boolean).join(' · ');
}

@Injectable()
export class TitleStore {
    constructor(@Optional() private fileAdapter?: FileAdapter | null, @Optional() private paths?: PathProvider | null) {}

    async load(workspace: string): Promise<TitleField[] | undefined> {
        if (!workspace || !this.fileAdapter) return undefined;
        try {
            const parsed = JSON.parse(await this.fileAdapter.readText(this.path(workspace)));
            return normalizeTitle(parsed?.title);
        } catch {
            return undefined;
        }
    }

    async save(workspace: string, title: TitleField[]): Promise<void> {
        if (!workspace || !this.fileAdapter) return;
        const directory = this.paths?.dotDirectory(workspace) || resolveDirectory(this.fileAdapter, workspace);
        await this.fileAdapter.mkdir(directory, { recursive: true });
        await this.fileAdapter.writeText(this.path(workspace), JSON.stringify({ version: 1, title }, null, 2));
    }

    private path(workspace: string): string {
        return this.paths?.storeFile(workspace, 'title.json') || resolveStoreFile(this.fileAdapter!, workspace, 'title.json');
    }
}
