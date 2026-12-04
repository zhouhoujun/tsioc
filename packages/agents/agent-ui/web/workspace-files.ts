import { Attribute, Component, OnDestroy, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../web-console/web-config';
import { AgentWebWorkspaceService, type AgentWebWorkspaceChange, type AgentWebWorkspaceDiff, type AgentWebWorkspaceEntry, type AgentWebWorkspaceFile } from '../web-console/workspace-service';
import { AgentWebConsoleHostService } from '../web-console/console-host';
import { createAgentWebTranslator, type AgentWebTranslator } from './web-i18n';
import { buildWorkspaceDiffRows, type WorkspaceDiffRow } from './workspace-diff-model';
import { extractWorkspaceSymbols, scrollToWorkspaceSymbol, scheduleWorkspacePreviewScroll, type WorkspaceSymbol } from './workspace-symbols';
import { workspaceBasename, workspaceChangeGlyph, workspaceDisplayPath, workspaceJoin, workspaceRowGlyph, workspaceRowStyle, type WorkspaceRow } from './workspace-files-model';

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
                <button type="button" v-if="mode === 'files'" [attr.title]="webText('newFile')" [attr.aria-label]="webText('newFile')" @click="openCreate('file')">+</button>
                <button type="button" v-if="mode === 'files'" [attr.title]="webText('newFolder')" [attr.aria-label]="webText('newFolder')" @click="openCreate('folder')">▣</button>
                <button type="button" [attr.title]="webText('refresh')" [attr.aria-label]="webText('refresh')" @click="reload">↻</button>
                <button type="button" [attr.title]="webText('closeTab')" [attr.aria-label]="webText('closeTab')" @click="close">✕</button>
            </span>
        </div>
        <div class="agent-web-workspace-tabs">
            <button type="button" [class]="mode === 'files' ? 'is-active' : ''" @click="setMode('files')">{{webText('filesTab')}}</button>
            <button type="button" [class]="mode === 'changes' ? 'is-active' : ''" @click="setMode('changes')">{{webText('changesTab')}}</button>
            <span class="agent-web-workspace-tabs-spacer"></span>
            <button type="button" v-if="mode === 'changes'" [class]="!diffStaged ? 'is-active' : ''" @click="setDiffStaged(false)">{{webText('unstaged')}}</button>
            <button type="button" v-if="mode === 'changes'" [class]="diffStaged ? 'is-active' : ''" @click="setDiffStaged(true)">{{webText('staged')}}</button>
        </div>
        <label class="agent-web-workspace-error" v-if="error">{{error}}</label>
        <div class="agent-web-workspace-body" v-if="mode === 'files'">
            <div class="agent-web-workspace-tree" role="tree">
                <div class="agent-web-workspace-inline" v-if="createOpen">
                    <input type="text" autocomplete="off" spellcheck="false" [value]="createPath" placeholder="{{createKind === 'folder' ? webText('folderPathPlaceholder') : webText('filePathPlaceholder')}}"
                        @input="updateCreatePath($event)" @keydown="onCreateKeydown($event)" />
                    <button type="button" @click="submitCreate">{{webText('create')}}</button>
                    <button type="button" @click="cancelCreate">✕</button>
                </div>
                <button type="button" class="agent-web-workspace-row" v-for="row in rows" trackBy="path"
                    [class]="row.kind === 'directory' ? 'is-dir' : 'is-file'" [style]="workspaceRowStyle(row.depth)"
                    [attr.aria-expanded]="row.kind === 'directory' ? row.expanded : null" @click="activate(row)">
                    <span class="agent-web-workspace-glyph">{{workspaceRowGlyph(row)}}</span>
                    <span class="agent-web-workspace-name">{{row.name}}</span>
                </button>
                <label class="agent-web-workspace-note" v-if="!rows.length && !error">{{webText('loading')}}</label>
            </div>
            <section class="agent-web-workspace-preview" v-if="selectedPath">
                <div class="agent-web-workspace-preview-head">
                    <span class="agent-web-workspace-path" [attr.title]="selectedPath">{{displayPath(selectedPath)}}</span>
                    <span class="agent-web-workspace-actions">
                        <button type="button" class="agent-web-workspace-diff" v-if="symbols.length && !editing" @click="toggleSymbols">{{webText('symbols')}}</button>
                        <button type="button" class="agent-web-workspace-diff" v-if="preview && !preview.binary && !editing" @click="startEdit">{{webText('edit')}}</button>
                        <button type="button" class="agent-web-workspace-diff is-primary" v-if="editing" @click="save">{{webText('save')}}</button>
                        <button type="button" class="agent-web-workspace-diff" v-if="editing" @click="cancelEdit">{{webText('cancel')}}</button>
                        <button type="button" class="agent-web-workspace-diff" v-if="!editing" @click="openRename">{{webText('rename')}}</button>
                        <button type="button" class="agent-web-workspace-diff is-danger" v-if="!editing" @click="requestDelete">{{deleteConfirm ? webText('confirmDelete') : webText('delete')}}</button>
                        <button type="button" class="agent-web-workspace-diff" v-if="!editing" @click="openDiff">{{webText('diff')}}</button>
                    </span>
                </div>
                <div class="agent-web-workspace-inline" v-if="renameOpen">
                    <input type="text" autocomplete="off" spellcheck="false" [value]="renamePath"
                        @input="updateRenamePath($event)" @keydown="onRenameKeydown($event)" />
                    <button type="button" @click="renameFile">{{webText('rename')}}</button>
                    <button type="button" @click="cancelRename">✕</button>
                </div>
                <div class="agent-web-workspace-symbols" v-if="showSymbols && symbols.length && !editing">
                    <button type="button" v-for="symbol in symbols" trackBy="line" @click="jumpToSymbol(symbol)">
                        <span class="agent-web-workspace-symbol-kind">{{symbol.kind}}</span>
                        <span class="agent-web-workspace-symbol-name">{{symbol.name}}</span>
                        <span class="agent-web-workspace-symbol-line">{{symbol.line}}</span>
                    </button>
                </div>
                <textarea class="agent-web-workspace-editor" v-if="editing" [value]="draft" spellcheck="false"
                    @input="updateDraft($event)" @keydown="onEditorKeydown($event)"></textarea>
                <pre class="agent-web-workspace-content" v-else-if="preview && !preview.binary">{{preview.content}}</pre>
                <label class="agent-web-workspace-note" v-if="preview && preview.binary">{{webText('binaryFile')}}</label>
                <label class="agent-web-workspace-note" v-if="preview && preview.truncated && !editing">{{webText('truncatedFile')}}</label>
                <label class="agent-web-workspace-note" v-if="previewLoading">{{webText('loading')}}</label>
            </section>
        </div>
        <div class="agent-web-workspace-body" v-else>
            <div class="agent-web-workspace-tree" role="list">
                <button type="button" class="agent-web-workspace-row" v-for="change in changeFiles" trackBy="path"
                    [class]="change.path === selectedChangePath ? 'is-dir' : ''" @click="selectChange(change)">
                    <span class="agent-web-workspace-glyph">{{workspaceChangeGlyph(change)}}</span>
                    <span class="agent-web-workspace-name">{{displayPath(change.path)}}</span>
                    <span class="agent-web-workspace-change-stat">+{{change.additions}} -{{change.deletions}}</span>
                </button>
                <label class="agent-web-workspace-note" v-if="changesLoading">{{webText('loading')}}</label>
                <label class="agent-web-workspace-note" v-else-if="changes && !changes.available">{{webText('noGitRepo')}}</label>
                <label class="agent-web-workspace-note" v-else-if="changes && !changeFiles.length">{{webText('noChanges')}}</label>
            </div>
            <section class="agent-web-workspace-preview" v-if="selectedChange">
                <div class="agent-web-workspace-preview-head">
                    <span class="agent-web-workspace-path" [attr.title]="selectedChange.path">{{selectedChange.path}}</span>
                    <span class="agent-web-workspace-hunk-actions">
                        <span class="agent-web-workspace-change-stat">+{{selectedChange.additions}} -{{selectedChange.deletions}}</span>
                        <button type="button" class="agent-web-workspace-stage" @click="openSelectedFile">{{webText('openFile')}}</button>
                        <button type="button" class="agent-web-workspace-stage" v-if="!diffStaged" @click="stageSelectedFile">{{webText('stageFile')}}</button>
                        <button type="button" class="agent-web-workspace-stage" v-else @click="unstageSelectedFile">{{webText('unstageFile')}}</button>
                    </span>
                </div>
                <div class="agent-web-workspace-diff-view" v-if="selectedChange.diff">
                    <div class="agent-web-workspace-diff-line is-{{line.tone}}" v-for="(line, index) in diffRows">
                        <span class="agent-web-workspace-diff-text">{{line.text}}</span>
                        <span class="agent-web-workspace-hunk-actions" v-if="line.hunkHeader">
                            <button type="button" class="agent-web-workspace-revert" v-if="!diffStaged" @click="requestRevert(line.hunk)">{{pendingRevertHunk === line.hunk ? webText('confirmRevert') : webText('revertHunk')}}</button>
                            <button type="button" class="agent-web-workspace-stage" @click="applyHunk(line.hunk)">{{diffStaged ? webText('unstageHunk') : webText('stageHunk')}}</button>
                        </span>
                    </div>
                </div>
                <label class="agent-web-workspace-note" v-else>{{webText('untrackedFile')}}</label>
            </section>
            <div class="agent-web-workspace-commit">
                <input type="text" autocomplete="off" spellcheck="false" [value]="commitMessage"
                    placeholder="{{webText('commitMessagePlaceholder')}}" @input="updateCommitMessage($event)" @keydown="onCommitKeydown($event)" />
                <button type="button" [disabled]="committing || !commitMessage.trim()" @click="commitChanges">{{committing ? webText('committing') : webText('commit')}}</button>
            </div>
            <label class="agent-web-workspace-note" v-if="commitResult">{{commitResult}}</label>
        </div>
    </aside>
    `
})
export class AgentWebWorkspaceFilesComponent implements OnInit, OnDestroy {
    @Attribute() workspacePath = '';
    private fileOpenHandler?: (path: string, line?: number) => void;
    expanded: string[] = [];
    entries: Record<string, AgentWebWorkspaceEntry[]> = {};
    selectedPath = '';
    preview?: AgentWebWorkspaceFile;
    previewLoading = false;
    editing = false;
    draft = '';
    showSymbols = false; symbols: WorkspaceSymbol[] = [];
    saving = false;
    mode: 'files' | 'changes' = 'files';
    changes?: AgentWebWorkspaceDiff;
    changesLoading = false;
    diffStaged = false;
    selectedChangePath = '';
    pendingRevertHunk = '';
    commitMessage = '';
    committing = false;
    commitResult = '';
    createOpen = false;
    createKind: 'file' | 'folder' = 'file';
    createPath = '';
    renameOpen = false;
    renamePath = '';
    deleteConfirm = false;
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
        return workspaceBasename(this.rootPath) || this.webText('workspaceFiles');
    }

    get changeFiles(): AgentWebWorkspaceChange[] {
        return this.changes?.files || [];
    }

    get selectedChange(): AgentWebWorkspaceChange | undefined {
        return this.changeFiles.find(change => change.path === this.selectedChangePath);
    }

    get diffLines(): Array<{ text: string; tone: 'add' | 'del' | 'hunk' | 'meta' | 'context' }> {
        return this.diffRows.map(row => ({ text: row.text, tone: row.tone }));
    }

    get diffRows(): WorkspaceDiffRow[] {
        return buildWorkspaceDiffRows(this.selectedChange?.diff);
    }

    get rows(): WorkspaceRow[] {
        const rows: WorkspaceRow[] = [];
        const walk = (directory: string, depth: number): void => {
            const entries = this.entries[directory] || [];
            for (const entry of entries) {
                const path = workspaceJoin(directory, entry.name);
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

    displayPath(path: string): string {
        return workspaceDisplayPath(path, this.rootPath);
    }

    webText(key: string, params?: Record<string, unknown>): string {
        return this.webTranslator.text(key, params);
    }

    async onInit(): Promise<void> {
        this.fileOpenHandler = (path, line) => { void this.openFile(path, line); };
        this.consoleHost.fileOpenHandler = this.fileOpenHandler;
        await this.loadDirectory(this.rootPath);
        if (this.rootPath) {
            this.expanded = [this.rootPath];
        }
        const pending = this.consoleHost.pendingFile;
        const pendingLine = this.consoleHost.pendingFileLine;
        if (pending) {
            this.consoleHost.pendingFile = '';
            this.consoleHost.pendingFileLine = 0;
            await this.openFile(pending, pendingLine);
        }
    }

    onDestroy(): void {
        if (this.consoleHost.fileOpenHandler === this.fileOpenHandler) {
            this.consoleHost.fileOpenHandler = undefined;
        }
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
        if (this.mode === 'changes') {
            await this.loadChanges();
        }
    }

    setMode(mode: 'files' | 'changes'): void {
        this.mode = mode;
        if (mode === 'changes') {
            void this.loadChanges();
        }
    }

    async loadChanges(): Promise<void> {
        this.changesLoading = true;
        try {
            const changes = await this.workspaceService.diff(this.diffStaged);
            this.changes = changes;
            if (!changes.files.some(change => change.path === this.selectedChangePath)) {
                this.selectedChangePath = changes.files[0]?.path || '';
            }
            this.error = '';
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.changesLoading = false;
        }
    }

    setDiffStaged(staged: boolean): void {
        this.diffStaged = staged;
        this.selectedChangePath = '';
        void this.loadChanges();
    }

    selectChange(change: AgentWebWorkspaceChange): void {
        this.selectedChangePath = change.path;
        this.pendingRevertHunk = '';
    }

    requestRevert(hunk: string): void {
        if (!hunk) return;
        if (this.pendingRevertHunk !== hunk) {
            this.pendingRevertHunk = hunk;
            return;
        }
        void this.revertHunk(hunk);
    }

    updateCommitMessage(event: Event): void {
        this.commitMessage = String((event.target as HTMLInputElement | null)?.value ?? '');
    }

    onCommitKeydown(event: KeyboardEvent): void {
        if (event.key === 'Enter') {
            event.preventDefault();
            void this.commitChanges();
        }
    }

    async commitChanges(): Promise<void> {
        const message = this.commitMessage.trim();
        if (!message || this.committing) return;
        this.committing = true;
        try {
            const result = await this.workspaceService.commit(message);
            this.commitMessage = '';
            this.commitResult = `${this.webText('committed')} ${result.hash}`.trim();
            await this.loadChanges();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.committing = false;
        }
    }

    openSelectedFile(): void {
        if (!this.selectedChange?.path) return;
        this.mode = 'files';
        void this.openFile(this.selectedChange.path);
    }

    async stageSelectedFile(): Promise<void> {
        if (!this.selectedChange?.path) return;
        try {
            await this.workspaceService.stageFile(this.selectedChange.path);
            await this.loadChanges();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    async unstageSelectedFile(): Promise<void> {
        if (!this.selectedChange?.path) return;
        try {
            await this.workspaceService.unstageFile(this.selectedChange.path);
            await this.loadChanges();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    async applyHunk(hunk: string): Promise<void> {
        if (!this.selectedChange?.path || !hunk) return;
        try {
            if (this.diffStaged) {
                await this.workspaceService.unstageHunk(this.selectedChange.path, hunk);
            } else {
                await this.workspaceService.stageHunk(this.selectedChange.path, hunk);
            }
            this.pendingRevertHunk = '';
            await this.loadChanges();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    async revertHunk(hunk: string): Promise<void> {
        if (!this.selectedChange?.path || !hunk) return;
        try {
            await this.workspaceService.revertHunk(this.selectedChange.path, hunk);
            this.pendingRevertHunk = '';
            await this.loadChanges();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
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

    async openFile(path: string, line = 0): Promise<void> {
        this.selectedPath = path; this.preview = undefined;
        this.editing = false; this.draft = ''; this.renameOpen = false;
        this.deleteConfirm = false; this.showSymbols = false; this.symbols = [];
        this.previewLoading = true;
        try {
            this.preview = await this.workspaceService.read(path);
            this.symbols = extractWorkspaceSymbols(this.preview.content, path);
            this.error = '';
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.previewLoading = false;
        }
        if (Number(line) > 0) {
            scheduleWorkspacePreviewScroll(Number(line));
        }
    }

    openCreate(kind: 'file' | 'folder' = 'file'): void {
        this.mode = 'files';
        this.createKind = kind;
        this.createOpen = true;
        this.createPath = '';
    }

    cancelCreate(): void {
        this.createOpen = false;
        this.createPath = '';
    }

    updateCreatePath(event: Event): void {
        this.createPath = String((event.target as HTMLInputElement | null)?.value ?? '');
    }

    onCreateKeydown(event: KeyboardEvent): void {
        if (event.key === 'Enter') {
            event.preventDefault();
            void this.submitCreate();
        } else if (event.key === 'Escape') {
            event.preventDefault();
            this.cancelCreate();
        }
    }

    async submitCreate(): Promise<void> {
        if (this.createKind === 'folder') {
            await this.createFolder();
        } else {
            await this.createFile();
        }
    }

    async createFile(): Promise<void> {
        const path = this.createPath.trim();
        if (!path) return;
        try {
            await this.workspaceService.create(path);
            this.createOpen = false;
            this.createPath = '';
            await this.loadDirectory(this.rootPath);
            await this.openFile(path);
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    async createFolder(): Promise<void> {
        const path = this.createPath.trim();
        if (!path) return;
        try {
            await this.workspaceService.mkdir(path);
            this.createOpen = false;
            this.createPath = '';
            await this.loadDirectory(this.rootPath);
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    openRename(): void {
        if (!this.selectedPath) return;
        this.renameOpen = true;
        this.renamePath = this.selectedPath;
        this.deleteConfirm = false;
    }

    cancelRename(): void {
        this.renameOpen = false;
        this.renamePath = '';
    }

    updateRenamePath(event: Event): void {
        this.renamePath = String((event.target as HTMLInputElement | null)?.value ?? '');
    }

    onRenameKeydown(event: KeyboardEvent): void {
        if (event.key === 'Enter') {
            event.preventDefault();
            void this.renameFile();
        } else if (event.key === 'Escape') {
            event.preventDefault();
            this.cancelRename();
        }
    }

    async renameFile(): Promise<void> {
        const target = this.renamePath.trim();
        if (!this.selectedPath || !target || target === this.selectedPath) {
            this.cancelRename();
            return;
        }
        const from = this.selectedPath;
        try {
            await this.workspaceService.rename(from, target);
            this.renameOpen = false;
            await this.loadDirectory(this.rootPath);
            await this.openFile(target);
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    requestDelete(): void {
        if (!this.deleteConfirm) {
            this.deleteConfirm = true;
            return;
        }
        void this.deleteFile();
    }

    async deleteFile(): Promise<void> {
        if (!this.selectedPath) return;
        try {
            await this.workspaceService.remove(this.selectedPath);
            this.selectedPath = '';
            this.preview = undefined;
            this.deleteConfirm = false;
            await this.loadDirectory(this.rootPath);
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    toggleSymbols(): void { this.showSymbols = !this.showSymbols; }

    jumpToSymbol(symbol: WorkspaceSymbol): void { this.showSymbols = false; scrollToWorkspaceSymbol(symbol); }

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
