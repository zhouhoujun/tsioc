import type { AgentWebWorkspaceFile, AgentWebWorkspaceService } from '../web-console/workspace-service';
import type { AgentWebConfig } from '../web-console/web-config';
import { loadAgentWebEditorTabsPrefs, saveAgentWebEditorTabsPrefs } from '../web-console/ui-prefs';
import { workspaceAbsolutePath, workspaceBasename, workspaceDisplayPath } from './workspace-files-model';
import { WorkspaceFilesKeyboard } from './workspace-files-keyboard';
import { extractWorkspaceSymbols, scheduleWorkspacePreviewScroll, type WorkspaceSymbol } from './workspace-symbols';

export interface WorkspaceEditorTabView {
    path: string;
    label: string;
    active: boolean;
    dirty: boolean;
}

interface WorkspaceFilesEditorTabsHost {
    readonly workspaceService: AgentWebWorkspaceService;
    readonly webConfig?: AgentWebConfig;
    readonly rootPath: string;
    error: string;
    revealPath(path: string): Promise<void>;
    restorePreviewScroll(key: string): void;
}

interface PendingEditorEdit {
    draft: string;
    dirty: boolean;
    updatedAt?: number;
}

/**
 * Multi-file editor tabs and the per-file edit preview state for the workspace
 * drawer. Switching tabs keeps unsaved drafts (with a dirty marker) instead of
 * discarding them; closing the active tab selects its neighbor.
 */
export abstract class WorkspaceFilesEditorTabs extends WorkspaceFilesKeyboard {
    preview: AgentWebWorkspaceFile | undefined = undefined;
    previewLoading = false;
    editing = false;
    draft = '';
    showSymbols = false;
    symbols: WorkspaceSymbol[] = [];
    saving = false;
    /** Canonical absolute paths of files opened as editor tabs, in tab order. */
    openPaths: string[] = [];
    /** Canonical path whose dirty tab close awaits a save/discard decision. */
    pendingClosePath = '';
    private pendingEdits: Record<string, PendingEditorEdit> = {};
    private editorTabsRestoring = false;
    private editorTabsRestoreToken = 0;
    private editorTabsSaveQueue: Promise<void> = Promise.resolve();

    private get editorHost(): WorkspaceFilesEditorTabsHost {
        return this as unknown as WorkspaceFilesEditorTabsHost;
    }

    get openTabs(): WorkspaceEditorTabView[] {
        const active = this.editorTabPath(this.selectedPath);
        return this.openPaths.map(path => ({
            path,
            label: workspaceBasename(path) || path,
            active: !!active && path === active,
            dirty: this.editorTabDirty(path)
        }));
    }

    get pendingCloseLabel(): string {
        return workspaceBasename(this.pendingClosePath) || this.pendingClosePath;
    }

    editorTabIndex(path: string): number {
        return this.openPaths.includes(path) && path === this.editorTabPath(this.selectedPath) ? 0 : -1;
    }

    selectEditorTab(path: string): void {
        const key = this.editorTabPath(path);
        if (!key || !this.openPaths.includes(key)) return;
        if (key === this.editorTabPath(this.selectedPath)) return;
        void this.openFile(key);
    }

    requestCloseEditorTab(path: string, event?: { preventDefault?(): void; stopPropagation?(): void }): void {
        event?.preventDefault?.();
        event?.stopPropagation?.();
        const key = this.editorTabPath(path);
        if (!key || !this.openPaths.includes(key)) return;
        if (!this.editorTabDirty(key)) {
            if (this.pendingClosePath === key) this.pendingClosePath = '';
            this.closeEditorTab(key);
            return;
        }
        this.editorHost.error = '';
        this.pendingClosePath = key;
    }

    confirmDiscardCloseEditorTab(): void {
        const key = this.pendingClosePath;
        if (!key) return;
        this.pendingClosePath = '';
        this.closeEditorTab(key);
    }

    cancelCloseEditorTab(): void {
        this.pendingClosePath = '';
    }

    async saveAndCloseEditorTab(): Promise<void> {
        const key = this.pendingClosePath;
        if (!key || this.saving) return;
        const activeKey = this.editorTabPath(this.selectedPath);
        const active = key === activeKey && this.editing;
        const draft = active ? this.draft : this.pendingEdits[key]?.draft;
        if (draft === undefined) {
            this.confirmDiscardCloseEditorTab();
            return;
        }
        const updatedAt = active ? this.preview?.updatedAt : this.pendingEdits[key]?.updatedAt;
        this.saving = true;
        try {
            await this.editorHost.workspaceService.write(key, draft, updatedAt);
            this.pendingClosePath = '';
            this.editorHost.error = '';
            this.closeEditorTab(key);
        } catch (error) {
            this.editorHost.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.saving = false;
        }
    }

