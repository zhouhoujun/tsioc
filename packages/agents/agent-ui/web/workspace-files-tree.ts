import type { ContextMenuItem } from '@tsdi/components/ui/context-menu';
import type { AgentWebWorkspaceEntry, AgentWebWorkspaceService } from '../web-console/workspace-service';
import type { AgentWebTranslator } from './web-i18n';
import {
    WORKSPACE_TREE_PAGE_SIZE,
    buildWorkspaceTreeRows,
    workspaceAbsolutePath,
    workspaceAncestorPaths,
    workspaceJoin,
    type WorkspaceRow
} from './workspace-files-model';
import { WorkspaceFilesOperations } from './workspace-files-operations';

/** Surface the tree mixin needs from the workspace component. */
interface WorkspaceFilesTreeHost {
    readonly workspaceService: AgentWebWorkspaceService;
    readonly webTranslator: AgentWebTranslator;
    readonly rootPath: string;
    entries: Record<string, AgentWebWorkspaceEntry[]>;
    expanded: string[];
    readonly fileTree?: { viewport?: { nativeElement?: unknown } };
    webText(key: string, params?: Record<string, unknown>): string;
    loadDirectory(directory: string): Promise<void>;
    openFile(path: string, line?: number): Promise<void>;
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
export abstract class WorkspaceFilesTree extends WorkspaceFilesOperations {
    /** Rows rendered per directory before the tail collapses into a "more" row. */
    treePageSize = WORKSPACE_TREE_PAGE_SIZE;
    /** Per-directory visible count; missing means one page. */
    pageLimits: Record<string, number> = {};
    treeFilter = '';
    filterResults: string[] = [];
    filterLoading = false;
    filterError = '';
    private filterGeneration = 0;
    rowMenuOpen = false;
    rowMenuX = 0;
    rowMenuY = 0;
    rowMenuPath = '';
    rowMenuDirectory = false;
    /** Row that owns the tree's roving tab stop ('' keeps every row reachable). */
    treeFocusPath = '';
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

    /** Roving tab stop: the last focused row (or the first row) stays in the Tab order. */
    rowTabIndex(row: WorkspaceRow, index = 0): number {
        if (this.treeFocusPath) {
            return row.path === this.treeFocusPath ? 0 : -1;
        }
        return index === 0 ? 0 : -1;
    }

    rememberTreeFocus(row: WorkspaceRow): void {
        if (row && row.path !== this.treeFocusPath) {
            this.treeFocusPath = row.path;
        }
    }

    /** WAI-ARIA tree keyboard model over the flattened visible rows. */
    onRowKeydown(row: WorkspaceRow, event: any): void {
        if (!row || !event) return;
        const key = String(event.key || '');
        if (key === 'ContextMenu' || (event.shiftKey && key === 'F10')) {
            event.preventDefault?.();
            event.stopPropagation?.();
            const anchor = (event.currentTarget || event.target) as HTMLElement | undefined;
            const rect = anchor?.getBoundingClientRect?.();
            this.openRowMenuAt(row, rect ? rect.left + 16 : 8, rect ? rect.bottom : 8);
            return;
        }
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const rows = this.rows;
        const index = rows.findIndex(candidate => candidate.path === row.path);
        if (index < 0) return;
        const focusAt = (target: number): void => {
            if (target >= 0 && target < rows.length) {
                this.focusTreeRow(rows[target].path);
            }
        };
        if (key === 'ArrowDown' || key === 'ArrowUp') {
            event.preventDefault?.();
            event.stopPropagation?.();
            focusAt(index + (key === 'ArrowDown' ? 1 : -1));
            return;
        }
        if (key === 'Home' || key === 'End') {
            event.preventDefault?.();
            event.stopPropagation?.();
            focusAt(key === 'Home' ? 0 : rows.length - 1);
            return;
        }
        if (key === 'PageDown' || key === 'PageUp') {
            event.preventDefault?.();
            event.stopPropagation?.();
            const height = Math.max(26, Number(this.treeViewport()?.clientHeight) || 320);
            const page = Math.max(1, Math.floor(height / 26) - 1);
            const max = rows.length - 1;
            focusAt(Math.min(max, Math.max(0, index + (key === 'PageDown' ? page : -page))));
            return;
        }
        if (key === 'ArrowRight') {
            event.preventDefault?.();
            event.stopPropagation?.();
            if (row.kind !== 'directory' || row.more) return;
            if (!row.expanded) {
                void this.activate(row);
                return;
            }
            const child = rows[index + 1];
            if (child && child.depth > row.depth) {
                this.focusTreeRow(child.path);
            }
            return;
        }
        if (key === 'ArrowLeft') {
            event.preventDefault?.();
            event.stopPropagation?.();
            if (row.kind === 'directory' && !row.more && row.expanded) {
                void this.activate(row);
                return;
            }
            for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
                if (rows[cursor].depth < row.depth) {
                    this.focusTreeRow(rows[cursor].path);
                    return;
                }
            }
        }
    }

