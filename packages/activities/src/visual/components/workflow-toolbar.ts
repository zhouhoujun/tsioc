import { Attribute, Component, EventEmitter } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { Translator } from '@tsdi/i18n';
import { ThemeName } from '@tsdi/components/ui/theme';
import { translateWorkflow } from '../i18n';
import { WorkflowToolbarModel } from '../types';

const EMPTY_TOOLBAR: WorkflowToolbarModel = {
    name: '',
    nodeCount: 0,
    connectionCount: 0,
    hasSelection: false,
    canUndo: false,
    canRedo: false,
    canResume: false,
    running: false,
    scheduling: false,
    zoomLabel: '100%',
    statusLabel: ''
};

/**
 * Workflow designer toolbar. Host actions are injected through callbacks so the
 * same component works in HTML, TUI and any future renderer. Visual styling is
 * owned by the shared workflow stylesheet, never by inline attributes.
 */
@Component({
    selector: 'workflow-toolbar',
    template: `
    <div class="workflow-toolbar">
        <span class="workflow-toolbar-title">{{model.name}}</span>
        <span class="workflow-status-spacer"></span>
        <button v-if="visible('schedule')" class="workflow-btn" [class.is-active]="model.scheduling" @click="toggleSchedule"><icon class="workflow-btn-icon" name="schedule" size="sm"></icon>{{model.scheduling ? stopScheduleLabel : scheduleLabel}}</button>
        <button v-if="visible('run')" class="workflow-btn workflow-btn-primary" [disabled]="model.running || !model.nodeCount" @click="run"><icon class="workflow-btn-icon" name="run" size="sm"></icon>{{runLabel}}</button>
        <button v-if="visible('resume')" class="workflow-btn" [disabled]="!model.canResume" @click="resume"><icon class="workflow-btn-icon" name="resume" size="sm"></icon>{{resumeLabel}}</button>
        <button v-if="visible('cancel')" class="workflow-btn" [disabled]="!model.running" @click="cancel"><icon class="workflow-btn-icon" name="stop" size="sm"></icon>{{stopLabel}}</button>
        <button v-if="visible('undo')" class="workflow-btn" [disabled]="!model.canUndo" @click="undo"><icon class="workflow-btn-icon" name="undo" size="sm"></icon>{{undoLabel}}</button>
        <button v-if="visible('redo')" class="workflow-btn" [disabled]="!model.canRedo" @click="redo"><icon class="workflow-btn-icon" name="redo" size="sm"></icon>{{redoLabel}}</button>
        <button v-if="visible('delete')" class="workflow-btn workflow-btn-danger" [disabled]="!model.hasSelection" @click="remove"><icon class="workflow-btn-icon" name="delete" size="sm"></icon>{{deleteLabel}}</button>
        <button v-if="visible('zoom')" class="workflow-btn" [title]="zoomOutLabel" [aria-label]="zoomOutLabel" @click="zoomOut"><icon class="workflow-btn-icon workflow-btn-icon-only" name="minus" size="sm"></icon></button>
        <span v-if="visible('zoom')" class="workflow-toolbar-zoom">{{model.zoomLabel}}</span>
        <button v-if="visible('zoom')" class="workflow-btn" [title]="zoomInLabel" [aria-label]="zoomInLabel" @click="zoomIn"><icon class="workflow-btn-icon workflow-btn-icon-only" name="plus" size="sm"></icon></button>
        <button v-if="visible('reset-view')" class="workflow-btn" @click="resetView"><icon class="workflow-btn-icon" name="fit" size="sm"></icon>{{resetLabel}}</button>
        <button v-if="visible('auto-layout')" class="workflow-btn" @click="autoLayout"><icon class="workflow-btn-icon" name="layout" size="sm"></icon>{{layoutLabel}}</button>
        <button v-if="visible('duplicate')" class="workflow-btn" [disabled]="!model.hasSelection" @click="duplicate"><icon class="workflow-btn-icon" name="duplicate" size="sm"></icon>{{duplicateLabel}}</button>
        <button v-if="visible('toggle-logs')" class="workflow-btn" @click="toggleLogs"><icon class="workflow-btn-icon" name="logs" size="sm"></icon>{{logsLabel}}</button>
        <button v-if="visible('config-nodes')" class="workflow-btn workflow-btn-config-nodes" @click="openConfigNodes"><icon class="workflow-btn-icon" name="config" size="sm"></icon>{{configNodesLabel}}</button>
        <button v-if="visible('save')" class="workflow-btn" @click="save"><icon class="workflow-btn-icon" name="save" size="sm"></icon>{{saveLabel}}</button>
        <button v-if="visible('open-library')" class="workflow-btn" @click="openLibrary"><icon class="workflow-btn-icon" name="library" size="sm"></icon>{{libraryLabel}}</button>
        <button v-if="visible('toggle-json')" class="workflow-btn" @click="toggleJson"><icon class="workflow-btn-icon" name="json" size="sm"></icon>JSON</button>
        <button v-if="visible('clear')" class="workflow-btn" [disabled]="!model.nodeCount" @click="clear"><icon class="workflow-btn-icon" name="clear" size="sm"></icon>{{clearLabel}}</button>
    </div>`
})
export class WorkflowToolbarComponent {
    @Attribute() model: WorkflowToolbarModel = EMPTY_TOOLBAR;
    @Attribute() locale = 'zh-CN';
    @Attribute() theme = 'light';
    @Attribute() themeChangeAction = new EventEmitter<ThemeName>();
    @Attribute() runAction = new EventEmitter<void>();
    @Attribute() scheduleToggleAction = new EventEmitter<void>();
    @Attribute() resumeAction = new EventEmitter<void>();
    @Attribute() cancelAction = new EventEmitter<void>();
    @Attribute() undoAction = new EventEmitter<void>();
    @Attribute() redoAction = new EventEmitter<void>();
    @Attribute() deleteAction = new EventEmitter<void>();
    @Attribute() zoomInAction = new EventEmitter<void>();
    @Attribute() zoomOutAction = new EventEmitter<void>();
    @Attribute() resetViewAction = new EventEmitter<void>();
    @Attribute() autoLayoutAction = new EventEmitter<void>();
    @Attribute() duplicateAction = new EventEmitter<void>();
    @Attribute() toggleLogsAction = new EventEmitter<void>();
    @Attribute() saveAction = new EventEmitter<void>();
    @Attribute() openLibraryAction = new EventEmitter<void>();
    @Attribute() clearAction = new EventEmitter<void>();
    @Attribute() toggleJsonAction = new EventEmitter<void>();
    @Attribute() action = new EventEmitter<string>();
    /** Optional list of action names to hide in embedded/compact hosts. */
    @Attribute() hiddenActions: string[] = [];