    closeEditorTab(path: string, event?: { preventDefault?(): void; stopPropagation?(): void }): void {
        event?.preventDefault?.();
        event?.stopPropagation?.();
        const key = this.editorTabPath(path);
        const index = this.openPaths.indexOf(key);
        if (index < 0) return;
        if (this.pendingClosePath === key) this.pendingClosePath = '';
        const wasActive = key === this.editorTabPath(this.selectedPath);
        const remaining = this.openPaths.filter(item => item !== key);
        this.openPaths = remaining;
        this.forgetPendingEdit(key);
        if (!wasActive) {
            this.scheduleEditorTabsSave();
            return;
        }
        const next = remaining[index] || remaining[index - 1] || '';
        this.editing = false;
        this.draft = '';
        this.preview = undefined;
        this.previewLoading = false;
        this.showSymbols = false;
        this.symbols = [];
        this.selectedPath = '';
        this.editorHost.error = '';
        if (next) void this.openFile(next);
        else this.scheduleEditorTabsSave();
    }

    onEditorTabKeydown(path: string, event: any): void {
        if (!event) return;
        const key = String(event.key || '');
        if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return;
        const paths = this.openPaths;
        if (!paths.length) return;
        event.preventDefault?.();
        event.stopPropagation?.();
        const current = Math.max(0, paths.indexOf(this.editorTabPath(path)));
        const nextIndex = key === 'Home'
            ? 0
            : key === 'End'
                ? paths.length - 1
                : (current + (key === 'ArrowRight' ? 1 : -1) + paths.length) % paths.length;
        const next = paths[nextIndex];
        if (!next) return;
        if (next !== this.editorTabPath(this.selectedPath)) void this.openFile(next);
        const origin = (event.currentTarget || event.target) as HTMLElement | undefined;
        const root = origin?.closest?.('.agent-web-workspace-editor-tabs, .agent-web-workbench-tabbar') || origin?.parentElement;
        void Promise.resolve().then(() => {
            const tabs = Array.from(root?.querySelectorAll?.('[data-workspace-editor-tab]') || []) as HTMLElement[];
            const element = tabs.find(tab => tab.getAttribute('data-workspace-editor-tab') === next);
            element?.focus?.();
        });
    }

    async openFile(path: string, line = 0): Promise<void> {
        const target = String(path || '');
        if (!target) return;
        void this.editorHost.revealPath(target);
        const previous = this.editorTabPath(this.selectedPath);
        const nextKey = this.editorTabPath(target);
        if (this.pendingClosePath && this.pendingClosePath !== nextKey) this.pendingClosePath = '';
        if (previous && previous !== nextKey) this.stashActiveEdit();
        if (nextKey && !this.openPaths.includes(nextKey)) {
            this.openPaths = [...this.openPaths, nextKey];
        }
        this.selectedPath = target;
        this.preview = undefined;
        this.editing = false;
        this.draft = '';
        this.scheduleEditorTabsSave();
        this.renameOpen = false;
        this.moveOpen = false;
        this.deleteConfirm = false;
        this.actionTarget = '';
        this.actionDirectory = false;
        this.showSymbols = false;
        this.symbols = [];
        this.previewLoading = true;
        try {
            const preview = await this.editorHost.workspaceService.read(target);
            this.preview = preview;
            this.symbols = extractWorkspaceSymbols(preview.content, target);
            this.editorHost.error = '';
            const pending = this.pendingEdits[nextKey];
            if (pending) {
                this.editing = true;
                this.draft = pending.draft;
            }
        } catch (error) {
            this.editorHost.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.previewLoading = false;
        }
        if (Number(line) > 0) {
            scheduleWorkspacePreviewScroll(Number(line));
        } else {
            this.editorHost.restorePreviewScroll(`files:${target}`);
        }
    }

    startEdit(): void {
        if (!this.preview || this.preview.binary) return;
        this.draft = this.preview.content;
        this.editing = true;
        this.editorHost.error = '';
        this.forgetPendingEdit(this.editorTabPath(this.selectedPath));
    }

