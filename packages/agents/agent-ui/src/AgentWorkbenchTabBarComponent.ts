import { Attribute, Component, EventEmitter } from '@tsdi/components';
import { ContextMenuComponent, type ContextMenuItem } from '@tsdi/components/ui/context-menu';
import { DiffChangesComponent } from '@tsdi/components/ui/diff-changes';
import { FileIconComponent } from '@tsdi/components/ui/file-icon';
import { IconDirective } from '@tsdi/components/ui/icon';
import { treeBasename } from '@tsdi/components/ui/file-tree-interaction';

/** One view tab in the session workbench (review/context/terminal/files). */
export interface AgentWorkbenchViewTab {
    id: 'review' | 'files' | 'terminal' | 'context';
    label: string;
    glyph: string;
    icon?: string;
    active: boolean;
}

/** One open workspace editor tab in the workbench top tab bar. */
export interface AgentWorkbenchEditorTab {
    path: string;
    label: string;
    active?: boolean;
    dirty?: boolean;
}

/**
 * Shared workbench top tab bar.
 *
 * Renderer-neutral: the host supplies view/editor tab projections, labels and
 * menu items; this component owns the tab strip interaction and emits intents
 * instead of mutating the host page state.
 */
@Component({
    selector: 'agent-workbench-tab-bar',
    imports: [ContextMenuComponent, DiffChangesComponent, FileIconComponent, IconDirective],
    template: `
    <div class="agent-web-workbench-tabbar">
        <div class="agent-web-workbench-tabs" v-if="viewTabs.length" role="tablist" [attr.aria-label]="workbenchTabsLabel">
            <div class="agent-web-workbench-tab" v-for="tab in viewTabs" trackBy="id" [class]="tab.active ? 'is-active' : ''">
                <button type="button" class="agent-web-workbench-tab-main" role="tab" [attr.aria-selected]="tab.active ? 'true' : 'false'" [attr.aria-label]="tab.label" @click="activateTab(tab.id)">
                    <icon v-if="tab.icon" class="agent-web-workbench-tab-icon" [name]="tab.icon" size="sm" aria-hidden="true"></icon><span v-else class="agent-web-workbench-tab-icon" aria-hidden="true">{{tab.glyph}}</span><span class="agent-web-workbench-tab-label">{{tab.label}}</span>
                </button>
                <button type="button" class="agent-web-workbench-tab-close" [attr.aria-label]="closeTabLabel" @click="closeViewTab(tab.id, $event)"><icon name="close" size="sm" aria-hidden="true"></icon></button>
            </div>
        </div>
        <div class="agent-web-workspace-editor-tabs" role="tablist" v-if="reviewTabs.length" [attr.aria-label]="openFilesLabel">
            <div class="agent-web-review-tab" v-for="tab in reviewTabs" trackBy="path" [class]="tab.path === activeReviewPath ? 'is-active' : ''">
                <button type="button" class="agent-web-review-tab-main" role="tab" [attr.aria-selected]="tab.path === activeReviewPath ? 'true' : 'false'" [attr.title]="tab.path" @click="selectReviewTab(tab.path)">
                    <ui-file-icon :name="tab.path"></ui-file-icon>
                    <span class="agent-web-review-tab-label">{{reviewFileLabel(tab.path)}}</span>
                    <ui-diff-changes :changes="tab"></ui-diff-changes>
                </button>
                <button type="button" class="agent-web-review-tab-close" v-if="reviewTabs.length > 1" [attr.aria-label]="closeTabLabel" @click="closeReviewTab(tab.path, $event)"><icon name="close" size="sm" aria-hidden="true"></icon></button>
            </div>
        </div>
        <div class="agent-web-workspace-editor-tabs" role="tablist" v-if="workspaceTabs.length" [attr.aria-label]="openFilesLabel">
            <div class="agent-web-workspace-editor-tab" v-for="tab in workspaceTabs" trackBy="path" [class]="tab.active ? 'is-active' : ''">
                <button type="button" class="agent-web-workspace-editor-tab-main" role="tab" [attr.data-workspace-editor-tab]="tab.path"
                    [attr.aria-selected]="tab.active ? 'true' : 'false'" [attr.tabindex]="tab.active ? 0 : -1" [attr.title]="tab.path"
                    @click="selectWorkspaceTab(tab.path)" @keydown="workspaceTabKeydown(tab.path, $event)">
                    <ui-file-icon :name="tab.path"></ui-file-icon>
                    <span class="agent-web-workspace-editor-tab-label">{{tab.label}}</span>
                    <icon class="agent-web-workspace-editor-tab-dirty" v-if="tab.dirty" name="dot" size="xs" aria-hidden="true"></icon>
                </button>
                <button type="button" class="agent-web-workspace-editor-tab-close" [attr.aria-label]="closeTabLabel" @click="closeWorkspaceTab(tab.path, $event)"><icon name="close" size="sm" aria-hidden="true"></icon></button>
            </div>
        </div>
        <button type="button" class="agent-web-workbench-tab-add" [attr.aria-label]="addLabel" [attr.title]="addLabel" [attr.aria-expanded]="addOpen ? 'true' : 'false'" @click="toggleAdd($event)"><icon name="plus" size="sm" aria-hidden="true"></icon></button>
        <span class="agent-web-workbench-tab-spacer"></span>
        <button type="button" class="agent-web-workbench-panel-toggle" [attr.aria-label]="panelLabel" [attr.title]="panelLabel" @click="closePanel"><icon name="layout-right" size="sm"></icon></button>
        <ui-context-menu class="agent-web-workbench-add-menu" :open="addOpen" :x="addX" :y="addY" :items="addItems"
            @selectAction="addSelected" @closeAction="addClosed" :ariaLabel="addLabel"></ui-context-menu>
    </div>
    `
})
export class AgentWorkbenchTabBarComponent {
    @Attribute() viewTabs: AgentWorkbenchViewTab[] = [];
    @Attribute() reviewTabs: any[] = [];
    @Attribute() activeReviewPath = '';
    @Attribute() workspaceTabs: AgentWorkbenchEditorTab[] = [];
    @Attribute() addOpen = false;
    @Attribute() addX = 16;
    @Attribute() addY = 48;
    @Attribute() addItems: ContextMenuItem[] = [];
    @Attribute() workbenchTabsLabel = '';
    @Attribute() openFilesLabel = '';
    @Attribute() closeTabLabel = '';
    @Attribute() addLabel = '';
    @Attribute() panelLabel = '';

