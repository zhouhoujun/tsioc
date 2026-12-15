import type { AgentWebWorkspaceEntry, AgentWebWorkspaceFile, AgentWebWorkspaceService, AgentWebWorkspaceTrashEntry } from '../web-console/workspace-service';
import type { AgentWebTranslator } from './web-i18n';
import { workspaceBasename, workspaceDisplayPath, type WorkspaceRow } from './workspace-files-model';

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
    webText(key: string, params?: Record<string, unknown>): string;
    loadDirectory(directory: string): Promise<void>;
    openFile(path: string, line?: number): Promise<void>;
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
        const host = this.operationsHost;
        const destination = this.batchMovePath.trim();
        if (!destination || !this.selectedPaths.length || this.batchMoving) return;
        this.batchMoving = true;
        const sources = [...this.selectedPaths];
        const moved: string[] = [];
        try {
            for (const source of sources) {
                const name = workspaceBasename(source);
                const target = `${destination.replace(/[\\/]+$/, '')}/${name}`;
                await host.workspaceService.move(source, target);
                moved.push(source);
                this.selectedPaths = this.selectedPaths.filter(path => path !== source);
            }
            this.cancelBatchMove();
        } catch (error) {
            this.setError(error);
        } finally {
            if (moved.length) {
                await this.refreshContainers(...moved, `${destination.replace(/[\\/]+$/, '')}/_`);
            }
            this.batchMoving = false;
        }
    }

    openCreate(kind: 'file' | 'folder' = 'file'): void {
        this.operationsHost.mode = 'files';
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
            this.createOpen = false;
            this.createPath = '';
            await this.refreshContainers(path);
        } catch (error) {
            this.setError(error);
        }
    }

    openRename(): void {
        if (!this.selectedPath) return;
        this.renameOpen = true;
        this.renamePath = this.selectedPath;
        this.moveOpen = false;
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
        const host = this.operationsHost;
        const target = this.renamePath.trim();
        if (!this.selectedPath || !target || target === this.selectedPath) {
            this.cancelRename();
            return;
        }
        const from = this.selectedPath;
        try {
            await host.workspaceService.rename(from, target);
            this.renameOpen = false;
            await this.refreshContainers(from, target);
            await host.openFile(target);
        } catch (error) {
            this.setError(error);
        }
    }

    openMove(): void {
        if (!this.selectedPath) return;
        this.moveOpen = true;
        this.movePath = this.selectedPath;
        this.renameOpen = false;
        this.deleteConfirm = false;
    }

    cancelMove(): void {
        this.moveOpen = false;
        this.movePath = '';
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
        if (!this.selectedPath || !target || target === this.selectedPath) {
            this.cancelMove();
            return;
        }
        const from = this.selectedPath;
        try {
            await host.workspaceService.move(from, target);
            this.moveOpen = false;
            this.movePath = '';
            await this.refreshContainers(from, target);
            await host.openFile(target);
        } catch (error) {
            this.setError(error);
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
        const host = this.operationsHost;
        if (!this.selectedPath) return;
        try {
            const removedPath = this.selectedPath;
            const removed = workspaceBasename(removedPath);
            await host.workspaceService.remove(removedPath);
            this.selectedPath = '';
            host.preview = undefined;
            this.deleteConfirm = false;
            this.trashMessage = host.webText('movedToTrash', { name: removed });
            await this.refreshContainers(removedPath);
        } catch (error) {
            this.setError(error);
        }
    }

    private setError(error: unknown): void {
        this.operationsHost.error = error instanceof Error ? error.message : String(error);
    }

    displayPath(path: string): string {
        return workspaceDisplayPath(path, this.operationsHost.rootPath);
    }

    webText(key: string, params?: Record<string, unknown>): string {
        return this.operationsHost.webTranslator.text(key, params);
    }
}
