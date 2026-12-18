import type { WorkspaceEditorTabView } from './workspace-files-editor-tabs';

export interface SessionWorkbenchTabsHost {
    webText(key: string, params?: Record<string, unknown>): string;
    reviewOpen: boolean;
    contextOpen: boolean;
    filesOpen: boolean;
    terminalActive: boolean;
    activeReviewPath: string;
    reviewEditorTabs: any[];
    workspaceEditorTabs: WorkspaceEditorTabView[];
    workbenchMenuOpen: boolean;
    showFilesWorkbench(): void;
    activateWorkbenchTab(id: SessionWorkbenchViewTab['id']): void;
    workspaceFilesRef?: {
        openTabs: WorkspaceEditorTabView[];
        editorTabIndex(path: string): number;
        selectEditorTab(path: string): void;
        requestCloseEditorTab(path: string, event?: any): void;
        onEditorTabKeydown(path: string, event: any): void;
    };
    reviewPanelRef?: {
        openTabs: any[];
        activePath: string;
        fileLabel(path: string): string;
        select(path: string): void;
        closeTab(path: string, event?: any): void;
    };
}

export interface SessionWorkbenchViewTab {
    id: 'review' | 'files' | 'terminal' | 'context';
    label: string;
    glyph: string;
    icon?: string;
    active: boolean;
}

export function resolveWorkbenchTabs(host: SessionWorkbenchTabsHost): SessionWorkbenchViewTab[] {
    // Files opens as editor/file tabs, so it has no separate view tab.
    if (host.filesOpen) {
        return [];
    }
    // An open editor tab owns the active state: the view tab stays available
    // for closing/switching the panel but is not highlighted.
    let editorTabActive = false;
    if (host.reviewOpen) {
        const activePath = host.activeReviewPath;
        editorTabActive = !!activePath && host.reviewEditorTabs.some((tab: any) => tab?.path === activePath);
    }
    const viewActive = !editorTabActive;
    if (host.reviewOpen) {
        return [{ id: 'review', label: host.webText('review'), glyph: '⑂', icon: 'git-branch', active: viewActive }];
    }
    if (host.contextOpen) {
        return [{ id: 'context', label: host.webText('context'), glyph: '◔', icon: 'context', active: viewActive }];
    }
    if (host.terminalActive) {
        return [{ id: 'terminal', label: host.webText('terminal'), glyph: '>_', icon: 'web-ssh', active: viewActive }];
    }
    return [];
}

export function resolveWorkbenchAddItems(host: SessionWorkbenchTabsHost): Array<{ id: string; label: string; shortcut: string }> {
    return [
        { id: 'review', label: host.webText('review'), shortcut: 'Ctrl+Alt+R' },
        { id: 'context', label: host.webText('context'), shortcut: 'Ctrl+Alt+C' },
        { id: 'terminal', label: host.webText('terminal'), shortcut: 'Ctrl+Alt+T' },
        { id: 'files', label: host.webText('openFileView'), shortcut: 'Ctrl+Alt+P' }
    ];
}

export function resolveWorkbenchMenuSelect(host: SessionWorkbenchTabsHost): (item: { id?: string }) => void {
    return item => {
        host.workbenchMenuOpen = false;
        if (item?.id) host.activateWorkbenchTab(item.id as SessionWorkbenchViewTab['id']);
    };
}

export function resolveWorkspaceEditorTabs(host: SessionWorkbenchTabsHost): WorkspaceEditorTabView[] {
    return host.workspaceFilesRef?.openTabs || [];
}

export function resolveWorkspaceEditorTabIndex(host: SessionWorkbenchTabsHost, path: string): number {
    return host.workspaceFilesRef?.editorTabIndex(path) ?? -1;
}

export function selectWorkspaceEditorFile(host: SessionWorkbenchTabsHost, path: string): void {
    host.workbenchMenuOpen = false;
    if (!host.filesOpen) host.showFilesWorkbench();
    host.workspaceFilesRef?.selectEditorTab(path);
}

export function closeWorkspaceEditorFile(host: SessionWorkbenchTabsHost, path: string, event?: Event): void {
    event?.stopPropagation?.();
    host.workspaceFilesRef?.requestCloseEditorTab(path, event);
}

export function handleWorkspaceEditorTabKey(host: SessionWorkbenchTabsHost, path: string, event: any): void {
    host.workspaceFilesRef?.onEditorTabKeydown(path, event);
}

export function resolveReviewEditorTabs(host: SessionWorkbenchTabsHost): any[] {
    return host.reviewPanelRef?.openTabs || [];
}

export function resolveActiveReviewPath(host: SessionWorkbenchTabsHost): string {
    return host.reviewPanelRef?.activePath || '';
}

export function resolveReviewFileLabel(host: SessionWorkbenchTabsHost, path: string): string {
    return host.reviewPanelRef?.fileLabel(path) || '';
}

export function selectReviewEditorFile(host: SessionWorkbenchTabsHost, path: string): void {
    host.reviewPanelRef?.select(path);
}

export function closeReviewEditorFile(host: SessionWorkbenchTabsHost, path: string, event?: Event): void {
    host.reviewPanelRef?.closeTab(path, event);
}