    @Attribute() activateTabAction = new EventEmitter<AgentWorkbenchViewTab['id']>();
    @Attribute() closeViewTabAction = new EventEmitter<AgentWorkbenchViewTab['id']>();
    @Attribute() selectReviewTabAction = new EventEmitter<string>();
    @Attribute() closeReviewTabAction = new EventEmitter<string>();
    @Attribute() selectWorkspaceTabAction = new EventEmitter<string>();
    @Attribute() closeWorkspaceTabAction = new EventEmitter<string>();
    @Attribute() workspaceTabKeydownAction = new EventEmitter<{ path: string; event: any }>();
    @Attribute() toggleAddAction = new EventEmitter<Event>();
    @Attribute() addSelectAction = new EventEmitter<ContextMenuItem>();
    @Attribute() addCloseAction = new EventEmitter<void>();
    @Attribute() panelCloseAction = new EventEmitter<void>();

    reviewFileLabel(path: string): string {
        return treeBasename(path);
    }

    activateTab(id: AgentWorkbenchViewTab['id']): void {
        this.activateTabAction.emit(id);
    }

    closeViewTab(id: AgentWorkbenchViewTab['id'], event?: Event): void {
        event?.stopPropagation?.();
        this.closeViewTabAction.emit(id);
    }

    selectReviewTab(path: string): void {
        this.selectReviewTabAction.emit(path);
    }

    closeReviewTab(path: string, event?: Event): void {
        event?.stopPropagation?.();
        this.closeReviewTabAction.emit(path);
    }

    selectWorkspaceTab(path: string): void {
        this.selectWorkspaceTabAction.emit(path);
    }

    closeWorkspaceTab(path: string, event?: Event): void {
        event?.stopPropagation?.();
        this.closeWorkspaceTabAction.emit(path);
    }

    workspaceTabKeydown(path: string, event: KeyboardEvent): void {
        this.workspaceTabKeydownAction.emit({ path, event });
    }

    toggleAdd(event: Event): void {
        this.toggleAddAction.emit(event);
    }

    addSelected(item: ContextMenuItem): void {
        this.addSelectAction.emit(item);
    }

    addClosed(): void {
        this.addCloseAction.emit();
    }

    closePanel(): void {
        this.panelCloseAction.emit();
    }
}
