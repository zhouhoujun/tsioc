import { Attribute, Component, ElementRef, NoReactive, OnDestroy, OnInit, ViewChild } from '@tsdi/components';
import { ContextMenuComponent } from '@tsdi/components/ui/context-menu';
import { DiffChangesComponent } from '@tsdi/components/ui/diff-changes';
import { FileIconComponent } from '@tsdi/components/ui/file-icon';
import { IconDirective } from '@tsdi/components/ui/icon';
import { ErrorDetailsComponent } from '@tsdi/components/ui/error-details';
import { TruncatedTextComponent } from '@tsdi/components/ui/truncated-text';
import { CollapsibleComponent } from '@tsdi/components/ui/collapsible';
import { ScrollViewComponent } from '@tsdi/components/ui/scroll-view';
import { TreeTypeahead } from '@tsdi/components/ui/tree-interaction';
import { Inject } from '@tsdi/ioc';
import { AGENT_WORKSPACE_FILES_ADAPTER, type AgentWorkspaceChange, type AgentWorkspaceDiff, type AgentWorkspaceEntry, type AgentWorkspaceFilesAdapter, type AgentWorkspaceFile } from './AgentWorkspaceFilesAdapter';
import { WORKSPACE_TREE_PAGE_SIZE, type WorkspaceRow, type WorkspaceSymbol } from './AgentWorkspaceFilesModel';
import { buildWorkspaceDiffRows, type WorkspaceDiffRow } from './AgentWorkspaceDiffModel';
import { AgentWorkspaceFileEditorViewComponent, AgentWorkspaceFilePreviewViewComponent } from './AgentWorkspaceFileViews';
import { WorkspaceFilesMenuController } from './AgentWorkspaceFilesMenu';
import { WorkspaceFilesEditorTabsController } from './AgentWorkspaceFilesEditorTabs';
import { WorkspaceFilesKeyboardController } from './AgentWorkspaceFilesKeyboard';
import { WorkspaceFilesOperationsController } from './AgentWorkspaceFilesOperations';
import { WorkspaceFilesTreeController } from './AgentWorkspaceFilesTree';
import { AGENT_WORKSPACE_FILES_TEMPLATE } from './AgentWorkspaceFilesTemplate';

/** Shared workspace files feature: file tree, editor tabs, changes, trash and inline actions. */
@Component({
    selector: 'agent-workspace-files',
    imports: [AgentWorkspaceFileEditorViewComponent, AgentWorkspaceFilePreviewViewComponent, CollapsibleComponent, ContextMenuComponent, DiffChangesComponent, FileIconComponent, IconDirective, ErrorDetailsComponent, ScrollViewComponent, TruncatedTextComponent],
    template: AGENT_WORKSPACE_FILES_TEMPLATE
})
export class AgentWorkspaceFilesComponent implements OnInit, OnDestroy {
    @ViewChild('fileTree', ScrollViewComponent) protected fileTree?: ScrollViewComponent;
    @ViewChild('filterInput', ElementRef) private filterInput?: ElementRef;
    @ViewChild('previewBody', AgentWorkspaceFilePreviewViewComponent) private previewBody?: AgentWorkspaceFilePreviewViewComponent;
    @ViewChild('diffBody', ScrollViewComponent) private diffBody?: ScrollViewComponent;
    private scrollOffsets = new Map<string, number>();
    foldedHunks: ReadonlySet<string> = new Set();
    diffGroupOpen = true;
    private workspacePathValue = '';
    private workspaceInitialized = false;