    private treeViewport(): HTMLElement | undefined {
        return this.treeHost.fileTree?.viewport?.nativeElement as HTMLElement | undefined;
    }

    private focusTreeRow(path: string, attempt = 0): void {
        if (!path) return;
        this.treeFocusPath = path;
        void Promise.resolve().then(() => {
            if (this.treeFocusPath !== path) return;
            const index = this.rows.findIndex(row => row.path === path);
            const viewport = this.treeViewport();
            const elements = index >= 0 && typeof viewport?.querySelectorAll === 'function'
                ? Array.from(viewport.querySelectorAll('.agent-web-workspace-row')) as HTMLElement[]
                : [];
            const element = elements[index];
            if (!element) {
                if (attempt < 4) this.focusTreeRow(path, attempt + 1);
                return;
            }
            element.focus?.();
            element.scrollIntoView?.({ block: 'nearest' });
        });
    }

    private focusRowActionControl(selector: string, attempt = 0): void {
        void Promise.resolve().then(() => {
            if (!this.actionTarget) return;
            const viewport = this.treeViewport();
            const control = typeof viewport?.querySelector === 'function'
                ? viewport.querySelector(`.agent-web-workspace-inline[data-workspace-action] ${selector}`) as HTMLElement | null
                : null;
            if (control?.focus) {
                control.focus();
                control.scrollIntoView?.({ block: 'nearest' });
                return;
            }
            if (attempt < 4) this.focusRowActionControl(selector, attempt + 1);
        });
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
        this.filterGeneration += 1;
    }

    async runTreeFilter(): Promise<void> {
        const query = this.treeFilter.trim();
        const generation = ++this.filterGeneration;
        if (query.length < 2) {
            this.filterResults = [];
            this.filterLoading = false;
            this.filterError = '';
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
        } catch (error) {
            if (generation !== this.filterGeneration) {
                return;
            }
            this.filterResults = [];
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
        this.treeFocusPath = row.path;
        this.rowMenuPath = row.path;
        this.rowMenuDirectory = row.kind === 'directory';
        this.rowMenuX = Math.max(0, Number(x) || 8);
        this.rowMenuY = Math.max(0, Number(y) || 8);
        this.rowMenuOpen = true;
    }

    get rowMenuItems(): ContextMenuItem[] {
        if (!this.rowMenuPath) return [];
        const items: ContextMenuItem[] = [];
        if (!this.rowMenuDirectory) {
            items.push({ id: 'open', label: this.treeHost.webText('openFile') });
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
            this.closeRowMenu();
            if (path) this.focusTreeRow(path);
        };
    }

    closeRowMenu(): void {
        this.rowMenuOpen = false;
        this.rowMenuPath = '';
        this.rowMenuDirectory = false;
    }

    selectRowMenu(item: ContextMenuItem): void {
        const path = this.rowMenuPath;
        const directory = this.rowMenuDirectory;
        this.closeRowMenu();
        if (!path || !item) return;
        if (item.id === 'open') {
            this.clearTreeFilter();
            void this.treeHost.openFile(path);
            this.focusTreeRow(path);
        } else if (item.id === 'rename') {
            this.openRename(path, directory);
            this.focusRowActionControl('input');
        } else if (item.id === 'move') {
            this.openMove(path, directory);
            this.focusRowActionControl('input');
        } else if (item.id === 'delete') {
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

    /** Reset filter, pagination and row actions after a workspace reload. */
    resetTreeState(): void {
        this.pageLimits = {};
        this.treeFilter = '';
        this.filterResults = [];
        this.filterError = '';
        this.filterLoading = false;
        this.revealTarget = '';
        this.treeFocusPath = '';
        this.filterGeneration += 1;
        this.closeRowMenu();
        this.cancelRename();
        this.cancelMove();
        this.cancelRowDelete();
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
