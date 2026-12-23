import type { ContextMenuItem } from '@tsdi/components/ui/context-menu';
import { workspaceParentPath, type WorkspaceRow } from './AgentWorkspaceFilesModel';

type WorkspaceFilesMode = 'files' | 'changes' | 'trash';

interface WorkspaceFilesMenuHost {
    readonly mode: WorkspaceFilesMode;
    readonly diffStaged: boolean;
    webText(key: string, params?: Record<string, unknown>): string;
    setMode(mode: WorkspaceFilesMode): void;
    setDiffStaged(staged: boolean): void;
    refreshTree(): Promise<void>;
    close(): void;
    openFile(path: string, line?: number): Promise<void>;
}

const MODE_ITEMS: ReadonlyArray<{ id: string; mode: WorkspaceFilesMode; key: string }> = [
    { id: 'mode-files', mode: 'files', key: 'filesTab' },
    { id: 'mode-changes', mode: 'changes', key: 'changesTab' },
    { id: 'mode-trash', mode: 'trash', key: 'trashTab' }
];

/**
 * Tree context menu: row actions plus the drawer-wide mode switches,
 * stage filter (changes), create actions (files), refresh and close.
 */
export interface WorkspaceFilesMenuController {
    mode: 'files' | 'changes' | 'trash';
    diffStaged: boolean;
    webText(key: string, params?: Record<string, unknown>): string;
    selectedPath: string;
    renameOpen: boolean;
    moveOpen: boolean;
    createOpen: boolean;
    cancelRename(): void;
    cancelMove(): void;
    cancelRowDelete(): void;
    treeViewport(): HTMLElement | undefined;
    rowMenuOpen: boolean;
    rowMenuX: number;
    rowMenuY: number;
    rowMenuPath: string;
    rowMenuDirectory: boolean;
    rowMenuFromFilter: boolean;
    rowMenuPreview: boolean;
    clearTreeFilter(): void;
    openFilterResult(path: string): Promise<void>;
    refreshTree(): Promise<void>;
    openDiff(): void;
    toggleSymbols(): void;
    openCreate(kind?: 'file' | 'folder', directory?: string): void;
    focusTreeRow(path: string, attempt?: number): void;
    focusFilterResult(path: string, attempt?: number): void;
    focusRowActionControl(selector: string, attempt?: number): void;
    openRename(target?: string, directory?: boolean): void;
    openMove(target?: string, directory?: boolean): void;
    requestDelete(): void;
    requestRowDelete(target: string, directory?: boolean): void;
    cancelEdit(): void;
    startEdit(): void;
    save(): Promise<void>;
    setMode(mode: WorkspaceFilesMode): void;
    setDiffStaged(staged: boolean): void;
    openFile(path: string, line?: number): Promise<void>;
    close(): void;
    editing: boolean;
    symbols: any[];
    showSymbols: boolean;
    preview: any;
    deleteConfirm: boolean;
    actionTarget: string;
    filterResults: string[];
    filterFocusPath: string;
    treeFocusPath: string;
}

export class WorkspaceFilesMenuController {


    /** Right-click a tree row to open its action menu. */
    openRowMenu(row: WorkspaceRow, event: Event): void {
        if (!row || row.more) return;
        event?.preventDefault?.();
        event?.stopPropagation?.();
        const pointer = event as MouseEvent;
        this.openRowMenuAt(row, Number(pointer?.clientX) || 8, Number(pointer?.clientY) || 8);
    }

    openRowMenuAt(row: WorkspaceRow, x: number, y: number): void {
        if (!row || row.more) return;
        this.openPathMenuAt(row.path, row.kind === 'directory', x, y, false);
    }

    openFilterResultMenu(path: string, event?: Event): void {
        if (!path) return;
        event?.preventDefault?.();
        event?.stopPropagation?.();
        const pointer = event as MouseEvent;
        this.openFilterMenuAt(path, Number(pointer?.clientX) || 8, Number(pointer?.clientY) || 8);
    }

    openFilterMenuAt(path: string, x: number, y: number): void {
        if (!path) return;
        this.openPathMenuAt(path, false, x, y, true);
    }

    /** Right-click the opened file preview to list its file actions. */
    openPreviewMenu(event?: Event): void {
        const target = event?.target as Element | null;
        if (target?.closest?.('input, textarea')) return;
        if (!this.selectedPath) return;
        event?.preventDefault?.();
        event?.stopPropagation?.();
        const pointer = event as MouseEvent;
        this.openPathMenuAt(this.selectedPath, false, Number(pointer?.clientX) || 8, Number(pointer?.clientY) || 8, false, true);
    }

    /** Right-click the tree background (or a changes/trash row) for drawer actions. */
    openTreeMenu(event?: Event): void {
        const target = event?.target as Element | null;
        if (target?.closest?.('input, textarea')) return;
        event?.preventDefault?.();
        event?.stopPropagation?.();
        const pointer = event as MouseEvent;
        this.openPathMenuAt('', false, Number(pointer?.clientX) || 8, Number(pointer?.clientY) || 8, false);
    }

    private openPathMenuAt(path: string, directory: boolean, x: number, y: number, fromFilter: boolean, preview = false): void {
        if (fromFilter) {
            if (this.filterResults.includes(path)) this.filterFocusPath = path;
        } else if (path && !preview) {
            this.treeFocusPath = path;
        }
        this.rowMenuPath = path;
        this.rowMenuDirectory = directory;
        this.rowMenuFromFilter = fromFilter;
        this.rowMenuPreview = preview;
        this.rowMenuX = Math.max(0, Number(x) || 8);
        this.rowMenuY = Math.max(0, Number(y) || 8);
        this.rowMenuOpen = true;
    }

