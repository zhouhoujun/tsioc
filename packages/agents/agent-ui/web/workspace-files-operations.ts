import type { AgentWebWorkspaceEntry, AgentWebWorkspaceFile, AgentWebWorkspaceService, AgentWebWorkspaceTrashEntry } from '../web-console/workspace-service';
import type { AgentWebTranslator } from './web-i18n';
import { normalizeWorkspaceMovePaths, workspaceAbsolutePath, workspaceBasename, workspaceParentPath, workspacePathContains, type WorkspaceRow } from './workspace-files-model';

interface WorkspaceMove {
    from: string;
    to: string;
}

interface WorkspaceMoveResult {
    moved: WorkspaceMove[];
    failed: boolean;
}

/**
 * Surface the operations mixin needs from the host workspace component.
 *
 * Everything is read through the component instance (`this`), so the base
 * methods keep triggering the reactive proxy exactly like before the split.
 */
interface WorkspaceFilesOperationsHost {
    readonly workspaceService: AgentWebWorkspaceService;
    readonly webTranslator: AgentWebTranslator;
    readonly rootPath: string;
    mode: 'files' | 'changes' | 'trash';
    entries: Record<string, AgentWebWorkspaceEntry[]>;
    expanded: string[];
    selectedPath: string;
    preview?: AgentWebWorkspaceFile;
    error: string;
    /** Present on the tree mixin; reset after a mutation changes row identity. */
    treeFocusPath?: string;
    webText(key: string, params?: Record<string, unknown>): string;
    loadDirectory(directory: string): Promise<void>;
    openFile(path: string, line?: number): Promise<void>;
    remapEditorPaths(from: string, target: string, directory?: boolean): void;
    removeEditorPaths(path: string, directory?: boolean): Promise<void>;
}

/**
 * File operations (create, rename, move, soft delete) and the trash tab state.
 *
 * Kept in its own module so `workspace-files.ts` stays within the source-size
 * budget. The component owns the reactive instance; these methods run against
 * `this` and therefore still update the proxy.
 */
export abstract class WorkspaceFilesOperations {
    selectedPath = '';
    deleteConfirm = false;
    createOpen = false;
    createKind: 'file' | 'folder' = 'file';
    createPath = '';
    renameOpen = false;
    renamePath = '';
    moveOpen = false;
    movePath = '';
    trashEntries: AgentWebWorkspaceTrashEntry[] = [];
    trashLoading = false;
    trashBusy = false;
    purgeConfirm = '';
    emptyTrashConfirm = false;
    trashMessage = '';
    selectedPaths: string[] = [];
    batchMoveOpen = false;
    batchMovePath = '';
    batchMoving = false;
    /** Row-context target; empty means the selected preview file. */
    actionTarget = '';
    actionDirectory = false;
    abstract clearTreeFilter(): void; abstract revealPath(path: string): Promise<void>;

    private get operationsHost(): WorkspaceFilesOperationsHost {
        return this as unknown as WorkspaceFilesOperationsHost;
    }

    /** Reload the workspace root plus the parent directories of the given paths. */
    private async refreshContainers(...paths: string[]): Promise<void> {
        const host = this.operationsHost;
        const root = host.rootPath.replace(/\\/g, '/');
        const dirs = new Set<string>([host.rootPath]);
        for (const value of paths) {
            let target = String(value || '').replace(/\\/g, '/');
            if (!target.startsWith('/')) {
                target = `${root}/${target}`;
            }
            const slash = target.lastIndexOf('/');
            if (slash > 0) {
                dirs.add(target.slice(0, slash));
            }
        }
        for (const directory of dirs) {
            await host.loadDirectory(directory);
        }
        host.treeFocusPath = '';
    }

    async loadTrash(): Promise<void> {
        const host = this.operationsHost;
        this.trashLoading = true;
        try {
            this.trashEntries = await host.workspaceService.trash();
        } catch (error) {
            this.setError(error);
        } finally {
            this.trashLoading = false;
        }
    }

    relativeTime(value: number): string {
        return this.operationsHost.webTranslator.relativeTime(value);
    }

    async restoreTrashEntry(entry: AgentWebWorkspaceTrashEntry): Promise<void> {
        const host = this.operationsHost;
        if (!entry?.id || this.trashBusy) return;
        this.trashBusy = true;
        this.trashMessage = '';
        try {
            await host.workspaceService.restoreTrash(entry.id);
            this.trashMessage = host.webText('restoredTrash', { name: entry.name });
            host.entries = {};
            host.expanded = host.rootPath ? [host.rootPath] : [];
            await host.loadDirectory(host.rootPath);
            await this.loadTrash();
        } catch (error) {
            this.setError(error);
        } finally {
            this.trashBusy = false;
        }
    }