    constructor(@Optional() private translator?: Translator) { }

    visible(name: string): boolean {
        return !(Array.isArray(this.hiddenActions) ? this.hiddenActions : []).includes(name);
    }

    get isZh(): boolean {
        return String(this.locale || '').toLowerCase().startsWith('zh');
    }

    private t(key: string, fallback: string, params?: Record<string, any>): string {
        return translateWorkflow(
            this.translator,
            this.isZh ? 'zh-CN' : 'en',
            `workflow.ui.${key}`,
            fallback,
            params
        );
    }

    get runLabel(): string { return this.t('run', 'Run'); }
    get scheduleLabel(): string { return this.t('schedule', 'Schedule'); }
    get stopScheduleLabel(): string { return this.t('stopSchedule', 'Stop schedule'); }
    get resumeLabel(): string { return this.t('resume', 'Resume'); }
    get stopLabel(): string { return this.t('stop', 'Stop'); }
    get undoLabel(): string { return this.t('undo', 'Undo'); }
    get redoLabel(): string { return this.t('redo', 'Redo'); }
    get deleteLabel(): string { return this.t('delete', 'Delete'); }
    get resetLabel(): string { return this.t('fit', 'Fit'); }
    get layoutLabel(): string { return this.t('layout', 'Auto layout'); }
    get duplicateLabel(): string { return this.t('duplicate', 'Duplicate'); }
    get logsLabel(): string { return this.t('logs', 'Logs'); }
    get configNodesLabel(): string { return this.t('configNodes', 'Configuration nodes'); }
    get zoomInLabel(): string { return this.t('zoomIn', 'Zoom in'); }
    get zoomOutLabel(): string { return this.t('zoomOut', 'Zoom out'); }

    get saveLabel(): string { return this.t('save', 'Save'); }
    get libraryLabel(): string { return this.t('library', 'Workflows'); }
    get clearLabel(): string { return this.t('clear', 'Clear'); }

    /** Prefer a specific output; otherwise fall back to the generic toolbar action. */
    protected dispatchButton(action: string, emitter: EventEmitter<void>): void {
        if (emitter.observed) {
            emitter.emit();
            return;
        }
        this.action.emit(action);
    }

    run(): void {
        this.dispatchButton('run', this.runAction);
    }

    toggleSchedule(): void {
        this.dispatchButton('schedule', this.scheduleToggleAction);
    }
    resume(): void {
        this.dispatchButton('resume', this.resumeAction);
    }
    cancel(): void {
        this.dispatchButton('cancel', this.cancelAction);
    }
    undo(): void {
        this.dispatchButton('undo', this.undoAction);
    }
    redo(): void {
        this.dispatchButton('redo', this.redoAction);
    }
    remove(): void {
        this.dispatchButton('delete', this.deleteAction);
    }
    zoomIn(): void {
        this.dispatchButton('zoom-in', this.zoomInAction);
    }
    zoomOut(): void {
        this.dispatchButton('zoom-out', this.zoomOutAction);
    }
    resetView(): void {
        this.dispatchButton('reset-view', this.resetViewAction);
    }
    autoLayout(): void {
        this.dispatchButton('auto-layout', this.autoLayoutAction);
    }
    duplicate(): void {
        this.dispatchButton('duplicate', this.duplicateAction);
    }
    toggleLogs(): void {
        this.dispatchButton('toggle-logs', this.toggleLogsAction);
    }
    openConfigNodes(): void {
        this.action.emit('config-nodes');
    }
    selectTheme(theme: ThemeName): void {
        this.themeChangeAction.emit(theme);
    }
    save(): void {
        this.dispatchButton('save', this.saveAction);
    }
    openLibrary(): void {
        this.dispatchButton('open-library', this.openLibraryAction);
    }
    clear(): void {
        this.dispatchButton('clear', this.clearAction);
    }
    toggleJson(): void {
        this.dispatchButton('toggle-json', this.toggleJsonAction);
    }
}
