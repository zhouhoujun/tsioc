import {
    AfterViewInit,
    Attribute,
    Component,
    ComponentRef,
    EventEmitter,
    OnDestroy,
    ViewChild,
    ViewContainerRef
} from '@tsdi/components';
import type { Type } from '@tsdi/ioc';

interface PlatformViewInstance {
    changeAction?: EventEmitter<string>;
    saveAction?: EventEmitter<void>;
    cancelAction?: EventEmitter<void>;
    scrollAction?: EventEmitter<[number, number]>;
    scrollTop?: number;
    scrollToLine?(line: number): void;
    scrollToLineWhenReady?(line: number): void;
}

/**
 * Shared editor shell used by the workspace files component.
 *
 * Platform hosts provide a CodeMirror (web) or text-input (console) component
 * through the adapter; the shell forwards inputs/outputs and falls back to a
 * plain textarea when no platform editor is registered.
 */
@Component({
    selector: 'agent-workspace-file-editor',
    template: `
    <textarea v-if="!component" class="agent-web-code-editor-fallback" [value]="value"
        @input="inputChanged($event)"></textarea>
    <span v-else #anchor></span>`
})
export class AgentWorkspaceFileEditorViewComponent implements AfterViewInit, OnDestroy {
    @ViewChild('anchor', ViewContainerRef) private anchor?: ViewContainerRef;

    @Attribute() changeAction = new EventEmitter<string>();
    @Attribute() saveAction = new EventEmitter<void>();
    @Attribute() cancelAction = new EventEmitter<void>();

    private componentType?: Type<PlatformViewInstance>;
    private child?: ComponentRef<PlatformViewInstance>;
    private subscriptions: Array<{ unsubscribe(): void }> = [];
    private destroyed = false;
    private syncQueued = false;
    private recreate = false;

    @Attribute()
    get component(): Type<PlatformViewInstance> | undefined { return this.componentType; }
    set component(value: Type<PlatformViewInstance> | undefined) {
        if (value === this.componentType) return;
        this.componentType = value;
        this.recreate = true;
        this.scheduleSync();
    }

    private pathValue = '';
    private valueValue = '';
    private hintValue = '';
    private saveLabelValue = '';
    private cancelLabelValue = '';

    @Attribute()
    get path(): string { return this.pathValue; }
    set path(value: string) { const next = String(value ?? ''); if (next === this.pathValue) return; this.pathValue = next; this.scheduleSync(); }
    @Attribute()
    get value(): string { return this.valueValue; }
    set value(value: string) { const next = String(value ?? ''); if (next === this.valueValue) return; this.valueValue = next; this.scheduleSync(); }
    @Attribute()
    get hint(): string { return this.hintValue; }
    set hint(value: string) { const next = String(value ?? ''); if (next === this.hintValue) return; this.hintValue = next; this.scheduleSync(); }
    @Attribute()
    get saveLabel(): string { return this.saveLabelValue; }
    set saveLabel(value: string) { const next = String(value ?? ''); if (next === this.saveLabelValue) return; this.saveLabelValue = next; this.scheduleSync(); }
    @Attribute()
    get cancelLabel(): string { return this.cancelLabelValue; }
    set cancelLabel(value: string) { const next = String(value ?? ''); if (next === this.cancelLabelValue) return; this.cancelLabelValue = next; this.scheduleSync(); }

    inputChanged(event: Event): void {
        const value = String((event?.target as HTMLTextAreaElement | null)?.value ?? '');
        this.value = value;
        this.changeAction.emit(value);
    }

    onAfterViewInit(): void {
        this.recreate = true;
        this.scheduleSync();
    }

    onDestroy(): void {
        this.destroyed = true;
        this.clearChild();
    }

    private inputs(): Record<string, any> {
        return {
            path: this.path,
            value: this.value,
            hint: this.hint,
            saveLabel: this.saveLabel,
            cancelLabel: this.cancelLabel
        };
    }

    private scheduleSync(): void {
        if (this.syncQueued) return;
        this.syncQueued = true;
        void Promise.resolve().then(() => {
            this.syncQueued = false;
            if (!this.destroyed) this.sync();
        });
    }

    private sync(): void {
        if (!this.componentType || !this.anchor) return;
        if (this.recreate || !this.child) {
            this.recreate = false;
            this.clearChild();
            this.child = this.anchor.createComponent(this.componentType, { inputs: this.inputs() });
            this.wireOutputs();
            return;
        }
        Object.assign(this.child.instance as object, this.inputs());
    }