    @NoReactive() private readonly operations = new WorkspaceFilesOperationsController();
    @NoReactive() private readonly keyboard = new WorkspaceFilesKeyboardController();
    @NoReactive() private readonly menuController = new WorkspaceFilesMenuController();
    @NoReactive() private readonly editorController = new WorkspaceFilesEditorTabsController();
    @NoReactive() private readonly treeController = new WorkspaceFilesTreeController();
    treePageSize = WORKSPACE_TREE_PAGE_SIZE;
    pageLimits: Record<string, number> = {};
    treeFilter = '';
    filterLoading = false;
    filterError = '';
    private filterGeneration = 0;
    draggingPaths: string[] = [];
    dropTargetPath = '';
    private revealTarget = '';
    filterResults: string[] = [];
    filterFocusPath = '';
    treeFocusPath = '';
    private treeTypeahead = new TreeTypeahead();
    rowMenuOpen = false;
    rowMenuX = 0;
    rowMenuY = 0;
    rowMenuPath = '';
    rowMenuDirectory = false;
    rowMenuFromFilter = false;
    rowMenuPreview = false;
    preview: AgentWorkspaceFile | undefined = undefined;
    previewLoading = false;
    editing = false;
    draft = '';
    showSymbols = false;
    symbols: WorkspaceSymbol[] = [];
    saving = false;
    openPaths: string[] = [];
    pendingClosePath = '';
    private pendingEdits: Record<string, any> = {};
    private editorTabsRestoring = false;
    private editorTabsRestoreToken = 0;
    private editorTabsSaveQueue: Promise<void> = Promise.resolve();
    selectedPath = '';
    deleteConfirm = false;
    createOpen = false;
    createKind: 'file' | 'folder' = 'file';
    createPath = '';
    renameOpen = false;
    renamePath = '';
    moveOpen = false;
    movePath = '';
    trashEntries: any[] = [];
    trashLoading = false;
    trashBusy = false;
    purgeConfirm = '';
    emptyTrashConfirm = false;
    trashMessage = '';
    selectedPaths: string[] = [];
    batchMoveOpen = false;
    batchMovePath = '';
    batchMoving = false;
    actionTarget = '';
    actionDirectory = false;
    private fileOpenCleanup?: () => void;
    @Attribute() get workspacePath(): string { return this.workspacePathValue; }
    set workspacePath(value: string) {
        const next = String(value || '');
        if (next === this.workspacePathValue) return;
        this.workspacePathValue = next;
        if (this.workspaceInitialized) void this.reload();
    }
    private fileOpenHandler?: (path: string, line?: number) => void;
    expanded: string[] = [];
    entries: Record<string, AgentWorkspaceEntry[]> = {};
    mode: 'files' | 'changes' | 'trash' = 'files';
    changes: AgentWorkspaceDiff | undefined = undefined;
    changesLoading = false;
    diffStaged = false;
    selectedChangePath = '';
    pendingRevertHunk = '';
    commitMessage = '';
    committing = false;
    commitResult = '';
    error = '';

    constructor(@Inject(AGENT_WORKSPACE_FILES_ADAPTER) private readonly adapter: AgentWorkspaceFilesAdapter) {
    }

    get editorComponent(): any { return this.adapter.editorComponent; }
    get previewComponent(): any { return this.adapter.previewComponent; }
    webText(key: string, params?: Record<string, unknown>): string { return this.adapter.text(key, params); }

    get rootPath(): string {
        return String(this.workspacePath || this.adapter.workspace || '').replace(/[\\/]+$/, '');
    }

    get changeFiles(): AgentWorkspaceChange[] {
        return this.changes?.files || [];
    }

    get selectedChange(): AgentWorkspaceChange | undefined {
        return this.changeFiles.find(change => change.path === this.selectedChangePath);
    }

    get diffLines(): Array<{ text: string; tone: 'add' | 'del' | 'hunk' | 'meta' | 'context' }> {
        return this.diffRows.map(row => ({ text: row.text, tone: row.tone }));
    }

    get diffRows(): WorkspaceDiffRow[] {
        return buildWorkspaceDiffRows(this.selectedChange?.diff);
    }

    get visibleDiffRows(): WorkspaceDiffRow[] {
        let hunk = '';
        return this.diffRows.filter(row => {
            if (row.hunkHeader) {
                hunk = row.hunk;
                return true;
            }
            return !this.foldedHunks.has(hunk);
        });
    }

    isHunkFolded(hunk: string): boolean {
        return this.foldedHunks.has(hunk);
    }

