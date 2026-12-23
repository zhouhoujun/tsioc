import type { WorkspaceFilesAdapter, WorkspaceEditorTabsState } from '../src/WorkspaceFilesAdapter';
import type { WebConfig } from '../web-console/web-config';
import type { WebWorkspaceService } from '../web-console/workspace-service';
import type { WebConsoleHostService } from '../web-console/console-host';
import { loadWebEditorTabsPrefs, saveWebEditorTabsPrefs } from '../web-console/ui-prefs';
import { createWebTranslator } from './web-i18n';
import { WebCodeEditorComponent } from './workspace-code-editor';
import { WebCodePreviewComponent } from './workspace-code-preview';

/** Browser platform adapter for the shared workspace files component. */
export function createWebWorkspaceFilesAdapter(
    config: WebConfig,
    service: WebWorkspaceService,
    host: WebConsoleHostService
): WorkspaceFilesAdapter {
    const translator = createWebTranslator(config.localeState || config.locale);
    const adapter: WorkspaceFilesAdapter = {
        workspace: String(config.workspace || ''),
        editorComponent: WebCodeEditorComponent,
        previewComponent: WebCodePreviewComponent,
        text: (key, params) => translator.text(key, params),
        relativeTime: timestamp => translator.relativeTime(timestamp),
        list: directory => service.list(directory),
        read: path => service.read(path),
        write: (path, content, expectedMtimeMs) => service.write(path, content, expectedMtimeMs),
        create: path => service.create(path),
        mkdir: path => service.mkdir(path),
        rename: (from, to) => service.rename(from, to),
        remove: path => service.remove(path),
        move: (from, to) => service.move(from, to),
        trash: () => service.trash(),
        restoreTrash: id => service.restoreTrash(id),
        purgeTrash: id => service.purgeTrash(id),
        diff: staged => service.diff(staged),
        revertHunk: (path, hunk) => service.revertHunk(path, hunk),
        stageHunk: (path, hunk) => service.stageHunk(path, hunk),
        unstageHunk: (path, hunk) => service.unstageHunk(path, hunk),
        stageFile: path => service.stageFile(path),
        unstageFile: path => service.unstageFile(path),
        commit: message => service.commit(message),
        loadEditorTabs: async (root): Promise<WorkspaceEditorTabsState | undefined> => {
            if (!config?.baseUrl || !root) return undefined;
            return loadWebEditorTabsPrefs(config, root);
        },
        saveEditorTabs: async (root, state): Promise<void> => {
            if (!config?.baseUrl || !root) return;
            await saveWebEditorTabsPrefs(config, root, state);
        },
        onFileOpenRequest: handler => {
            host.fileOpenHandler = handler;
            return () => {
                if (host.fileOpenHandler === handler) host.fileOpenHandler = undefined;
            };
        },
        takePendingFileRequest: () => {
            const path = String(host.pendingFile || '');
            const line = Number(host.pendingFileLine || 0);
            if (!path) return undefined;
            host.pendingFile = '';
            host.pendingFileLine = 0;
            return { path, line };
        },
        openDiff: () => { void host.command('/diff'); },
        close: () => {
            if (typeof (host as any).closeWorkspaceFiles === 'function') (host as any).closeWorkspaceFiles();
            else host.filesOpen = false;
        }
    };
    if (typeof service.search === 'function') {
        adapter.search = (query, limit) => service.search!(query, limit);
    }
    return adapter;
}
