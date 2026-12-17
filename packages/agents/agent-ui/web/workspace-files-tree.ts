import type { ContextMenuItem } from '@tsdi/components/ui/context-menu';
import type { AgentWebWorkspaceChange, AgentWebWorkspaceEntry, AgentWebWorkspaceService } from '../web-console/workspace-service';
import type { AgentWebTranslator } from './web-i18n';
import {
    WORKSPACE_TREE_PAGE_SIZE,
    buildWorkspaceTreeRows,
    normalizeWorkspaceMovePaths,
    workspaceAbsolutePath,
    workspaceAncestorPaths,
    workspaceChangeGlyph,
    workspaceJoin,
    workspaceParentPath,
    workspacePathContains,
    workspaceRowGlyph,
    workspaceRowStyle,
    type WorkspaceRow
} from './workspace-files-model';
import { WorkspaceFilesEditorTabs } from './workspace-files-editor-tabs';

/** Surface the tree mixin needs from the workspace component. */
interface WorkspaceFilesTreeHost {
    readonly workspaceService: AgentWebWorkspaceService;
    readonly webTranslator: AgentWebTranslator;
    readonly rootPath: string;
    entries: Record<string, AgentWebWorkspaceEntry[]>;
    expanded: string[];
    selectedPath: string;
    mode: 'files' | 'changes' | 'trash';
    editing: boolean;
    error: string;
    readonly fileTree?: { viewport?: { nativeElement?: unknown } };
    webText(key: string, params?: Record<string, unknown>): string;
    loadDirectory(directory: string): Promise<void>;
    openFile(path: string, line?: number): Promise<void>;
    loadChanges(): Promise<void>;
    loadTrash(): Promise<void>;
}

/** Maximum rows fetched for the tree filter (matches the gateway budget). */
const TREE_FILTER_LIMIT = 40;

/**
 * Lazy file tree state: flattened rows, per-directory pagination, path filter
 * and reveal-in-tree.
 *
 * Kept out of `workspace-files.ts` so the component template stays within the
 * source-size budget; everything runs against the reactive component instance
 * (`this`), so writes still go through the proxy.
 */
export abstract class WorkspaceFilesTree extends WorkspaceFilesEditorTabs {
    /** Rows rendered per directory before the tail collapses into a "more" row. */
    treePageSize = WORKSPACE_TREE_PAGE_SIZE;
    /** Per-directory visible count; missing means one page. */
    pageLimits: Record<string, number> = {};
    treeFilter = '';
    filterLoading = false;
    filterError = '';
    private filterGeneration = 0;
    rowMenuOpen = false;
    rowMenuX = 0;
    rowMenuY = 0;
    rowMenuPath = '';
    rowMenuDirectory = false;
    rowMenuFromFilter = false;
    draggingPaths: string[] = [];
    dropTargetPath = '';
    private revealTarget = '';

    private get treeHost(): WorkspaceFilesTreeHost {
        return this as unknown as WorkspaceFilesTreeHost;
    }

    get rows(): WorkspaceRow[] {
        const host = this.treeHost;
        return buildWorkspaceTreeRows({
            root: host.rootPath,
            entries: host.entries,
            expanded: host.expanded,
            limits: this.pageLimits,
            pageSize: this.treePageSize
        });
    }

    /** True when the filter box holds enough characters to query the gateway. */
    get filterActive(): boolean {
        return this.treeFilter.trim().length >= 2;
    }

    async activate(row: WorkspaceRow): Promise<void> {
        if (row.more) {
            this.showMoreRows(row);
            return;
        }
        if (row.kind === 'directory') {
            const expanded = this.treeHost.expanded.includes(row.path);
            this.treeHost.expanded = expanded
                ? this.treeHost.expanded.filter(path => path !== row.path)
                : [...this.treeHost.expanded, row.path];
            if (!expanded && !this.treeHost.entries[row.path]) {
                await this.treeHost.loadDirectory(row.path);
            }
            return;
        }
        await this.treeHost.openFile(row.path);
    }

    /** Reveal the next page of a directory that was collapsed behind a "more" row. */
    showMoreRows(row: WorkspaceRow): void {
        if (!row.more || !row.directory) {
            return;
        }
        const current = Math.max(this.treePageSize, Number(this.pageLimits[row.directory]) || 0);
        this.pageLimits = { ...this.pageLimits, [row.directory]: current + this.treePageSize };
    }

