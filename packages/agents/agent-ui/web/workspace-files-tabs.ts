import { selectionCore } from '@tsdi/components/ui/selection-core';
import { WorkspaceFilesOperations } from './workspace-files-operations';

export type WorkspaceFilesMode = 'files' | 'changes' | 'trash';

interface WorkspaceFilesTabsHost {
    mode: WorkspaceFilesMode;
    setMode(mode: WorkspaceFilesMode): void;
}

const MODE_TABS: ReadonlyArray<{ mode: WorkspaceFilesMode; disabled: boolean }> = [
    { mode: 'files', disabled: false },
    { mode: 'changes', disabled: false },
    { mode: 'trash', disabled: false }
];

/** Roving tablist keyboard model for the Files/Changes/Trash drawer tabs. */
export abstract class WorkspaceFilesTabs extends WorkspaceFilesOperations {
    private get tabsHost(): WorkspaceFilesTabsHost {
        return this as unknown as WorkspaceFilesTabsHost;
    }

    modeTabIndex(mode: WorkspaceFilesMode): number {
        return this.tabsHost.mode === mode ? 0 : -1;
    }

    onModeTabKeydown(mode: WorkspaceFilesMode, event: any): void {
        if (!event) return;
        const key = String(event.key || '');
        if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return;
        const current = MODE_TABS.findIndex(tab => tab.mode === mode);
        if (current < 0) return;
        event.preventDefault?.();
        event.stopPropagation?.();
        const target = key === 'Home'
            ? selectionCore.first(MODE_TABS)
            : key === 'End'
                ? selectionCore.last(MODE_TABS)
                : selectionCore.move(MODE_TABS, current, key === 'ArrowRight' ? 1 : -1);
        const next = MODE_TABS[target]?.mode;
        if (!next) return;
        if (this.tabsHost.mode !== next) this.tabsHost.setMode(next);
        const origin = (event.currentTarget || event.target) as HTMLElement | undefined;
        const parent = origin?.parentElement;
        void Promise.resolve().then(() => {
            const element = parent?.querySelector?.(`[data-workspace-mode="${next}"]`) as HTMLElement | null;
            element?.focus?.();
        });
    }
}