    private wireOutputs(): void {
        const instance = this.child?.instance as PlatformViewInstance | undefined;
        if (!instance) return;
        const forward = (source: EventEmitter<any> | undefined, target: EventEmitter<any>) => {
            if (!(source instanceof EventEmitter)) return;
            this.subscriptions.push(source.subscribe(value => target.emit(value)));
        };
        forward(instance.changeAction, this.changeAction);
        forward(instance.saveAction, this.saveAction);
        forward(instance.cancelAction, this.cancelAction);
    }

    private clearChild(): void {
        for (const subscription of this.subscriptions) subscription.unsubscribe();
        this.subscriptions = [];
        this.child?.destroy();
        this.child = undefined;
    }
}

/** Shared preview shell for workspace files with platform component injection. */
@Component({
    selector: 'agent-workspace-file-preview',
    template: `
    <div v-if="!component" class="agent-web-code-preview-body agent-workspace-code-preview-fallback"><pre>{{content}}</pre></div>
    <span v-else #anchor></span>`
})
export class AgentWorkspaceFilePreviewViewComponent implements AfterViewInit, OnDestroy {
    @ViewChild('anchor', ViewContainerRef) private anchor?: ViewContainerRef;

    @Attribute() scrollAction = new EventEmitter<[number, number]>();

    private componentType?: Type<PlatformViewInstance>;
    private child?: ComponentRef<PlatformViewInstance>;
    private subscriptions: Array<{ unsubscribe(): void }> = [];
    private destroyed = false;
    private syncQueued = false;
    private recreate = false;
    private pendingScrollTop?: number;
    private pendingLine?: number;

    @Attribute()
    get component(): Type<PlatformViewInstance> | undefined { return this.componentType; }
    set component(value: Type<PlatformViewInstance> | undefined) {
        if (value === this.componentType) return;
        this.componentType = value;
        this.recreate = true;
        this.scheduleSync();
    }

    private contentValue = '';
    private pathValue = '';

    @Attribute()
    get content(): string { return this.contentValue; }
    set content(value: string) { const next = String(value ?? ''); if (next === this.contentValue) return; this.contentValue = next; this.scheduleSync(); }
    @Attribute()
    get path(): string { return this.pathValue; }
    set path(value: string) { const next = String(value ?? ''); if (next === this.pathValue) return; this.pathValue = next; this.scheduleSync(); }

    get scrollTop(): number {
        const child = this.child?.instance as PlatformViewInstance | undefined;
        return Number(child?.scrollTop ?? this.pendingScrollTop ?? 0);
    }
    set scrollTop(value: number) {
        const top = Math.max(0, Number(value) || 0);
        const child = this.child?.instance as PlatformViewInstance | undefined;
        if (child && typeof child.scrollTop === 'number') {
            child.scrollTop = top;
            this.pendingScrollTop = undefined;
        } else {
            this.pendingScrollTop = top;
        }
    }

    scrollToLine(line: number): void {
        const child = this.child?.instance as PlatformViewInstance | undefined;
        if (child?.scrollToLine) child.scrollToLine(line);
        else this.pendingLine = line;
    }

    scrollToLineWhenReady(line: number): void {
        const child = this.child?.instance as PlatformViewInstance | undefined;
        if (child?.scrollToLineWhenReady) child.scrollToLineWhenReady(line);
        else this.pendingLine = line;
    }

    onAfterViewInit(): void {
        this.recreate = true;
        this.scheduleSync();
    }

    onDestroy(): void {
        this.destroyed = true;
        this.clearChild();
    }

    private inputs(): Record<string, any> {
        return { content: this.content, path: this.path };
    }

    private scheduleSync(): void {
        if (this.syncQueued) return;
        this.syncQueued = true;
        void Promise.resolve().then(() => {
            this.syncQueued = false;
            if (!this.destroyed) this.sync();
        });
    }

    private sync(): void {
        if (!this.componentType || !this.anchor) return;
        if (this.recreate || !this.child) {
            this.recreate = false;
            this.clearChild();
            this.child = this.anchor.createComponent(this.componentType, { inputs: this.inputs() });
            const instance = this.child.instance as PlatformViewInstance;
            if (instance.scrollAction instanceof EventEmitter) {
                this.subscriptions.push(instance.scrollAction.subscribe(value => this.scrollAction.emit(value)));
            }
            if (this.pendingScrollTop !== undefined) {
                instance.scrollTop = this.pendingScrollTop;
                this.pendingScrollTop = undefined;
            }
            if (this.pendingLine !== undefined) {
                const line = this.pendingLine;
                this.pendingLine = undefined;
                if (instance.scrollToLineWhenReady) instance.scrollToLineWhenReady(line);
                else instance.scrollToLine?.(line);
            }
            return;
        }
        Object.assign(this.child.instance as object, this.inputs());
    }

    private clearChild(): void {
        for (const subscription of this.subscriptions) subscription.unsubscribe();
        this.subscriptions = [];
        this.child?.destroy();
        this.child = undefined;
    }
}