    requestPurge(entry: AgentWebWorkspaceTrashEntry): void {
        if (!entry?.id || this.trashBusy) return;
        if (this.purgeConfirm !== entry.id) {
            this.purgeConfirm = entry.id;
            return;
        }
        void this.purgeTrashEntry(entry);
    }

    async purgeTrashEntry(entry: AgentWebWorkspaceTrashEntry): Promise<void> {
        const host = this.operationsHost;
        if (!entry?.id || this.trashBusy) return;
        this.trashBusy = true;
        this.trashMessage = '';
        try {
            await host.workspaceService.purgeTrash(entry.id);
            this.purgeConfirm = '';
            this.trashMessage = host.webText('purgedTrash', { name: entry.name });
            await this.loadTrash();
        } catch (error) {
            this.setError(error);
        } finally {
            this.trashBusy = false;
        }
    }

    requestEmptyTrash(): void {
        if (this.trashBusy) return;
        if (!this.emptyTrashConfirm) {
            this.emptyTrashConfirm = true;
            return;
        }
        void this.emptyTrash();
    }

    async emptyTrash(): Promise<void> {
        const host = this.operationsHost;
        if (this.trashBusy) return;
        this.trashBusy = true;
        this.trashMessage = '';
        try {
            await host.workspaceService.purgeTrash();
            this.emptyTrashConfirm = false;
            this.purgeConfirm = '';
            this.trashMessage = host.webText('trashEmptied');
            await this.loadTrash();
        } catch (error) {
            this.setError(error);
        } finally {
            this.trashBusy = false;
        }
    }

    isSelected(path: string): boolean {
        return this.selectedPaths.includes(path);
    }

    toggleSelected(row: WorkspaceRow, event: Event): void {
        event.stopPropagation();
        const path = row.path;
        this.selectedPaths = this.isSelected(path)
            ? this.selectedPaths.filter(item => item !== path)
            : [...this.selectedPaths, path];
    }

    clearSelection(): void {
        this.selectedPaths = [];
        this.cancelBatchMove();
    }

    openBatchMove(): void {
        if (!this.selectedPaths.length) return;
        this.batchMoveOpen = true;
        this.batchMovePath = '';
    }

    cancelBatchMove(): void {
        this.batchMoveOpen = false;
        this.batchMovePath = '';
    }

    updateBatchMovePath(event: Event): void {
        this.batchMovePath = String((event.target as HTMLInputElement | null)?.value ?? '');
    }

    onBatchMoveKeydown(event: KeyboardEvent): void {
        if (event.key === 'Enter') {
            event.preventDefault();
            void this.batchMove();
        } else if (event.key === 'Escape') {
            event.preventDefault();
            this.cancelBatchMove();
        }
    }

    async batchMove(): Promise<void> {
        const destination = this.batchMovePath.trim();
        if (!destination || !this.selectedPaths.length || this.batchMoving) return;
        const result = await this.movePathsToDirectory([...this.selectedPaths], destination);
        if (!result.failed) {
            this.cancelBatchMove();
        }
    }

    /** Move a list of paths into one directory while preserving failed items. */
    protected async movePathsToDirectory(paths: readonly string[], destination: string): Promise<WorkspaceMoveResult> {
        const host = this.operationsHost;
        const rawDestination = String(destination || '').trim();
        const destinationBase = rawDestination.replace(/[\\/]+$/, '');
        const destinationAbsolute = this.absolutePath(rawDestination);
        const sources = normalizeWorkspaceMovePaths(host.rootPath, paths);
        if (!rawDestination || !destinationAbsolute || !sources.length || this.batchMoving) {
            return { moved: [], failed: false };
        }
        this.batchMoving = true;
        const moved: WorkspaceMove[] = [];
        let failed = false;
        let failure: unknown;
        try {
            for (const source of sources) {
                const sourceAbsolute = this.absolutePath(source);
                if (!sourceAbsolute || workspacePathContains(sourceAbsolute, destinationAbsolute)) continue;
                if (workspaceParentPath(sourceAbsolute) === destinationAbsolute) continue;
                const target = `${destinationBase}/${workspaceBasename(source)}`;
                try {
                    await host.workspaceService.move(source, target);
                    moved.push({ from: source, to: target });
                    this.selectedPaths = this.selectedPaths.filter(path => !workspacePathContains(sourceAbsolute, this.absolutePath(path)));
                } catch (error) {
                    failed = true; failure = error;
                    break;
                }
            }
        } finally {
            if (moved.length) {
                await this.refreshContainers(...moved.map(entry => entry.from), `${destinationBase}/_`);
            }
            this.batchMoving = false;
        }
        const previewPath = this.movedPreviewPath(moved);
        for (const entry of moved) host.remapEditorPaths(entry.from, entry.to, true);
        this.remapMovedDirectories(moved);
        if (previewPath) await host.openFile(previewPath);
        if (failed) this.setError(failure);
        return { moved, failed };
    }