    onTreeFilterInput(event: Event): void {
        const target = event?.target as HTMLInputElement | null;
        this.treeFilter = String(target?.value ?? '');
        void this.runTreeFilter();
    }

    clearTreeFilter(): void {
        this.treeFilter = '';
        this.filterResults = [];
        this.filterError = '';
        this.filterLoading = false;
        this.filterFocusPath = '';
        this.filterGeneration += 1;
    }

    async runTreeFilter(): Promise<void> {
        const query = this.treeFilter.trim();
        const generation = ++this.filterGeneration;
        if (query.length < 2) {
            this.filterResults = [];
            this.filterLoading = false;
            this.filterError = '';
            this.filterFocusPath = '';
            return;
        }
        this.filterLoading = true;
        this.filterError = '';
        try {
            const results = await this.searchTreeFiles(query);
            if (generation !== this.filterGeneration) {
                return;
            }
            this.filterResults = results;
            if (this.filterFocusPath && !results.includes(this.filterFocusPath)) {
                this.filterFocusPath = '';
            }
        } catch (error) {
            if (generation !== this.filterGeneration) {
                return;
            }
            this.filterResults = [];
            this.filterFocusPath = '';
            this.filterError = error instanceof Error ? error.message : String(error);
        } finally {
            if (generation === this.filterGeneration) {
                this.filterLoading = false;
            }
        }
    }

    /** Open a filter hit and reveal it in the tree once the filter clears. */
    async openFilterResult(path: string): Promise<void> {
        this.clearTreeFilter();
        await this.treeHost.openFile(path);
    }

    /**
     * Expand every ancestor of `path`, widen only the directory pages needed to
     * make it visible, then scroll its row into view.
     */
    async revealPath(path: string): Promise<void> {
        const host = this.treeHost;
        const absolute = workspaceAbsolutePath(host.rootPath, path);
        if (!absolute) {
            return;
        }
        this.revealTarget = absolute;
        const ancestors = workspaceAncestorPaths(host.rootPath, path);
        for (const directory of ancestors) {
            if (!host.entries[directory]) {
                await host.loadDirectory(directory);
            }
            if (!host.expanded.includes(directory)) {
                host.expanded = [...host.expanded, directory];
            }
        }
        const chain = [host.rootPath, ...ancestors, absolute];
        const limits = { ...this.pageLimits };
        let changed = false;
        for (let index = 0; index < chain.length - 1; index += 1) {
            const directory = chain[index];
            const child = chain[index + 1];
            const entries = host.entries[directory] || [];
            const childIndex = entries.findIndex(entry => workspaceJoin(directory, entry.name) === child);
            if (childIndex < 0) {
                continue;
            }
            const needed = childIndex + 1;
            if (Math.max(this.treePageSize, Number(limits[directory]) || 0) < needed) {
                limits[directory] = needed;
                changed = true;
            }
        }
        if (changed) {
            this.pageLimits = limits;
        }
        this.scheduleRevealScroll(absolute);
    }

    /** Right-click a tree row to open its action menu. */
    openRowMenu(row: WorkspaceRow, event: Event): void {
        if (!row || row.more) return;
        event?.preventDefault?.();
        const pointer = event as MouseEvent;
        this.openRowMenuAt(row, Number(pointer?.clientX) || 8, Number(pointer?.clientY) || 8);
    }

    /** Open the row action menu at explicit pointer/keyboard coordinates. */
    openRowMenuAt(row: WorkspaceRow, x: number, y: number): void {
        if (!row || row.more) return;
        this.openPathMenuAt(row.path, row.kind === 'directory', x, y, false);
    }

    /** Right-click a filtered hit; the menu targets the flat result path. */
    openFilterResultMenu(path: string, event?: Event): void {
        if (!path) return;
        event?.preventDefault?.();
        const pointer = event as MouseEvent;
        this.openFilterMenuAt(path, Number(pointer?.clientX) || 8, Number(pointer?.clientY) || 8);
    }

    openFilterMenuAt(path: string, x: number, y: number): void {
        if (!path) return;
        this.openPathMenuAt(path, false, x, y, true);
    }

