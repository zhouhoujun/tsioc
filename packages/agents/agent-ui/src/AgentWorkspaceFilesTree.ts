import type { AgentWorkspaceChange, AgentWorkspaceEntry, AgentWorkspaceFilesAdapter } from './AgentWorkspaceFilesAdapter';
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
    workspaceRowStyle,
    type WorkspaceRow
} from './AgentWorkspaceFilesModel';

/** Surface the tree mixin needs from the workspace component. */
interface WorkspaceFilesTreeHost {
    readonly adapter: AgentWorkspaceFilesAdapter;
    readonly rootPath: string;
    entries: Record<string, AgentWorkspaceEntry[]>;
    expanded: string[];
    selectedPath: string;
    mode: 'files' | 'changes' | 'trash';
    editing: boolean;
    error: string;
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
export interface WorkspaceFilesTreeController {
    treePageSize: number;
    pageLimits: Record<string, number>;
    treeFilter: string;
    filterLoading: boolean;
    filterError: string;
    filterGeneration: number;
    draggingPaths: string[];
    dropTargetPath: string;
    revealTarget: string;
    filterResults: string[];
    filterFocusPath: string;
    treeFocusPath: string;
    batchMoving: boolean;
    selectedPaths: string[];
    rootPath: string;
    entries: Record<string, AgentWorkspaceEntry[]>;
    expanded: string[];
    selectedPath: string;
    mode: 'files' | 'changes' | 'trash';
    editing: boolean;
    error: string;
    adapter: AgentWorkspaceFilesAdapter;
    loadDirectory(directory: string): Promise<void>;
    openFile(path: string, line?: number): Promise<void>;
    loadChanges(): Promise<void>;
    loadTrash(): Promise<void>;
    isSelected(path: string): boolean;
    movePathsToDirectory(paths: readonly string[], destination: string): Promise<{ moved: Array<{ from: string; to: string }>; failed: boolean }>;
    focusTreeRow(path: string, attempt?: number): void;
    focusFilterResult(path: string, attempt?: number): void;
    resetTreeTypeahead(): void;
    treeViewport(): HTMLElement | undefined;
    closeRowMenu(): void;
    cancelRename(): void;
    cancelMove(): void;
    cancelRowDelete(): void;
    cancelCreate(): void;
    cancelBatchMove(): void;
}

export class WorkspaceFilesTreeController {


    get rows(): WorkspaceRow[] {
        const host = this;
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
            const expanded = this.expanded.includes(row.path);
            this.expanded = expanded
                ? this.expanded.filter((path: string) => path !== row.path)
                : [...this.expanded, row.path];
            if (!expanded && !this.entries[row.path]) {
                await this.loadDirectory(row.path);
            }
            return;
        }
        await this.openFile(row.path);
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
        await this.openFile(path);
    }

    /**
     * Expand every ancestor of `path`, widen only the directory pages needed to
     * make it visible, then scroll its row into view.
     */
    async revealPath(path: string): Promise<void> {
        const host = this;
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
            const entries = (host.entries[directory] || []) as AgentWorkspaceEntry[];
            const childIndex = entries.findIndex((entry: AgentWorkspaceEntry) => workspaceJoin(directory, entry.name) === child);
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

    changeGlyph(change: AgentWorkspaceChange): string {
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
        const root = this.rootPath;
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
        if (this.dropTargetPath === this.rootPath) this.dropTargetPath = '';
    }

    async onRootDrop(event?: DragEvent): Promise<void> {
        if (!event || event.target !== event.currentTarget) return;
        event.preventDefault?.();
        event.stopPropagation?.();
        const root = this.rootPath;
        if (!root || !this.canDropOn(root)) {
            this.clearTreeDrag();
            return;
        }
        await this.dropDraggedPaths(root);
    }

    async dropDraggedPaths(destination: string): Promise<void> {
        const paths = normalizeWorkspaceMovePaths(this.rootPath, this.draggingPaths);
        this.clearTreeDrag();
        if (!paths.length || !destination) return;
        const root = this.rootPath;
        const absoluteDestination = workspaceAbsolutePath(root, destination);
        const result = await this.movePathsToDirectory(paths, destination);
        if (!result.moved.length) return;
        if (absoluteDestination && absoluteDestination !== root && !this.expanded.includes(absoluteDestination)) {
            this.expanded = [...this.expanded, absoluteDestination];
        }
        if (result.moved.length === 1) {
            this.focusTreeRow(result.moved[0].to);
        } else if (absoluteDestination && absoluteDestination !== root) {
            this.focusTreeRow(absoluteDestination);
        }
    }

    private canDropOn(destination: string): boolean {
        if (!destination || !this.draggingPaths.length || this.batchMoving) return false;
        const root = this.rootPath;
        const absoluteDestination = workspaceAbsolutePath(root, destination);
        if (!absoluteDestination) return false;
        return normalizeWorkspaceMovePaths(root, this.draggingPaths).some(path => {
            const source = workspaceAbsolutePath(root, path);
            if (!source || workspacePathContains(source, absoluteDestination)) return false;
            return workspaceParentPath(source) !== absoluteDestination;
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
        const host = this;
        const root = host.rootPath;
        const expanded = [...new Set(host.expanded.filter((path: string) => path === root || workspacePathContains(root, path)))];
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
        const service = this.adapter as AgentWorkspaceFilesAdapter & {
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