    get rowMenuItems(): ContextMenuItem[] {
        const host = this;
        const path = this.rowMenuPath;
        if (this.rowMenuPreview) return this.previewMenuItems();
        const items: ContextMenuItem[] = [];
        const files = host.mode === 'files';
        if (path) {
            if (!this.rowMenuDirectory) items.push({ id: 'open', label: host.webText('openFile') });
            if (files && !this.rowMenuDirectory) {
                items.push({ id: 'edit', label: host.webText('edit') });
            }
            if (files && this.rowMenuDirectory) {
                items.push(
                    { id: 'newFile', label: host.webText('newFile') },
                    { id: 'newFolder', label: host.webText('newFolder') }
                );
            }
            items.push(
                { id: 'rename', label: host.webText('rename') },
                { id: 'move', label: host.webText('move') },
                { id: 'delete', label: host.webText('delete'), danger: true }
            );
            if (files && !this.rowMenuDirectory) {
                items.push({ id: 'diff', label: host.webText('diff') });
            }
        } else if (files) {
            items.push(
                { id: 'newFile', label: host.webText('newFile') },
                { id: 'newFolder', label: host.webText('newFolder') }
            );
        }
        for (const entry of MODE_ITEMS) {
            items.push({
                id: entry.id,
                label: host.webText(entry.key),
                shortcut: host.mode === entry.mode ? '✓' : undefined
            });
        }
        if (host.mode === 'changes') {
            items.push(
                { id: 'diff-unstaged', label: host.webText('unstaged'), shortcut: !host.diffStaged ? '✓' : undefined },
                { id: 'diff-staged', label: host.webText('staged'), shortcut: host.diffStaged ? '✓' : undefined }
            );
        }
        items.push(
            { id: 'refresh', label: host.webText('refresh') },
            { id: 'close', label: host.webText('closeTab') }
        );
        return items;
    }

    private previewMenuItems(): ContextMenuItem[] {
        const host = this;
        if (this.editing) {
            return [
                { id: 'save', label: host.webText('save') },
                { id: 'cancel', label: host.webText('cancel') }
            ];
        }
        const items: ContextMenuItem[] = [];
        if (this.symbols.length) {
            items.push({
                id: 'symbols',
                label: host.webText('symbols'),
                shortcut: this.showSymbols ? '✓' : undefined
            });
        }
        if (this.preview && !this.preview.binary) {
            items.push({ id: 'edit', label: host.webText('edit') });
        }
        items.push(
            { id: 'rename', label: host.webText('rename') },
            { id: 'move', label: host.webText('move') },
            {
                id: 'delete',
                label: this.deleteConfirm && !this.actionTarget ? host.webText('confirmDelete') : host.webText('delete'),
                danger: true
            },
            { id: 'diff', label: host.webText('diff') }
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
        this.rowMenuPreview = false;
    }

    selectRowMenu(item: ContextMenuItem): void {
        const path = this.rowMenuPath;
        const directory = this.rowMenuDirectory;
        const fromFilter = this.rowMenuFromFilter;
        const preview = this.rowMenuPreview;
        this.closeRowMenu();
        if (!item) return;
        if (preview) {
            this.selectPreviewMenu(item);
            return;
        }
        const host = this;
        const modeItem = MODE_ITEMS.find(entry => entry.id === item.id);
        if (modeItem) {
            if (host.mode !== modeItem.mode) host.setMode(modeItem.mode);
            return;
        }
        if (item.id === 'diff-unstaged' || item.id === 'diff-staged') {
            const staged = item.id === 'diff-staged';
            if (host.diffStaged !== staged) host.setDiffStaged(staged);
            return;
        }
        if (item.id === 'refresh') {
            void host.refreshTree();
            return;
        }
        if (item.id === 'close') {
            host.close();
            return;
        }
        if (item.id === 'newFile' || item.id === 'newFolder') {
            const directoryPath = path ? (directory ? path : workspaceParentPath(path)) : '';
            this.openCreate(item.id === 'newFile' ? 'file' : 'folder', directoryPath);
            this.focusCreateInput();
            return;
        }
        if (!path) return;
        if (item.id === 'open') {
            if (fromFilter) {
                void this.openFilterResult(path);
            } else {
                this.clearTreeFilter();
                void host.openFile(path);
                this.focusTreeRow(path);
            }
        } else if (item.id === 'edit') {
            if (fromFilter) this.clearTreeFilter();
            void this.editFileFromMenu(path);
        } else if (item.id === 'diff') {
            this.openDiff();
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

    private selectPreviewMenu(item: ContextMenuItem): void {
        if (item.id === 'save') {
            void this.save();
        } else if (item.id === 'cancel') {
            this.cancelEdit();
        } else if (item.id === 'symbols') {
            this.toggleSymbols();
        } else if (item.id === 'edit') {
            this.startEdit();
        } else if (item.id === 'rename') {
            this.openRename();
        } else if (item.id === 'move') {
            this.openMove();
        } else if (item.id === 'delete') {
            this.requestDelete();
        } else if (item.id === 'diff') {
            this.openDiff();
        }
    }

    private async editFileFromMenu(path: string): Promise<void> {
        if (!path) return;
        if (this.selectedPath !== path || !this.preview) await this.openFile(path);
        if (!this.editing && this.preview && !this.preview.binary) this.startEdit();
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
}