    toggleHunkFold(hunk: string): void {
        const next = new Set(this.foldedHunks);
        if (next.has(hunk)) {
            next.delete(hunk);
        } else if (hunk) {
            next.add(hunk);
        }
        this.foldedHunks = next;
    }

    async onInit(): Promise<void> {
        const initialRoot = this.rootPath;
        this.fileOpenHandler = (path, line) => { void this.openFile(path, line); };
        const cleanup = this.adapter.onFileOpenRequest?.(this.fileOpenHandler);
        this.fileOpenCleanup = typeof cleanup === 'function' ? cleanup : undefined;
        await this.loadDirectory(initialRoot);
        if (initialRoot) {
            this.expanded = [initialRoot];
        }
        let restoredByReload = false;
        if (this.rootPath !== initialRoot) {
            await this.reload();
            restoredByReload = true;
        }
        this.workspaceInitialized = true;
        if (!restoredByReload) {
            await this.restoreWorkspaceEditorTabs();
        }
        const pending = this.adapter.takePendingFileRequest?.();
        if (pending?.path) {
            await this.openFile(pending.path, pending.line || 0);
        }
    }

    onDestroy(): void {
        this.fileOpenCleanup?.();
        this.fileOpenCleanup = undefined;
    }
    async reload(): Promise<void> {
        this.error = '';
        this.resetTreeState();
        this.entries = {};
        this.expanded = this.rootPath ? [this.rootPath] : [];
        this.resetEditorTabs();
        await this.loadDirectory(this.rootPath);
        await this.restoreWorkspaceEditorTabs();
        if (this.mode === 'changes') {
            await this.loadChanges();
        } else if (this.mode === 'trash') {
            await this.loadTrash();
        }
    }
    setMode(mode: 'files' | 'changes' | 'trash'): void {
        this.mode = mode;
        this.restoreScroll(() => this.fileTree, `tree:${mode}`);
        this.purgeConfirm = '';
        this.emptyTrashConfirm = false;
        this.trashMessage = '';
        if (mode === 'changes') {
            void this.loadChanges();
        } else if (mode === 'trash') {
            void this.loadTrash();
        }
    }