    private openPathMenuAt(path: string, directory: boolean, x: number, y: number, fromFilter: boolean): void {
        if (fromFilter) {
            if (this.filterResults.includes(path)) this.filterFocusPath = path;
        } else {
            this.treeFocusPath = path;
        }
        this.rowMenuPath = path;
        this.rowMenuDirectory = directory;
        this.rowMenuFromFilter = fromFilter;
        this.rowMenuX = Math.max(0, Number(x) || 8);
        this.rowMenuY = Math.max(0, Number(y) || 8);
        this.rowMenuOpen = true;
    }

    /** Row class including transient drag source / drop target affordances. */
    rowClass(row: WorkspaceRow): string {
        const base = row.more ? 'is-more' : row.kind === 'directory' ? 'is-dir' : 'is-file';
        const dragging = !row.more && this.draggingPaths.includes(row.path) ? ' is-dragging' : '';
        const dropping = !row.more && this.dropTargetPath === row.path ? ' is-drop-target' : '';
        return `${base}${dragging}${dropping}`;
    }

    rowStyle(depth: number): Record<string, string> {
        return workspaceRowStyle(depth);
    }

    rowGlyph(row: WorkspaceRow): string {
        return workspaceRowGlyph(row);
    }

    changeGlyph(change: AgentWebWorkspaceChange): string {
        return workspaceChangeGlyph(change);
    }

    clearTreeDrag(): void {
        if (this.draggingPaths.length) this.draggingPaths = [];
        if (this.dropTargetPath) this.dropTargetPath = '';
    }

    onRowDragStart(row: WorkspaceRow, event?: DragEvent): void {
        if (!row || row.more) {
            event?.preventDefault?.();
            return;
        }
        const target = event?.target as Element | null;
        if (target?.closest?.('input')) {
            event?.preventDefault?.();
            return;
        }
        const selected = this.isSelected(row.path);
        const paths = selected && this.selectedPaths.length ? this.selectedPaths : [row.path];
        if (!selected) {
            this.selectedPaths = [row.path];
        }
        this.draggingPaths = [...new Set(paths.filter(Boolean))];
        this.dropTargetPath = '';
        this.treeFocusPath = row.path;
        if (event?.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData?.('text/plain', this.draggingPaths.join('\n'));
        }
    }

    onRowDragOver(row: WorkspaceRow, event?: DragEvent): void {
        if (!row || row.more || row.kind !== 'directory' || !this.canDropOn(row.path)) {
            if (this.dropTargetPath) this.dropTargetPath = '';
            return;
        }
        event?.preventDefault?.();
        event?.stopPropagation?.();
        if (event?.dataTransfer) event.dataTransfer.dropEffect = 'move';
        if (this.dropTargetPath !== row.path) this.dropTargetPath = row.path;
    }

    onRowDragLeave(row: WorkspaceRow, event?: DragEvent): void {
        const current = event?.currentTarget as Node | null;
        const related = event?.relatedTarget as Node | null;
        if (current && related && typeof current.contains === 'function' && current.contains(related)) return;
        if (row && this.dropTargetPath === row.path) this.dropTargetPath = '';
    }

    async onRowDrop(row: WorkspaceRow, event?: DragEvent): Promise<void> {
        event?.preventDefault?.();
        event?.stopPropagation?.();
        if (!row || row.more || row.kind !== 'directory' || !this.canDropOn(row.path)) {
            this.clearTreeDrag();
            return;
        }
        await this.dropDraggedPaths(row.path);
    }

    onRowDragEnd(): void {
        this.clearTreeDrag();
    }

    onRootDragOver(event?: DragEvent): void {
        if (!event || event.target !== event.currentTarget) return;
        const root = this.treeHost.rootPath;
        if (!root || !this.canDropOn(root)) {
            if (this.dropTargetPath === root) this.dropTargetPath = '';
            return;
        }
        event.preventDefault?.();
        event.stopPropagation?.();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        if (this.dropTargetPath !== root) this.dropTargetPath = root;
    }

    onRootDragLeave(event?: DragEvent): void {
        if (!event || event.target !== event.currentTarget) return;
        const current = event.currentTarget as Node | null;
        const related = event.relatedTarget as Node | null;
        if (current && related && typeof current.contains === 'function' && current.contains(related)) return;
        if (this.dropTargetPath === this.treeHost.rootPath) this.dropTargetPath = '';
    }