    openCreate(kind: 'file' | 'folder' = 'file', directory = ''): void {
        const host = this.operationsHost;
        host.mode = 'files';
        this.clearTreeFilter();
        this.cancelRename(); this.cancelMove(); this.cancelRowDelete(); this.cancelBatchMove();
        this.createKind = kind; this.createOpen = true;
        this.createPath = directory ? `${directory.replace(/[\\/]+$/, '')}/` : '';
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
        const host = this.operationsHost;
        const path = this.createPath.trim();
        if (!path) return;
        try {
            await host.workspaceService.create(path);
            this.createOpen = false;
            this.createPath = '';
            await this.refreshContainers(path);
            await host.openFile(path);
        } catch (error) {
            this.setError(error);
        }
    }

    async createFolder(): Promise<void> {
        const host = this.operationsHost;
        const path = this.createPath.trim();
        if (!path) return;
        try {
            await host.workspaceService.mkdir(path);
            this.createOpen = false; this.createPath = '';
            await this.refreshContainers(path);
            await this.revealPath(path);
        } catch (error) {
            this.setError(error);
        }
    }

    openRename(target?: string, directory = false): void {
        const from = target || this.selectedPath;
        if (!from) return;
        this.actionTarget = target ? target : '';
        this.actionDirectory = target ? directory : false;
        this.renameOpen = true;
        this.renamePath = from;
        this.moveOpen = false;
        this.deleteConfirm = false;
    }

    cancelRename(): void {
        this.renameOpen = false;
        this.renamePath = '';
        this.actionTarget = '';
        this.actionDirectory = false;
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
        const host = this.operationsHost;
        const target = this.renamePath.trim();
        const from = this.actionTarget || this.selectedPath;
        const directory = this.actionDirectory;
        if (!from || !target || target === from) {
            this.cancelRename();
            return;
        }
        const previewing = !directory && this.samePath(from, host.selectedPath);
        const previewingDirectory = directory && !!host.selectedPath && this.removedPathIncludes(from, true, host.selectedPath);
        try {
            await host.workspaceService.rename(from, target);
            this.renameOpen = false;
            this.renamePath = '';
            this.actionTarget = '';
            this.actionDirectory = false;
            await this.refreshContainers(from, target);
            host.remapEditorPaths(from, target, directory);
            if (directory) {
                this.remapDirectoryPaths(from, target);
                if (previewingDirectory && host.selectedPath) await host.openFile(host.selectedPath);
            } else if (previewing) {
                await host.openFile(target);
            } else {
                this.remapSelectedPath(from, target);
            }
        } catch (error) {
            this.setError(error);
        }
    }

    openMove(target?: string, directory = false): void {
        const from = target || this.selectedPath;
        if (!from) return;
        this.actionTarget = target ? target : '';
        this.actionDirectory = target ? directory : false;
        this.moveOpen = true;
        this.movePath = from;
        this.renameOpen = false;
        this.deleteConfirm = false;
    }

    cancelMove(): void {
        this.moveOpen = false;
        this.movePath = '';
        this.actionTarget = '';
        this.actionDirectory = false;
    }

    updateMovePath(event: Event): void {
        this.movePath = String((event.target as HTMLInputElement | null)?.value ?? '');
    }

    onMoveKeydown(event: KeyboardEvent): void {
        if (event.key === 'Enter') {
            event.preventDefault();
            void this.moveFile();
        } else if (event.key === 'Escape') {
            event.preventDefault();
            this.cancelMove();
        }
    }

    async moveFile(): Promise<void> {
        const host = this.operationsHost;
        const target = this.movePath.trim();
        const from = this.actionTarget || this.selectedPath;
        const directory = this.actionDirectory;
        if (!from || !target || target === from) {
            this.cancelMove();
            return;
        }
        const previewing = !directory && this.samePath(from, host.selectedPath);
        const previewingDirectory = directory && !!host.selectedPath && this.removedPathIncludes(from, true, host.selectedPath);
        try {
            await host.workspaceService.move(from, target);
            this.moveOpen = false;
            this.movePath = '';
            this.actionTarget = '';
            this.actionDirectory = false;
            await this.refreshContainers(from, target);
            host.remapEditorPaths(from, target, directory);
            if (directory) {
                this.remapDirectoryPaths(from, target);
                if (previewingDirectory && host.selectedPath) await host.openFile(host.selectedPath);
            } else if (previewing) {
                await host.openFile(target);
            } else {
                this.remapSelectedPath(from, target);
            }
        } catch (error) {
            this.setError(error);
        }
    }

