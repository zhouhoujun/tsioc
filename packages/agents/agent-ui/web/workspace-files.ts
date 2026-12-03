import { Attribute, Component, OnDestroy, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../web-console/web-config';
import { AgentWebWorkspaceService, type AgentWebWorkspaceEntry, type AgentWebWorkspaceFile } from '../web-console/workspace-service';
import { AgentWebConsoleHostService } from '../web-console/console-host';
import { createAgentWebTranslator, type AgentWebTranslator } from './web-i18n';

interface WorkspaceRow extends AgentWebWorkspaceEntry {
    path: string;
    depth: number;
    expanded: boolean;
}

function basename(path: string): string {
    const value = String(path || '').replace(/[\\/]+$/, '');
    const parts = value.split(/[\\/]+/).filter(Boolean);
    return parts[parts.length - 1] || value;
}

/**
 * Read-only workspace drawer for the browser session page.
 *
 * The tree is lazy (one `workspace.list` per expanded directory) and the
 * preview uses the same gateway file RPC as `@file` mentions. Diff stays in the
 * console review panel; the drawer just provides a jump.
 */
@Component({
    selector: 'agent-web-workspace-files',
    template: `    <aside class="agent-web-workspace" [attr.aria-label]="webText('workspaceFiles')">
        <div class="agent-web-workspace-head">
            <span class="agent-web-workspace-title">{{rootLabel}}</span>
            <span class="agent-web-workspace-tools">
                <button type="button" [attr.title]="webText('refresh')" [attr.aria-label]="webText('refresh')" @click="reload">↻</button>
                <button type="button" [attr.title]="webText('closeTab')" [attr.aria-label]="webText('closeTab')" @click="close">✕</button>
            </span>
        </div>
        <label class="agent-web-workspace-error" v-if="error">{{error}}</label>
        <div class="agent-web-workspace-body">
            <div class="agent-web-workspace-tree" role="tree">
                <button type="button" class="agent-web-workspace-row" v-for="row in rows" trackBy="path"
                    [class]="row.kind === 'directory' ? 'is-dir' : 'is-file'" [style]="rowStyle(row)"
                    [attr.aria-expanded]="row.kind === 'directory' ? row.expanded : null" @click="activate(row)">
                    <span class="agent-web-workspace-glyph">{{rowGlyph(row)}}</span>
                    <span class="agent-web-workspace-name">{{row.name}}</span>
                </button>
                <label class="agent-web-workspace-note" v-if="!rows.length && !error">{{webText('loading')}}</label>
            </div>
            <section class="agent-web-workspace-preview" v-if="selectedPath">
                <div class="agent-web-workspace-preview-head">
                    <span class="agent-web-workspace-path" [attr.title]="selectedPath">{{displayPath(selectedPath)}}</span>
                    <span class="agent-web-workspace-actions">
                        <button type="button" class="agent-web-workspace-diff" v-if="preview && !preview.binary && !editing" @click="startEdit">{{webText('edit')}}</button>
                        <button type="button" class="agent-web-workspace-diff is-primary" v-if="editing" @click="save">{{webText('save')}}</button>
                        <button type="button" class="agent-web-workspace-diff" v-if="editing" @click="cancelEdit">{{webText('cancel')}}</button>
                        <button type="button" class="agent-web-workspace-diff" v-if="!editing" @click="openDiff">{{webText('diff')}}</button>
                    </span>
                </div>
                <textarea class="agent-web-workspace-editor" v-if="editing" [value]="draft" spellcheck="false"
                    @input="updateDraft($event)" @keydown="onEditorKeydown($event)"></textarea>
                <pre class="agent-web-workspace-content" v-else-if="preview && !preview.binary">{{preview.content}}</pre>
                <label class="agent-web-workspace-note" v-if="preview && preview.binary">{{webText('binaryFile')}}</label>
                <label class="agent-web-workspace-note" v-if="preview && preview.truncated && !editing">{{webText('truncatedFile')}}</label>
                <label class="agent-web-workspace-note" v-if="previewLoading">{{webText('loading')}}</label>
            </section>
        </div>
    </aside>
    `
})
export class AgentWebWorkspaceFilesComponent implements OnInit, OnDestroy {
    @Attribute() workspacePath = '';
    private fileOpenHandler?: (path: string) => void;
    expanded: string[] = [];
    entries: Record<string, AgentWebWorkspaceEntry[]> = {};
    selectedPath = '';
    preview?: AgentWebWorkspaceFile;
    previewLoading = false;
    editing = false;
    draft = '';
    saving = false;
    error = '';
    readonly webTranslator: AgentWebTranslator;

    constructor(
        @Inject(AGENT_WEB_CONFIG) private readonly config: AgentWebConfig,
        private readonly workspaceService: AgentWebWorkspaceService,
        private readonly consoleHost: AgentWebConsoleHostService
    ) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
    }

    get rootPath(): string {
        return String(this.workspacePath || this.config.workspace || '').replace(/[\\/]+$/, '');
    }

    get rootLabel(): string {
        return basename(this.rootPath) || this.webText('workspaceFiles');
    }

    get rows(): WorkspaceRow[] {
        const rows: WorkspaceRow[] = [];
        const walk = (directory: string, depth: number): void => {
            const entries = this.entries[directory] || [];
            for (const entry of entries) {
                const path = this.joinPath(directory, entry.name);
                const expanded = entry.kind === 'directory' && this.expanded.includes(path);
                rows.push({ ...entry, path, depth, expanded });
                if (expanded) {
                    walk(path, depth + 1);
                }
            }
        };
        walk(this.rootPath, 0);
        return rows;
    }

    /** Relative paths keep preview/read calls working without a configured workspace. */
    protected joinPath(directory: string, name: string): string {
        return directory ? `${directory}/${name}` : name;
    }

    displayPath(path: string): string {
        const root = this.rootPath;
        return root && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
    }

    webText(key: string, params?: Record<string, unknown>): string {
        return this.webTranslator.text(key, params);
    }

    async onInit(): Promise<void> {
        this.fileOpenHandler = path => { void this.openFile(path); };
        this.consoleHost.fileOpenHandler = this.fileOpenHandler;
        await this.loadDirectory(this.rootPath);
        if (this.rootPath) {
            this.expanded = [this.rootPath];
        }
        const pending = this.consoleHost.pendingFile;
        if (pending) {
            this.consoleHost.pendingFile = '';
            await this.openFile(pending);
        }
    }

    onDestroy(): void {
        if (this.consoleHost.fileOpenHandler === this.fileOpenHandler) {
            this.consoleHost.fileOpenHandler = undefined;
        }
    }

    rowStyle(row: WorkspaceRow): Record<string, string> {
        return { paddingLeft: `${8 + row.depth * 12}px` };
    }

    rowGlyph(row: WorkspaceRow): string {
        if (row.kind !== 'directory') return '·';
        return row.expanded ? '▾' : '▸';
    }

    async reload(): Promise<void> {
        this.error = '';
        this.entries = {};
        this.expanded = this.rootPath ? [this.rootPath] : [];
        this.selectedPath = '';
        this.preview = undefined;
        this.editing = false;
        this.draft = '';
        await this.loadDirectory(this.rootPath);
    }

    protected async loadDirectory(directory: string): Promise<void> {
        try {
            const entries = await this.workspaceService.list(directory);
            this.entries = { ...this.entries, [directory]: entries };
            this.error = '';
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    async activate(row: WorkspaceRow): Promise<void> {
        if (row.kind === 'directory') {
            const expanded = this.expanded.includes(row.path);
            this.expanded = expanded ? this.expanded.filter(path => path !== row.path) : [...this.expanded, row.path];
            if (!expanded && !this.entries[row.path]) {
                await this.loadDirectory(row.path);
            }
            return;
        }
        await this.openFile(row.path);
    }

    async openFile(path: string): Promise<void> {
        this.selectedPath = path;
        this.preview = undefined;
        this.editing = false;
        this.draft = '';
        this.previewLoading = true;
        try {
            this.preview = await this.workspaceService.read(path);
            this.error = '';
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.previewLoading = false;
        }
    }

    startEdit(): void {
        if (!this.preview || this.preview.binary) return;
        this.draft = this.preview.content;
        this.editing = true;
        this.error = '';
    }

    cancelEdit(): void {
        this.editing = false;
        this.draft = '';
        this.error = '';
    }

    updateDraft(event: Event): void {
        this.draft = String((event.target as HTMLTextAreaElement | null)?.value ?? '');
    }

    onEditorKeydown(event: KeyboardEvent): void {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            void this.save();
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            this.cancelEdit();
        }
    }

    async save(): Promise<void> {
        if (!this.selectedPath || this.saving) return;
        this.saving = true;
        try {
            await this.workspaceService.write(this.selectedPath, this.draft, this.preview?.updatedAt);
            this.preview = await this.workspaceService.read(this.selectedPath);
            this.editing = false;
            this.draft = '';
            this.error = '';
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.saving = false;
        }
    }

    openDiff(): void {
        void this.consoleHost.command('/diff');
    }

    close(): void {
        this.consoleHost.filesOpen = false;
    }
}