    cancelEdit(): void {
        this.editing = false;
        this.draft = '';
        this.editorHost.error = '';
        this.forgetPendingEdit(this.editorTabPath(this.selectedPath));
    }

    updateDraft(value: Event | string): void {
        this.draft = typeof value === 'string' ? value : String((value.target as HTMLTextAreaElement | null)?.value ?? '');
    }

    async save(): Promise<void> {
        if (!this.selectedPath || this.saving) return;
        this.saving = true;
        try {
            await this.editorHost.workspaceService.write(this.selectedPath, this.draft, this.preview?.updatedAt);
            this.preview = await this.editorHost.workspaceService.read(this.selectedPath);
            this.editing = false;
            this.draft = '';
            this.editorHost.error = '';
            this.forgetPendingEdit(this.editorTabPath(this.selectedPath));
        } catch (error) {
            this.editorHost.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.saving = false;
        }
    }

    /** Drop every open tab and reset the preview (workspace root change). */
    resetEditorTabs(): void {
        this.editorTabsRestoreToken += 1;
        this.openPaths = [];
        this.pendingClosePath = '';
        this.pendingEdits = {};
        this.selectedPath = '';
        this.preview = undefined;
        this.previewLoading = false;
        this.editing = false;
        this.draft = '';
        this.showSymbols = false;
        this.symbols = [];
        this.saving = false;
    }

    /** Rename/move remaps open tabs and their pending drafts instead of dropping them. */
    remapEditorPaths(from: string, target: string, directory = false): void {
        const fromKey = this.editorTabPath(from);
        const toKey = this.editorTabPath(target);
        if (!fromKey || !toKey || fromKey === toKey) return;
        this.stashActiveEdit();
        const remap = (value: string): string => {
            const key = this.editorTabPath(value);
            if (!key) return value;
            if (key === fromKey) return toKey;
            if (directory && key.startsWith(`${fromKey}/`)) return `${toKey}${key.slice(fromKey.length)}`;
            return key;
        };
        const remapped = this.openPaths.map(remap);
        const deduped: string[] = [];
        for (const path of remapped) {
            if (path && !deduped.includes(path)) deduped.push(path);
        }
        let openChanged = false;
        if (deduped.length !== this.openPaths.length || deduped.some((path, index) => path !== this.openPaths[index])) {
            this.openPaths = deduped;
            openChanged = true;
        }
        const pending: Record<string, PendingEditorEdit> = {};
        let pendingChanged = false;
        for (const [key, value] of Object.entries(this.pendingEdits)) {
            const mapped = remap(key);
            if (mapped !== key) pendingChanged = true;
            pending[mapped] = value;
        }
        if (pendingChanged) this.pendingEdits = pending;
        if (this.pendingClosePath) {
            const mappedClose = remap(this.pendingClosePath);
            if (mappedClose !== this.pendingClosePath) this.pendingClosePath = mappedClose;
        }
        const activeKey = this.editorTabPath(this.selectedPath);
        const mappedActive = activeKey ? remap(activeKey) : '';
        if (mappedActive && mappedActive !== activeKey) {
            this.selectedPath = mappedActive;
            openChanged = true;
        }
        if (openChanged) this.scheduleEditorTabsSave();
    }

    /** Remove tabs whose files were deleted and select a neighbor when the active one closed. */
    async removeEditorPaths(path: string, directory = false): Promise<void> {
        const target = this.editorTabPath(path);
        if (!target) return;
        const matches = (value: string): boolean => {
            const key = this.editorTabPath(value);
            return key === target || (directory && key.startsWith(`${target}/`));
        };
        if (this.pendingClosePath && matches(this.pendingClosePath)) this.pendingClosePath = '';
        const activeKey = this.editorTabPath(this.selectedPath);
        const wasActive = !!activeKey && matches(activeKey);
        const activeIndex = this.openPaths.findIndex(item => item === activeKey);
        const remaining = this.openPaths.filter(item => !matches(item));
        const removedAny = remaining.length !== this.openPaths.length;
        if (removedAny) this.openPaths = remaining;
        const pending: Record<string, PendingEditorEdit> = {};
        let pendingChanged = false;
        for (const [key, value] of Object.entries(this.pendingEdits)) {
            if (matches(key)) pendingChanged = true;
            else pending[key] = value;
        }
        if (pendingChanged) this.pendingEdits = pending;
        if (!wasActive) {
            if (removedAny) this.scheduleEditorTabsSave();
            return;
        }
        const next = remaining[activeIndex] || remaining[activeIndex - 1] || '';
        this.selectedPath = '';
        this.preview = undefined;
        this.previewLoading = false;
        this.editing = false;
        this.draft = '';
        this.showSymbols = false;
        this.symbols = [];
        if (next) await this.openFile(next);
        else {
            this.resetEditorTabs();
            this.scheduleEditorTabsSave();
        }
    }