    async loadChanges(): Promise<void> {
        this.changesLoading = true;
        try {
            const changes = await this.adapter.diff(this.diffStaged);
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

    selectChange(change: AgentWorkspaceChange): void {
        this.selectedChangePath = change.path;
        this.pendingRevertHunk = '';
        this.restoreScroll(() => this.diffBody, `changes:${change.path}`);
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
            const result = await this.adapter.commit(message);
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
            await this.adapter.stageFile(this.selectedChange.path);
            await this.loadChanges();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    async unstageSelectedFile(): Promise<void> {
        if (!this.selectedChange?.path) return;
        try {
            await this.adapter.unstageFile(this.selectedChange.path);
            await this.loadChanges();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    async applyHunk(hunk: string): Promise<void> {
        if (!this.selectedChange?.path || !hunk) return;
        try {
            if (this.diffStaged) {
                await this.adapter.unstageHunk(this.selectedChange.path, hunk);
            } else {
                await this.adapter.stageHunk(this.selectedChange.path, hunk);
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
            await this.adapter.revertHunk(this.selectedChange.path, hunk);
            this.pendingRevertHunk = '';
            await this.loadChanges();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    protected async loadDirectory(directory: string): Promise<void> {
        try {
            const entries = await this.adapter.list(directory);
            this.entries = { ...this.entries, [directory]: entries };
            this.error = '';
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    toggleSymbols(): void { this.showSymbols = !this.showSymbols; }

    jumpToSymbol(symbol: WorkspaceSymbol): void {
        this.showSymbols = false;
        this.previewBody?.scrollToLine(symbol.line);
    }

    scrollPreviewToLine(line: number): void {
        this.previewBody?.scrollToLineWhenReady(line);
    }

    private restorePreviewScroll(key: string): void {
        this.restoreScroll(() => this.previewBody, key);
    }

    onTreeScroll(position: [number, number]): void {
        this.rememberScroll(`tree:${this.mode}`, position);
    }

    onPreviewScroll(position: [number, number]): void {
        this.rememberScroll(`files:${this.selectedPath}`, position);
    }

    onDiffScroll(position: [number, number]): void {
        this.rememberScroll(`changes:${this.selectedChangePath}`, position);
    }

    onDiffGroupToggle(open: boolean): void {
        this.diffGroupOpen = open;
    }

    private rememberScroll(key: string, position: [number, number]): void {
        const top = Number(position?.[0] || 0);
        this.scrollOffsets.set(key, Math.max(0, top));
    }

    private restoreScroll(target: () => { scrollTop: number } | undefined, key: string): void {
        const top = this.scrollOffsets.get(key) || 0;
        void Promise.resolve().then(() => {
            const view = target();
            if (view) view.scrollTop = top;
        });
    }

    openDiff(): void {
        this.adapter.openDiff?.();
    }

    close(): void {
        this.adapter.close?.();
    }
    private getter(proto: any, name: string): any {
        const getter = Object.getOwnPropertyDescriptor(proto, name)?.get;
        return getter ? getter.call(this) : undefined;
    }

    private callController(controller: any, name: string, args: any[]): any {
        return controller[name].apply(this, args);
    }

    relativeTime(value: number): string { return this.operations.relativeTime(value); }
    // Operations controller surface
    loadTrash(...args: any[]): any { return this.callController(this.operations, 'loadTrash', args); }
    restoreTrashEntry(...args: any[]): any { return this.callController(this.operations, 'restoreTrashEntry', args); }
    requestPurge(...args: any[]): any { return this.callController(this.operations, 'requestPurge', args); }
    purgeTrashEntry(...args: any[]): any { return this.callController(this.operations, 'purgeTrashEntry', args); }
    requestEmptyTrash(...args: any[]): any { return this.callController(this.operations, 'requestEmptyTrash', args); }
    emptyTrash(...args: any[]): any { return this.callController(this.operations, 'emptyTrash', args); }
    isSelected(...args: any[]): any { return this.callController(this.operations, 'isSelected', args); }
    toggleSelected(...args: any[]): any { return this.callController(this.operations, 'toggleSelected', args); }
    clearSelection(...args: any[]): any { return this.callController(this.operations, 'clearSelection', args); }
    openBatchMove(...args: any[]): any { return this.callController(this.operations, 'openBatchMove', args); }
    cancelBatchMove(...args: any[]): any { return this.callController(this.operations, 'cancelBatchMove', args); }
    updateBatchMovePath(...args: any[]): any { return this.callController(this.operations, 'updateBatchMovePath', args); }
    onBatchMoveKeydown(...args: any[]): any { return this.callController(this.operations, 'onBatchMoveKeydown', args); }
    batchMove(...args: any[]): any { return this.callController(this.operations, 'batchMove', args); }
    movePathsToDirectory(...args: any[]): any { return this.callController(this.operations, 'movePathsToDirectory', args); }
    openCreate(...args: any[]): any { return this.callController(this.operations, 'openCreate', args); }
    cancelCreate(...args: any[]): any { return this.callController(this.operations, 'cancelCreate', args); }
    updateCreatePath(...args: any[]): any { return this.callController(this.operations, 'updateCreatePath', args); }
    onCreateKeydown(...args: any[]): any { return this.callController(this.operations, 'onCreateKeydown', args); }
    submitCreate(...args: any[]): any { return this.callController(this.operations, 'submitCreate', args); }
    createFile(...args: any[]): any { return this.callController(this.operations, 'createFile', args); }
    createFolder(...args: any[]): any { return this.callController(this.operations, 'createFolder', args); }
    openRename(...args: any[]): any { return this.callController(this.operations, 'openRename', args); }
    cancelRename(...args: any[]): any { return this.callController(this.operations, 'cancelRename', args); }
    updateRenamePath(...args: any[]): any { return this.callController(this.operations, 'updateRenamePath', args); }
    onRenameKeydown(...args: any[]): any { return this.callController(this.operations, 'onRenameKeydown', args); }
    renameFile(...args: any[]): any { return this.callController(this.operations, 'renameFile', args); }
    openMove(...args: any[]): any { return this.callController(this.operations, 'openMove', args); }
    cancelMove(...args: any[]): any { return this.callController(this.operations, 'cancelMove', args); }
    updateMovePath(...args: any[]): any { return this.callController(this.operations, 'updateMovePath', args); }
    onMoveKeydown(...args: any[]): any { return this.callController(this.operations, 'onMoveKeydown', args); }
    moveFile(...args: any[]): any { return this.callController(this.operations, 'moveFile', args); }
    requestDelete(...args: any[]): any { return this.callController(this.operations, 'requestDelete', args); }
    requestRowDelete(...args: any[]): any { return this.callController(this.operations, 'requestRowDelete', args); }
    cancelRowDelete(...args: any[]): any { return this.callController(this.operations, 'cancelRowDelete', args); }
    deleteFile(...args: any[]): any { return this.callController(this.operations, 'deleteFile', args); }

    // Keyboard controller surface
    rowTabIndex(...args: any[]): any { return this.callController(this.keyboard, 'rowTabIndex', args); }
    rememberTreeFocus(...args: any[]): any { return this.callController(this.keyboard, 'rememberTreeFocus', args); }
    filterResultTabIndex(...args: any[]): any { return this.callController(this.keyboard, 'filterResultTabIndex', args); }
    rememberFilterFocus(...args: any[]): any { return this.callController(this.keyboard, 'rememberFilterFocus', args); }
    onRowKeydown(...args: any[]): any { return this.callController(this.keyboard, 'onRowKeydown', args); }
    onTreeFilterKeydown(...args: any[]): any { return this.callController(this.keyboard, 'onTreeFilterKeydown', args); }
    onFilterResultKeydown(...args: any[]): any { return this.callController(this.keyboard, 'onFilterResultKeydown', args); }
    resetTreeTypeahead(...args: any[]): any { return this.callController(this.keyboard, 'resetTreeTypeahead', args); }
    treeViewport(...args: any[]): any { return this.callController(this.keyboard, 'treeViewport', args); }
    focusTreeRow(...args: any[]): any { return this.callController(this.keyboard, 'focusTreeRow', args); }
    focusRowActionControl(...args: any[]): any { return this.callController(this.keyboard, 'focusRowActionControl', args); }
    focusFilterResult(...args: any[]): any { return this.callController(this.keyboard, 'focusFilterResult', args); }
    focusFilterInput(...args: any[]): any { return this.callController(this.keyboard, 'focusFilterInput', args); }

    // Menu controller surface
    openRowMenu(...args: any[]): any { return this.callController(this.menuController, 'openRowMenu', args); }
    openRowMenuAt(...args: any[]): any { return this.callController(this.menuController, 'openRowMenuAt', args); }
    openFilterResultMenu(...args: any[]): any { return this.callController(this.menuController, 'openFilterResultMenu', args); }
    openFilterMenuAt(...args: any[]): any { return this.callController(this.menuController, 'openFilterMenuAt', args); }
    openPreviewMenu(...args: any[]): any { return this.callController(this.menuController, 'openPreviewMenu', args); }
    openTreeMenu(...args: any[]): any { return this.callController(this.menuController, 'openTreeMenu', args); }
    closeRowMenu(...args: any[]): any { return this.callController(this.menuController, 'closeRowMenu', args); }
    selectRowMenu(...args: any[]): any { return this.callController(this.menuController, 'selectRowMenu', args); }
    cancelRowAction(...args: any[]): any { return this.callController(this.menuController, 'cancelRowAction', args); }
    editFileFromMenu(...args: any[]): any { return this.callController(this.menuController, 'editFileFromMenu', args); }
    focusCreateInput(...args: any[]): any { return this.callController(this.menuController, 'focusCreateInput', args); }
    get rowMenuItems(): import('@tsdi/components/ui/context-menu').ContextMenuItem[] { return this.getter(WorkspaceFilesMenuController.prototype, 'rowMenuItems'); }
    get rowMenuSelectAction(): (item: import('@tsdi/components/ui/context-menu').ContextMenuItem) => void { return this.getter(WorkspaceFilesMenuController.prototype, 'rowMenuSelectAction'); }
    get rowMenuCloseAction(): (reason?: string) => void { return this.getter(WorkspaceFilesMenuController.prototype, 'rowMenuCloseAction'); }

    // Editor tabs controller surface
    editorTabIndex(...args: any[]): any { return this.callController(this.editorController, 'editorTabIndex', args); }
    selectEditorTab(...args: any[]): any { return this.callController(this.editorController, 'selectEditorTab', args); }
    requestCloseEditorTab(...args: any[]): any { return this.callController(this.editorController, 'requestCloseEditorTab', args); }
    confirmDiscardCloseEditorTab(...args: any[]): any { return this.callController(this.editorController, 'confirmDiscardCloseEditorTab', args); }
    cancelCloseEditorTab(...args: any[]): any { return this.callController(this.editorController, 'cancelCloseEditorTab', args); }
    saveAndCloseEditorTab(...args: any[]): any { return this.callController(this.editorController, 'saveAndCloseEditorTab', args); }
    closeEditorTab(...args: any[]): any { return this.callController(this.editorController, 'closeEditorTab', args); }
    onEditorTabKeydown(...args: any[]): any { return this.callController(this.editorController, 'onEditorTabKeydown', args); }
    openFile(...args: any[]): any { return this.callController(this.editorController, 'openFile', args); }
    startEdit(...args: any[]): any { return this.callController(this.editorController, 'startEdit', args); }
    cancelEdit(...args: any[]): any { return this.callController(this.editorController, 'cancelEdit', args); }
    updateDraft(...args: any[]): any { return this.callController(this.editorController, 'updateDraft', args); }
    save(...args: any[]): any { return this.callController(this.editorController, 'save', args); }
    resetEditorTabs(...args: any[]): any { return this.callController(this.editorController, 'resetEditorTabs', args); }
    remapEditorPaths(...args: any[]): any { return this.callController(this.editorController, 'remapEditorPaths', args); }
    removeEditorPaths(...args: any[]): any { return this.callController(this.editorController, 'removeEditorPaths', args); }
    displayPath(...args: any[]): any { return this.callController(this.editorController, 'displayPath', args); }
    restoreWorkspaceEditorTabs(...args: any[]): any { return this.callController(this.editorController, 'restoreWorkspaceEditorTabs', args); }
    get openTabs(): import('./AgentWorkspaceFilesEditorTabs').WorkspaceEditorTabView[] { return this.getter(WorkspaceFilesEditorTabsController.prototype, 'openTabs'); }
    get pendingCloseLabel(): string { return this.getter(WorkspaceFilesEditorTabsController.prototype, 'pendingCloseLabel'); }

    // Tree controller surface
    activate(...args: any[]): any { return this.callController(this.treeController, 'activate', args); }
    showMoreRows(...args: any[]): any { return this.callController(this.treeController, 'showMoreRows', args); }
    onTreeFilterInput(...args: any[]): any { return this.callController(this.treeController, 'onTreeFilterInput', args); }
    clearTreeFilter(...args: any[]): any { return this.callController(this.treeController, 'clearTreeFilter', args); }
    runTreeFilter(...args: any[]): any { return this.callController(this.treeController, 'runTreeFilter', args); }
    openFilterResult(...args: any[]): any { return this.callController(this.treeController, 'openFilterResult', args); }
    revealPath(...args: any[]): any { return this.callController(this.treeController, 'revealPath', args); }
    rowClass(...args: any[]): any { return this.callController(this.treeController, 'rowClass', args); }
    rowStyle(...args: any[]): any { return this.callController(this.treeController, 'rowStyle', args); }
    changeGlyph(...args: any[]): any { return this.callController(this.treeController, 'changeGlyph', args); }
    clearTreeDrag(...args: any[]): any { return this.callController(this.treeController, 'clearTreeDrag', args); }
    onRowDragStart(...args: any[]): any { return this.callController(this.treeController, 'onRowDragStart', args); }
    onRowDragOver(...args: any[]): any { return this.callController(this.treeController, 'onRowDragOver', args); }
    onRowDragLeave(...args: any[]): any { return this.callController(this.treeController, 'onRowDragLeave', args); }
    onRowDrop(...args: any[]): any { return this.callController(this.treeController, 'onRowDrop', args); }
    onRowDragEnd(...args: any[]): any { return this.callController(this.treeController, 'onRowDragEnd', args); }
    onRootDragOver(...args: any[]): any { return this.callController(this.treeController, 'onRootDragOver', args); }
    onRootDragLeave(...args: any[]): any { return this.callController(this.treeController, 'onRootDragLeave', args); }
    onRootDrop(...args: any[]): any { return this.callController(this.treeController, 'onRootDrop', args); }
    dropDraggedPaths(...args: any[]): any { return this.callController(this.treeController, 'dropDraggedPaths', args); }
    resetTreeState(...args: any[]): any { return this.callController(this.treeController, 'resetTreeState', args); }
    refreshTree(...args: any[]): any { return this.callController(this.treeController, 'refreshTree', args); }
    searchTreeFiles(...args: any[]): any { return this.callController(this.treeController, 'searchTreeFiles', args); }
    scheduleRevealScroll(...args: any[]): any { return this.callController(this.treeController, 'scheduleRevealScroll', args); }
    scrollRowIntoView(...args: any[]): any { return this.callController(this.treeController, 'scrollRowIntoView', args); }
    get rows(): WorkspaceRow[] { return this.getter(WorkspaceFilesTreeController.prototype, 'rows'); }
    get filterActive(): boolean { return this.getter(WorkspaceFilesTreeController.prototype, 'filterActive'); }

    // Remaining controller internals
    refreshContainers(...args: any[]): any { return this.callController(this.operations, 'refreshContainers', args); }
    absolutePath(...args: any[]): any { return this.callController(this.operations, 'absolutePath', args); }
    samePath(...args: any[]): any { return this.callController(this.operations, 'samePath', args); }
    removedPathIncludes(...args: any[]): any { return this.callController(this.operations, 'removedPathIncludes', args); }
    remapDirectoryPaths(...args: any[]): any { return this.callController(this.operations, 'remapDirectoryPaths', args); }
    movedPreviewPath(...args: any[]): any { return this.callController(this.operations, 'movedPreviewPath', args); }
    remapMovedDirectories(...args: any[]): any { return this.callController(this.operations, 'remapMovedDirectories', args); }
    remapSelectedPath(...args: any[]): any { return this.callController(this.operations, 'remapSelectedPath', args); }
    setError(...args: any[]): any { return this.callController(this.operations, 'setError', args); }
    openPathMenuAt(...args: any[]): any { return this.callController(this.menuController, 'openPathMenuAt', args); }
    previewMenuItems(...args: any[]): any { return this.callController(this.menuController, 'previewMenuItems', args); }
    selectPreviewMenu(...args: any[]): any { return this.callController(this.menuController, 'selectPreviewMenu', args); }
    editorTabRelativePath(...args: any[]): any { return this.callController(this.editorController, 'editorTabRelativePath', args); }
    editorTabsSnapshot(...args: any[]): any { return this.callController(this.editorController, 'editorTabsSnapshot', args); }
    scheduleEditorTabsSave(...args: any[]): any { return this.callController(this.editorController, 'scheduleEditorTabsSave', args); }
    editorTabPath(...args: any[]): any { return this.callController(this.editorController, 'editorTabPath', args); }
    editorTabDirty(...args: any[]): any { return this.callController(this.editorController, 'editorTabDirty', args); }
    stashActiveEdit(...args: any[]): any { return this.callController(this.editorController, 'stashActiveEdit', args); }
    forgetPendingEdit(...args: any[]): any { return this.callController(this.editorController, 'forgetPendingEdit', args); }
    canDropOn(...args: any[]): any { return this.callController(this.treeController, 'canDropOn', args); }
}