    async onRootDrop(event?: DragEvent): Promise<void> {
        if (!event || event.target !== event.currentTarget) return;
        event.preventDefault?.();
        event.stopPropagation?.();
        const root = this.treeHost.rootPath;
        if (!root || !this.canDropOn(root)) {
            this.clearTreeDrag();
            return;
        }
        await this.dropDraggedPaths(root);
    }

    async dropDraggedPaths(destination: string): Promise<void> {
        const paths = normalizeWorkspaceMovePaths(this.treeHost.rootPath, this.draggingPaths);
        this.clearTreeDrag();
        if (!paths.length || !destination) return;
        const root = this.treeHost.rootPath;
        const absoluteDestination = workspaceAbsolutePath(root, destination);
        const result = await this.movePathsToDirectory(paths, destination);
        if (!result.moved.length) return;
        if (absoluteDestination && absoluteDestination !== root && !this.treeHost.expanded.includes(absoluteDestination)) {
            this.treeHost.expanded = [...this.treeHost.expanded, absoluteDestination];
        }
        if (result.moved.length === 1) {
            this.focusTreeRow(result.moved[0].to);
        } else if (absoluteDestination && absoluteDestination !== root) {
            this.focusTreeRow(absoluteDestination);
        }
    }

    private canDropOn(destination: string): boolean {
        if (!destination || !this.draggingPaths.length || this.batchMoving) return false;
        const root = this.treeHost.rootPath;
        const absoluteDestination = workspaceAbsolutePath(root, destination);
        if (!absoluteDestination) return false;
        return normalizeWorkspaceMovePaths(root, this.draggingPaths).some(path => {
            const source = workspaceAbsolutePath(root, path);
            if (!source || workspacePathContains(source, absoluteDestination)) return false;
            return workspaceParentPath(source) !== absoluteDestination;
        });
    }

    get rowMenuItems(): ContextMenuItem[] {
        if (!this.rowMenuPath) return [];
        const items: ContextMenuItem[] = [];
        if (!this.rowMenuDirectory) {
            items.push({ id: 'open', label: this.treeHost.webText('openFile') });
        } else {
            items.push(
                { id: 'newFile', label: this.treeHost.webText('newFile') },
                { id: 'newFolder', label: this.treeHost.webText('newFolder') }
            );
        }
        items.push(
            { id: 'rename', label: this.treeHost.webText('rename') },
            { id: 'move', label: this.treeHost.webText('move') },
            { id: 'delete', label: this.treeHost.webText('delete'), danger: true }
        );
        return items;
    }

    get rowMenuSelectAction(): (item: ContextMenuItem) => void {
        return item => this.selectRowMenu(item);
    }

    get rowMenuCloseAction(): (reason?: string) => void {
        return reason => {
            const path = reason === 'escape' ? this.rowMenuPath : '';
            const fromFilter = this.rowMenuFromFilter;
            this.closeRowMenu();
            if (path) {
                if (fromFilter) this.focusFilterResult(path);
                else this.focusTreeRow(path);
            }
        };
    }

    closeRowMenu(): void {
        this.rowMenuOpen = false;
        this.rowMenuPath = '';
        this.rowMenuDirectory = false;
        this.rowMenuFromFilter = false;
    }

    selectRowMenu(item: ContextMenuItem): void {
        const path = this.rowMenuPath;
        const directory = this.rowMenuDirectory;
        const fromFilter = this.rowMenuFromFilter;
        this.closeRowMenu();
        if (!path || !item) return;
        if (item.id === 'newFile' || item.id === 'newFolder') {
            this.openCreate(item.id === 'newFile' ? 'file' : 'folder', directory ? path : '');
            this.focusCreateInput();
        } else if (item.id === 'open') {
            if (fromFilter) {
                void this.openFilterResult(path);
            } else {
                this.clearTreeFilter();
                void this.treeHost.openFile(path);
                this.focusTreeRow(path);
            }
        } else if (item.id === 'rename') {
            if (fromFilter) this.clearTreeFilter();
            this.openRename(path, directory);
            this.focusRowActionControl('input');
        } else if (item.id === 'move') {
            if (fromFilter) this.clearTreeFilter();
            this.openMove(path, directory);
            this.focusRowActionControl('input');
        } else if (item.id === 'delete') {
            if (fromFilter) this.clearTreeFilter();
            this.requestRowDelete(path, directory);
            this.focusRowActionControl('.is-danger');
        }
    }

