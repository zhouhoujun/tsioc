import type { WorkspaceRow } from './workspace-files-model';
import { WorkspaceFilesOperations } from './workspace-files-operations';

interface WorkspaceFilesKeyboardHost {
    readonly fileTree?: { viewport?: { nativeElement?: unknown } };
    readonly filterInput?: { nativeElement?: unknown };
}

/**
 * WAI-ARIA tree and filter-result keyboard model for the workspace drawer.
 *
 * Extracted from `workspace-files-tree.ts` so the tree state stays within the
 * source-size budget. Every method runs against the reactive component
 * instance (`this`), so focus state still goes through the proxy; only DOM
 * focus/scroll calls touch the rendered viewport.
 */
export abstract class WorkspaceFilesKeyboard extends WorkspaceFilesOperations {
    abstract treeFilter: string;
    abstract readonly filterActive: boolean;
    abstract filterLoading: boolean;
    abstract get rows(): WorkspaceRow[];

    filterResults: string[] = [];
    filterFocusPath = '';
    treeFocusPath = '';
    private treeTypeaheadBuffer = '';
    private treeTypeaheadAt = 0;

    abstract clearTreeFilter(): void;
    abstract openFilterResult(path: string): Promise<void>;
    abstract activate(row: WorkspaceRow): Promise<void>;
    abstract openRowMenuAt(row: WorkspaceRow, x: number, y: number): void;

    private get keyboardHost(): WorkspaceFilesKeyboardHost {
        return this as unknown as WorkspaceFilesKeyboardHost;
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

    /** Roving tab stop for filter results (falls back to the first hit). */
    filterResultTabIndex(path: string, index = 0): number {
        if (this.filterFocusPath && this.filterResults.includes(this.filterFocusPath)) {
            return path === this.filterFocusPath ? 0 : -1;
        }
        return index === 0 ? 0 : -1;
    }

    rememberFilterFocus(path: string): void {
        if (path && path !== this.filterFocusPath) {
            this.filterFocusPath = path;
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
        if (!event.isComposing && event.target === event.currentTarget
            && key.length === 1 && !/\s/.test(key)) {
            const match = this.typeaheadRow(key, index, rows);
            if (match) {
                event.preventDefault?.();
                event.stopPropagation?.();
                this.focusTreeRow(match.path);
            }
            return;
        }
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

    /** WAI-ARIA tree type-ahead over visible rows (same model as ui-tree). */
    private typeaheadRow(key: string, current: number, rows: WorkspaceRow[]): WorkspaceRow | undefined {
        const now = Date.now();
        if (now - this.treeTypeaheadAt > 700) {
            this.treeTypeaheadBuffer = '';
        }
        this.treeTypeaheadAt = now;
        const lower = key.toLocaleLowerCase();
        this.treeTypeaheadBuffer = this.treeTypeaheadBuffer && [...this.treeTypeaheadBuffer].every(ch => ch === lower)
            ? lower
            : `${this.treeTypeaheadBuffer}${lower}`;
        const find = (query: string): WorkspaceRow | undefined => {
            for (let offset = 1; offset <= rows.length; offset += 1) {
                const candidate = rows[((current + offset) % rows.length + rows.length) % rows.length];
                if (candidate && !candidate.more && candidate.name.toLocaleLowerCase().startsWith(query)) {
                    return candidate;
                }
            }
            return undefined;
        };
        const match = find(this.treeTypeaheadBuffer);
        if (match || this.treeTypeaheadBuffer === lower) {
            return match;
        }
        this.treeTypeaheadBuffer = lower;
        return find(lower);
    }

    /** Drop pending type-ahead input when the tree is reloaded or reset. */
    protected resetTreeTypeahead(): void {
        this.treeTypeaheadBuffer = '';
        this.treeTypeaheadAt = 0;
    }

    /** Keyboard model for the filter input: Enter opens the first hit, arrows enter the list. */
    onTreeFilterKeydown(event: any): void {
        if (!event) return;
        const key = String(event.key || '');
        if (key === 'Escape') {
            if (!this.treeFilter) return;
            event.preventDefault?.();
            event.stopPropagation?.();
            this.clearTreeFilter();
            this.focusFilterInput();
            return;
        }
        if (key === 'Enter') {
            if (!this.filterActive || this.filterLoading || !this.filterResults.length || event.isComposing) {
                return;
            }
            event.preventDefault?.();
            event.stopPropagation?.();
            void this.openFilterResult(this.filterResults[0]);
            return;
        }
        if (key === 'ArrowDown' || key === 'ArrowUp') {
            if (!this.filterActive || !this.filterResults.length) return;
            event.preventDefault?.();
            event.stopPropagation?.();
            const path = key === 'ArrowDown'
                ? this.filterResults[0]
                : this.filterResults[this.filterResults.length - 1];
            this.focusFilterResult(path);
        }
    }

    /** WAI-ARIA list navigation over the flat filter hit rows. */
    onFilterResultKeydown(path: string, event: any): void {
        if (!path || !event) return;
        const key = String(event.key || '');
        if (key === 'Escape') {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.clearTreeFilter();
            this.focusFilterInput();
            return;
        }
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const results = this.filterResults;
        const index = results.indexOf(path);
        if (index < 0) return;
        const focusAt = (target: number): void => {
            if (target >= 0 && target < results.length) {
                this.focusFilterResult(results[target]);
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
            focusAt(key === 'Home' ? 0 : results.length - 1);
            return;
        }
        if (key === 'PageDown' || key === 'PageUp') {
            event.preventDefault?.();
            event.stopPropagation?.();
            const height = Math.max(26, Number(this.treeViewport()?.clientHeight) || 320);
            const page = Math.max(1, Math.floor(height / 26) - 1);
            focusAt(Math.min(results.length - 1, Math.max(0, index + (key === 'PageDown' ? page : -page))));
        }
    }

    protected treeViewport(): HTMLElement | undefined {
        return this.keyboardHost.fileTree?.viewport?.nativeElement as HTMLElement | undefined;
    }

    protected focusTreeRow(path: string, attempt = 0): void {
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

    protected focusRowActionControl(selector: string, attempt = 0): void {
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

    private focusFilterResult(path: string, attempt = 0): void {
        if (!path) return;
        this.filterFocusPath = path;
        void Promise.resolve().then(() => {
            if (this.filterFocusPath !== path) return;
            const index = this.filterResults.indexOf(path);
            const viewport = this.treeViewport();
            const elements = index >= 0 && typeof viewport?.querySelectorAll === 'function'
                ? Array.from(viewport.querySelectorAll('.agent-web-workspace-results .agent-web-workspace-row')) as HTMLElement[]
                : [];
            const element = elements[index];
            if (!element) {
                if (attempt < 4) this.focusFilterResult(path, attempt + 1);
                return;
            }
            element.focus?.();
            element.scrollIntoView?.({ block: 'nearest' });
        });
    }

    private focusFilterInput(attempt = 0): void {
        void Promise.resolve().then(() => {
            const input = this.keyboardHost.filterInput?.nativeElement as HTMLElement | undefined;
            if (input?.focus) {
                input.focus();
                return;
            }
            if (attempt < 4) this.focusFilterInput(attempt + 1);
        });
    }
}