    displayPath(path: string): string {
        return workspaceDisplayPath(path, this.editorHost.rootPath);
    }

    private editorTabRelativePath(path: string): string {
        const root = String(this.editorHost.rootPath || '').replace(/\\/g, '/').replace(/\/+$/, '');
        const absolute = this.editorTabPath(path).replace(/\\/g, '/');
        if (!root) return '';
        return absolute.startsWith(`${root}/`) ? absolute.slice(root.length + 1) : '';
    }

    private editorTabsSnapshot(): { openPaths: string[]; activePath: string } {
        const openPaths: string[] = [];
        for (const path of this.openPaths) {
            const relative = this.editorTabRelativePath(path);
            if (relative && !openPaths.includes(relative)) openPaths.push(relative);
        }
        return {
            openPaths,
            activePath: this.selectedPath ? this.editorTabRelativePath(this.selectedPath) : ''
        };
    }

    private scheduleEditorTabsSave(): void {
        const host = this.editorHost;
        const config = host.webConfig;
        if (this.editorTabsRestoring || !config?.baseUrl || !host.rootPath) return;
        const workspace = host.rootPath;
        const prefs = this.editorTabsSnapshot();
        this.editorTabsSaveQueue = this.editorTabsSaveQueue
            .then(() => saveAgentWebEditorTabsPrefs(config, workspace, prefs))
            .catch(() => undefined);
    }

    /** Restore the workspace's saved editor tabs after the tree is loaded. */
    async restoreWorkspaceEditorTabs(): Promise<void> {
        const host = this.editorHost;
        const config = host.webConfig;
        const root = host.rootPath;
        if (!config?.baseUrl || !root) return;
        const token = ++this.editorTabsRestoreToken;
        let prefs;
        try {
            prefs = await loadAgentWebEditorTabsPrefs(config, root);
        } catch {
            return;
        }
        if (token !== this.editorTabsRestoreToken || host.rootPath !== root || !prefs.openPaths.length) return;
        const restored: string[] = [];
        for (const relative of prefs.openPaths) {
            const absolute = workspaceAbsolutePath(root, relative);
            if (absolute && !restored.includes(absolute)) restored.push(absolute);
        }
        if (!restored.length) return;
        this.editorTabsRestoring = true;
        try {
            this.openPaths = restored;
            const active = prefs.activePath ? workspaceAbsolutePath(root, prefs.activePath) : '';
            const target = active && restored.includes(active) ? active : restored[0];
            await this.openFile(target);
        } finally {
            this.editorTabsRestoring = false;
        }
    }

    webText(key: string, params?: Record<string, unknown>): string {
        return (this as unknown as { webTranslator: { text(key: string, params?: Record<string, unknown>): string } })
            .webTranslator.text(key, params);
    }

    private editorTabPath(path: string): string {
        const value = String(path || '');
        if (!value) return '';
        const absolute = workspaceAbsolutePath(this.editorHost.rootPath, value);
        return absolute || value;
    }

    private editorTabDirty(key: string): boolean {
        if (!key) return false;
        if (key === this.editorTabPath(this.selectedPath)) {
            if (this.editing && this.preview) return this.draft !== this.preview.content;
            if (this.editing) return true;
        }
        return !!this.pendingEdits[key]?.dirty;
    }

    private stashActiveEdit(): void {
        if (!this.editing) return;
        const key = this.editorTabPath(this.selectedPath);
        if (!key) return;
        const dirty = !!this.preview && this.draft !== this.preview.content;
        this.pendingEdits = {
            ...this.pendingEdits,
            [key]: { draft: this.draft, dirty, updatedAt: this.preview?.updatedAt }
        };
    }

    private forgetPendingEdit(key: string): void {
        if (!key || !(key in this.pendingEdits)) return;
        const next = { ...this.pendingEdits };
        delete next[key];
        this.pendingEdits = next;
    }
}