    cancelRowAction(): void {
        if (this.renameOpen) {
            this.cancelRename();
        } else if (this.moveOpen) {
            this.cancelMove();
        } else {
            this.cancelRowDelete();
        }
    }

    private focusCreateInput(attempt = 0): void {
        void Promise.resolve().then(() => {
            if (!this.createOpen) return;
            const viewport = this.treeViewport();
            const input = typeof viewport?.querySelector === 'function'
                ? viewport.querySelector('.agent-web-workspace-inline[data-workspace-create="true"] input') as HTMLElement | null
                : null;
            if (input?.focus) {
                input.focus();
                return;
            }
            if (attempt < 4) this.focusCreateInput(attempt + 1);
        });
    }

    /** Reset filter, pagination and row actions after a workspace reload. */
    resetTreeState(): void {
        this.pageLimits = {};
        this.treeFilter = '';
        this.filterResults = [];
        this.filterError = '';
        this.filterLoading = false;
        this.filterFocusPath = '';
        this.revealTarget = '';
        this.treeFocusPath = '';
        this.resetTreeTypeahead();
        this.clearTreeDrag();
        this.filterGeneration += 1;
        this.closeRowMenu();
        this.cancelRename();
        this.cancelMove();
        this.cancelRowDelete();
    }

    /** Refresh loaded directories while keeping expansion, filter, pagination and preview. */
    async refreshTree(): Promise<void> {
        const host = this.treeHost;
        const root = host.rootPath;
        const expanded = [...new Set(host.expanded.filter(path => path === root || workspacePathContains(root, path)))];
        const limits = { ...this.pageLimits };
        const filter = this.treeFilter;
        const selected = host.selectedPath;
        host.error = '';
        this.resetTreeState();
        this.cancelCreate(); this.cancelBatchMove();
        host.entries = {};
        host.expanded = expanded.length ? expanded : (root ? [root] : []);
        this.pageLimits = limits;
        this.treeFilter = filter;
        await host.loadDirectory(root);
        for (const directory of host.expanded) {
            if (directory !== root) await host.loadDirectory(directory);
        }
        if (this.filterActive) await this.runTreeFilter();
        if (host.mode === 'changes') {
            await host.loadChanges();
        } else if (host.mode === 'trash') {
            await host.loadTrash();
        } else if (selected && !host.editing) {
            await host.openFile(selected);
        }
    }

    private async searchTreeFiles(query: string): Promise<string[]> {
        const service = this.treeHost.workspaceService as AgentWebWorkspaceService & {
            search?: (value: string, limit?: number) => Promise<string[]>;
        };
        if (typeof service.search === 'function') {
            const results = await service.search(query, TREE_FILTER_LIMIT);
            return (Array.isArray(results) ? results : []).slice(0, TREE_FILTER_LIMIT);
        }
        // Hosts without the workspace-wide search RPC still filter loaded rows.
        const lower = query.toLowerCase();
        return this.rows
            .filter(row => !row.more && row.path.toLowerCase().includes(lower))
            .map(row => row.path)
            .slice(0, TREE_FILTER_LIMIT);
    }

    private scheduleRevealScroll(path: string, attempt = 0): void {
        void Promise.resolve().then(() => {
            if (this.revealTarget !== path) {
                return;
            }
            if (this.scrollRowIntoView(path)) {
                return;
            }
            if (attempt < 8) {
                this.scheduleRevealScroll(path, attempt + 1);
            }
        });
    }

    private scrollRowIntoView(path: string): boolean {
        const viewport = this.treeViewport();
        if (!viewport || typeof viewport.querySelectorAll !== 'function') {
            return false;
        }
        const candidates = Array.from(viewport.querySelectorAll('[data-workspace-path]')) as HTMLElement[];
        const row = candidates.find(element => element.getAttribute?.('data-workspace-path') === path);
        if (!row) {
            return false;
        }
        if (typeof row.scrollIntoView === 'function') {
            row.scrollIntoView({ block: 'nearest' });
        } else {
            const offset = Number(row.offsetTop) || 0;
            viewport.scrollTop = Math.max(0, offset - 8);
        }
        return true;
    }
}