    requestDelete(): void {
        if (this.actionTarget) {
            this.actionTarget = '';
            this.actionDirectory = false;
            this.deleteConfirm = false;
        }
        if (!this.deleteConfirm) {
            this.deleteConfirm = true;
            return;
        }
        void this.deleteFile();
    }

    /** Open the inline delete confirmation for a tree row (file or directory). */
    requestRowDelete(target: string, directory = false): void {
        if (!target) return;
        this.actionTarget = target;
        this.actionDirectory = directory;
        this.renameOpen = false;
        this.moveOpen = false;
        this.renamePath = '';
        this.movePath = '';
        this.deleteConfirm = true;
    }

    cancelRowDelete(): void {
        this.deleteConfirm = false;
        this.actionTarget = '';
        this.actionDirectory = false;
    }

    async deleteFile(): Promise<void> {
        const host = this.operationsHost;
        const removedPath = this.actionTarget || this.selectedPath;
        const directory = this.actionDirectory;
        if (!removedPath) return;
        try {
            const removed = workspaceBasename(removedPath);
            await host.workspaceService.remove(removedPath);
            host.expanded = host.expanded.filter(path => !this.removedPathIncludes(removedPath, directory, path));
            this.selectedPaths = this.selectedPaths.filter(path => !this.removedPathIncludes(removedPath, directory, path));
            this.deleteConfirm = false;
            this.actionTarget = '';
            this.actionDirectory = false;
            this.trashMessage = host.webText('movedToTrash', { name: removed });
            await this.refreshContainers(removedPath);
            await host.removeEditorPaths(removedPath, directory);
        } catch (error) {
            this.setError(error);
        }
    }

    private absolutePath(path: string): string {
        return path ? workspaceAbsolutePath(this.operationsHost.rootPath, path) : '';
    }

    private samePath(a: string, b: string): boolean {
        return !!a && !!b && this.absolutePath(a) === this.absolutePath(b);
    }

    private removedPathIncludes(removed: string, directory: boolean, path: string): boolean {
        if (!path) return false;
        const target = this.absolutePath(removed);
        const candidate = this.absolutePath(path);
        return candidate === target || (directory && candidate.startsWith(`${target}/`));
    }

    private remapDirectoryPaths(from: string, target: string): void {
        const host = this.operationsHost;
        const source = this.absolutePath(from);
        const destination = this.absolutePath(target);
        const remap = (path: string): string => {
            const value = this.absolutePath(path);
            return value === source || value.startsWith(`${source}/`)
                ? `${destination}${value.slice(source.length)}`
                : path;
        };
        const entries: Record<string, AgentWebWorkspaceEntry[]> = {};
        for (const [directory, list] of Object.entries(host.entries)) {
            entries[remap(directory)] = list;
        }
        host.entries = entries;
        host.expanded = [...new Set(host.expanded.map(remap))];
        if (remap(host.selectedPath) !== host.selectedPath) {
            host.selectedPath = '';
            host.preview = undefined;
        }
        this.selectedPaths = this.selectedPaths
            .filter(path => !this.removedPathIncludes(from, true, path))
            .map(remap);
    }

    private movedPreviewPath(moved: readonly WorkspaceMove[]): string {
        const host = this.operationsHost;
        if (!host.selectedPath || !moved.length) return '';
        const current = this.absolutePath(host.selectedPath);
        const entry = moved.find(move => workspacePathContains(this.absolutePath(move.from), current));
        if (!entry) return '';
        const from = this.absolutePath(entry.from);
        const to = this.absolutePath(entry.to);
        return `${to}${current.slice(from.length)}`;
    }

    /** Preserve cached and expanded subtrees when directories move. */
    private remapMovedDirectories(moved: readonly WorkspaceMove[]): void {
        const host = this.operationsHost;
        if (!moved.length) return;
        const moves = moved.map(entry => ({ from: this.absolutePath(entry.from), to: this.absolutePath(entry.to) }));
        const remap = (path: string): string => {
            const absolute = this.absolutePath(path);
            const match = moves.find(entry => workspacePathContains(entry.from, absolute));
            return match ? `${match.to}${absolute.slice(match.from.length)}` : path;
        };
        host.entries = Object.fromEntries(Object.entries(host.entries).map(([directory, list]) => [remap(directory), list]));
        host.expanded = [...new Set(host.expanded.map(remap))];
    }

    private remapSelectedPath(from: string, target: string): void {
        this.selectedPaths = this.selectedPaths
            .map(path => this.samePath(path, from) ? target : path);
    }

    private setError(error: unknown): void {
        this.operationsHost.error = error instanceof Error ? error.message : String(error);
    }
}
