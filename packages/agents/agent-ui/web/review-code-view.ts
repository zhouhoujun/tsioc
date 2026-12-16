import {
    AfterViewInit,
    Attribute,
    Component,
    ElementRef,
    EventEmitter,
    OnDestroy,
    ViewChild,
    noReact
} from '@tsdi/components';
import type { EditorView, ViewUpdate } from '@codemirror/view';
import { installLineCommentStyles } from '@tsdi/components/ui/line-comment';
import { loadCodeMirrorRuntime, type CodeMirrorRuntime } from './workspace-code-editor';
import { createReviewWidgetClasses, type CommentCardModel, type ReviewWidgetClasses, type SplitCellModel, type SplitRowModel } from './review-code-widgets';
import { reviewLineRangeLabel } from './review-panel-model';

@Component({
    selector: 'agent-web-review-code-view',
    template: `<div class="agent-web-review-code-view-body" #body></div>`
})
export class AgentWebReviewCodeViewComponent implements AfterViewInit, OnDestroy {
    @ViewChild('body', ElementRef) private bodyRef?: ElementRef;

    @Attribute() get rows(): any[] { return this.rowsValue; }
    set rows(next: any[]) {
        const value = Array.isArray(next) ? next : [];
        if (value === this.rowsValue) return;
        this.rowsValue = value;
        this.scheduleSync();
    }

    @Attribute() get diffStyle(): 'unified' | 'split' { return this.diffStyleValue; }
    set diffStyle(next: 'unified' | 'split') {
        const value = next === 'split' ? 'split' : 'unified';
        if (value === this.diffStyleValue) return;
        this.diffStyleValue = value;
        this.scheduleSync();
    }

    @Attribute() get selectedLine(): number { return this.selectedLineValue; }
    set selectedLine(next: number) {
        const value = Number(next) || 0;
        if (value === this.selectedLineValue) return;
        this.selectedLineValue = value;
        this.scheduleSync();
    }

    @Attribute() get path(): string { return this.pathValue; }
    set path(next: string) {
        const value = String(next ?? '');
        if (value === this.pathValue) return;
        this.pathValue = value;
        this.scheduleSync();
    }

    @Attribute() get editLabel(): string { return this.editLabelValue; }
    set editLabel(next: string) {
        const value = String(next ?? '');
        if (value === this.editLabelValue) return;
        this.editLabelValue = value;
        this.scheduleSync();
    }

    @Attribute() get deleteLabel(): string { return this.deleteLabelValue; }
    set deleteLabel(next: string) {
        const value = String(next ?? '');
        if (value === this.deleteLabelValue) return;
        this.deleteLabelValue = value;
        this.scheduleSync();
    }

    @Attribute() get jumpLabel(): string { return this.jumpLabelValue; }
    set jumpLabel(next: string) {
        const value = String(next ?? '');
        if (value === this.jumpLabelValue) return;
        this.jumpLabelValue = value;
        this.scheduleSync();
    }

    @Attribute() selectLineAction = new EventEmitter<any>();
    @Attribute() toggleFoldAction = new EventEmitter<string>();
    @Attribute() focusCommentAction = new EventEmitter<any>();
    @Attribute() editCommentAction = new EventEmitter<any>();
    @Attribute() deleteCommentAction = new EventEmitter<string>();
    @Attribute() scrollAction = new EventEmitter<{ start: number; end: number; scrollTop: number }>();

    private rowsValue: any[] = [];
    private diffStyleValue: 'unified' | 'split' = 'unified';
    private selectedLineValue = 0;
    private pathValue = '';
    private editLabelValue = 'Edit';
    private deleteLabelValue = 'Delete comment';
    private jumpLabelValue = 'Jump to line __LINE__';
    private runtime?: CodeMirrorRuntime;
    private widgets?: ReviewWidgetClasses;
    private view?: EditorView;
    private field?: any;
    private setDecorationsEffect?: any;
    private body?: HTMLElement;
    private clickListener?: (event: MouseEvent) => void;
    private scrollListener?: () => void;
    private initialized = false;
    private destroyed = false;
    private syncScheduled = false;
    private lastDocText = '';
    private lastPath = '';
    private lastRange = { start: -1, end: -1 };
    private pendingReveal?: { line: number; side?: string };

    onAfterViewInit(): void {
        void this.initialize();
    }

    onDestroy(): void {
        this.destroyed = true;
        this.initialized = false;
        if (this.body && this.clickListener) {
            this.body.removeEventListener('click', this.clickListener);
        }
        if (this.view && this.scrollListener) {
            this.view.scrollDOM.removeEventListener('scroll', this.scrollListener);
        }
        this.clickListener = undefined;
        this.scrollListener = undefined;
        if (this.view) {
            this.view.destroy();
            this.view = undefined;
        }
        this.runtime = undefined;
        this.widgets = undefined;
        this.field = undefined;
        this.setDecorationsEffect = undefined;
        this.body = undefined;
    }

    /** Scroll the CodeMirror viewport to the diff row anchored at `line`. */
    revealLine(line: number, side?: string): void {
        const target = Number(line) || 0;
        if (!target) {
            return;
        }
        this.pendingReveal = { line: target, side };
        if (!this.applyPendingReveal()) {
            this.scheduleSync();
        }
    }

    protected async initialize(): Promise<void> {
        if (this.destroyed || this.view) {
            return;
        }
        const body = this.bodyRef?.nativeElement as HTMLElement | undefined;
        if (!body) {
            return;
        }
        (body as any)[noReact] = true;
        const root = (body.parentElement || body) as HTMLElement;
        (root as any)[noReact] = true;
        this.body = body;
        let runtime: CodeMirrorRuntime;
        try {
            runtime = await loadCodeMirrorRuntime();
        } catch (error) {
            const note = body.ownerDocument.createElement('div');
            note.className = 'agent-web-code-editor-error';
            note.textContent = error instanceof Error ? error.message : String(error);
            (note as any)[noReact] = true;
            body.appendChild(note);
            return;
        }
        if (this.destroyed) {
            return;
        }
        this.runtime = runtime;
        this.widgets = createReviewWidgetClasses(runtime);
        this.mount(runtime, body);
    }

    protected mount(runtime: CodeMirrorRuntime, body: HTMLElement): void {
        const { view: viewApi, state: stateApi } = runtime;
        const component = this;
        this.setDecorationsEffect = stateApi.StateEffect.define();
        this.field = stateApi.StateField.define({
            create(state: any) {
                return component.buildDecorations(runtime, state.doc);
            },
            update(value: any, tr: any) {
                for (const effect of tr.effects) {
                    if (effect.is(component.setDecorationsEffect)) {
                        return effect.value;
                    }
                }
                return value;
            },
            provide: (field: any) => viewApi.EditorView.decorations.from(field)
        });
        const state = stateApi.EditorState.create({
            doc: this.docLines().join('\n'),
            extensions: [
                viewApi.EditorView.editable.of(false),
                stateApi.EditorState.readOnly.of(true),
                viewApi.EditorView.contentAttributes.of({ 'aria-label': 'Diff', spellcheck: 'false' }),
                this.field,
                viewApi.EditorView.updateListener.of((update: ViewUpdate) => this.onViewUpdate(update))
            ]
        });
        const view = new viewApi.EditorView({ state, parent: body });
        (view as any)[noReact] = true;
        this.view = view;
        this.initialized = true;
        this.lastDocText = this.docLines().join('\n');
        this.lastPath = this.pathValue;
        this.syncStyleClass();
        installLineCommentStyles(body.ownerDocument);
        this.clickListener = event => this.onClick(event);
        body.addEventListener('click', this.clickListener);
        this.scrollListener = () => this.emitViewport();
        view.scrollDOM.addEventListener('scroll', this.scrollListener);
        view.requestMeasure();
        this.emitViewport();
        if (this.pendingReveal) {
            this.applyPendingReveal();
        }
    }

    protected extensions(runtime: CodeMirrorRuntime): any[] {
        const { view: viewApi, state: stateApi } = runtime;
        return [
            viewApi.EditorView.editable.of(false),
            stateApi.EditorState.readOnly.of(true),
            viewApi.EditorView.contentAttributes.of({ 'aria-label': 'Diff', spellcheck: 'false' }),
            this.field,
            viewApi.EditorView.updateListener.of((update: ViewUpdate) => this.onViewUpdate(update))
        ];
    }

    protected onViewUpdate(update: ViewUpdate): void {
        if (update.docChanged || update.viewportChanged || update.geometryChanged) {
            this.emitViewport();
        }
        if (update.viewportChanged && this.pendingReveal) {
            this.applyPendingReveal();
        }
    }

    protected scheduleSync(): void {
        if (!this.initialized || !this.view || this.syncScheduled) {
            return;
        }
        this.syncScheduled = true;
        void Promise.resolve().then(() => {
            this.syncScheduled = false;
            if (!this.destroyed) {
                this.sync();
            }
        });
    }

    protected sync(): void {
        const view = this.view;
        const runtime = this.runtime;
        if (!view || !runtime) {
            return;
        }
        this.syncStyleClass();
        const lines = this.docLines();
        const docText = lines.join('\n');
        const pathChanged = this.pathValue !== this.lastPath;
        const docChanged = docText !== this.lastDocText || pathChanged;
        if (docChanged) {
            const state = runtime.state.EditorState.create({
                doc: docText,
                extensions: this.extensions(runtime)
            });
            view.setState(state);
            this.lastDocText = docText;
            this.lastPath = this.pathValue;
            if (pathChanged && view.scrollDOM) {
                view.scrollDOM.scrollTop = 0;
            }
            this.lastRange = { start: -1, end: -1 };
            view.requestMeasure();
        } else if (this.setDecorationsEffect) {
            view.dispatch({ effects: this.setDecorationsEffect.of(this.buildDecorations(runtime, view.state.doc)) });
        }
        if (this.pendingReveal) {
            this.applyPendingReveal();
        }
        this.emitViewport();
    }

    protected syncStyleClass(): void {
        if (!this.body) {
            return;
        }
        this.body.classList.toggle('is-split', this.diffStyleValue === 'split');
        this.body.classList.toggle('is-unified', this.diffStyleValue !== 'split');
    }

    protected docLines(): string[] {
        const rows = this.rowsValue;
        if (this.diffStyleValue === 'split') {
            return rows.map(entry => {
                const row = entry?.row ?? entry;
                const text = row?.text;
                return text !== undefined && String(text) !== '' ? String(text) : ' ';
            });
        }
        return rows.map(entry => {
            const row = entry?.row ?? entry;
            return String(row?.text ?? '');
        });
    }

    protected buildDecorations(runtime: CodeMirrorRuntime, doc: any): any {
        const { view: viewApi } = runtime;
        const widgets = this.widgets;
        if (!widgets) {
            return viewApi.Decoration.none;
        }
        const ranges: any[] = [];
        const rows = this.rowsValue;
        const selected = this.selectedLineValue;
        const split = this.diffStyleValue === 'split';
        const count = Math.min(rows.length, doc.lines);
        for (let index = 0; index < count; index += 1) {
            const entry = rows[index];
            const row = entry?.row ?? entry;
            const comments: any[] = Array.isArray(entry?.comments) ? entry.comments : [];
            const line = doc.line(index + 1);
            const tone = String(row?.tone || 'context');
            if (split) {
                const lineClass = `agent-web-review-split-block agent-web-review-split-line is-${tone}`;
                ranges.push(viewApi.Decoration.line({
                    class: lineClass,
                    attributes: { 'data-review-index': String(index), 'data-tone': tone }
                }).range(line.from));
                const model = this.splitRowModel(row, selected);
                ranges.push(viewApi.Decoration.replace({
                    widget: new widgets.splitRow(model, JSON.stringify(model))
                }).range(line.from, line.to));
            } else {
                const lineNumber = Number(row?.lineNumber) || 0;
                const isFold = tone === 'meta' && typeof row?.text === 'string' && row.text.startsWith('⋯');
                const lineClass = [
                    'agent-web-review-row-block',
                    'agent-web-review-line',
                    `is-${tone}`,
                    lineNumber > 0 && selected === lineNumber ? 'is-selected' : ''
                ].filter(Boolean).join(' ');
                ranges.push(viewApi.Decoration.line({
                    class: lineClass,
                    attributes: {
                        'data-line': lineNumber ? String(lineNumber) : '',
                        'data-review-index': String(index),
                        'data-tone': tone
                    }
                }).range(line.from));
                if (isFold) {
                    ranges.push(viewApi.Decoration.replace({
                        widget: new widgets.foldToggle(String(row.key || entry?.key || ''), String(row.text))
                    }).range(line.from, line.to));
                } else {
                    ranges.push(viewApi.Decoration.widget({
                        widget: new widgets.lineNumber(lineNumber ? String(lineNumber) : ''),
                        side: -1
                    }).range(line.from));
                    if (line.to > line.from) {
                        ranges.push(viewApi.Decoration.mark({ class: 'agent-web-review-line-text' }).range(line.from, line.to));
                    }
                }
            }
            if (comments.length) {
                const cards = this.commentCards(comments);
                ranges.push(viewApi.Decoration.widget({
                    widget: new widgets.commentList(cards, JSON.stringify(cards)),
                    side: 1
                }).range(line.to));
            }
        }
        return viewApi.Decoration.set(ranges, true);
    }

    protected commentCards(comments: any[]): CommentCardModel[] {
        const editLabel = this.editLabelValue;
        const deleteLabel = this.deleteLabelValue;
        const pattern = this.jumpLabelValue;
        return comments.map(comment => {
            const range = reviewLineRangeLabel(comment);
            return {
                id: String(comment?.id ?? ''),
                body: String(comment?.body ?? ''),
                range,
                jumpLabel: pattern.replace(/__LINE__/g, range),
                editLabel,
                deleteLabel
            };
        });
    }

    protected splitRowModel(row: any, selected: number): SplitRowModel {
        const tone = String(row?.tone || 'context');
        if (row?.text !== undefined) {
            return { tone, wide: String(row.text) };
        }
        const cell = (side: 'old' | 'new', item: any): SplitCellModel => {
            const lineNumber = item ? Number(side === 'old' ? item.oldNumber : item.newNumber) || 0 : 0;
            return {
                side,
                tone: String(item?.tone || 'context'),
                line: lineNumber ? String(lineNumber) : '',
                text: String(item?.text ?? ''),
                selected: !!item && (Number(item.lineNumber) || 0) > 0 && selected === Number(item.lineNumber),
                hasCell: !!item
            };
        };
        return { tone, left: cell('old', row?.left), right: cell('new', row?.right) };
    }

    protected applyPendingReveal(): boolean {
        const pending = this.pendingReveal;
        const view = this.view;
        const runtime = this.runtime;
        if (!pending || !view || !runtime) {
            return false;
        }
        const index = this.rowIndexForLine(pending.line, pending.side);
        if (index < 0 || view.state.doc.lines < index + 1) {
            return false;
        }
        const line = view.state.doc.line(index + 1);
        view.dispatch({
            effects: runtime.view.EditorView.scrollIntoView(line.from, { y: 'center' })
        });
        this.pendingReveal = undefined;
        return true;
    }

    protected rowIndexForLine(line: number, side?: string): number {
        const rows = this.rowsValue;
        if (this.diffStyleValue === 'split') {
            const matches = (entry: any): boolean => {
                const row = entry?.row ?? entry;
                if (!row || row.text !== undefined) {
                    return false;
                }
                const left = row.left;
                const right = row.right;
                if (side === 'old') return Number(left?.oldNumber) === line || Number(left?.lineNumber) === line;
                if (side === 'new') return Number(right?.newNumber) === line || Number(right?.lineNumber) === line;
                return Number(left?.lineNumber) === line || Number(right?.lineNumber) === line;
            };
            return rows.findIndex(matches);
        }
        const matches = (entry: any): boolean => {
            const row = entry?.row ?? entry;
            if (!row || Number(row.lineNumber) !== line) {
                return false;
            }
            if (side === 'old') return row.tone === 'remove' || row.side === 'old';
            if (side === 'new') return row.tone === 'add' || row.side === 'new';
            return true;
        };
        const preferred = rows.findIndex(matches);
        if (preferred >= 0) {
            return preferred;
        }
        return rows.findIndex((entry: any) => {
            const row = entry?.row ?? entry;
            if (!row) return false;
            return side === 'old'
                ? Number(row.oldNumber) === line
                : side === 'new'
                    ? Number(row.newNumber) === line
                    : Number(row.lineNumber) === line;
        });
    }

    protected emitViewport(): void {
        const view = this.view;
        if (!view) {
            return;
        }
        const doc = view.state.doc;
        let start = 0;
        let end = doc.lines;
        const viewport = view.viewport;
        if (viewport && viewport.to > viewport.from) {
            try {
                const fromPos = Math.max(0, Math.min(viewport.from, doc.length));
                const toPos = Math.max(fromPos, Math.min(viewport.to - 1, doc.length));
                start = Math.max(0, doc.lineAt(fromPos).number - 1);
                end = Math.min(doc.lines, doc.lineAt(toPos).number);
            } catch {
                start = 0;
                end = Math.min(doc.lines, 48);
            }
        } else if (doc.lines > 1) {
            end = Math.min(doc.lines, 48);
        }
        if (end <= start) {
            end = Math.min(doc.lines, start + 1);
        }
        if (start === this.lastRange.start && end === this.lastRange.end) {
            return;
        }
        this.lastRange = { start, end };
        this.scrollAction.emit({ start, end, scrollTop: view.scrollDOM?.scrollTop || 0 });
    }

    protected findComment(id: string): any {
        for (const entry of this.rowsValue) {
            const comments = entry?.comments;
            if (!Array.isArray(comments)) continue;
            for (const comment of comments) {
                if (String(comment?.id ?? '') === id) {
                    return comment;
                }
            }
        }
        return undefined;
    }

    protected rowIndexFromElement(element: Element): number {
        const line = element.closest?.('[data-review-index]') as HTMLElement | null;
        const index = Number(line?.getAttribute('data-review-index'));
        return Number.isInteger(index) && index >= 0 ? index : -1;
    }

    protected onClick(event: MouseEvent): void {
        const target = event.target as HTMLElement | null;
        if (!target || typeof target.closest !== 'function') {
            return;
        }
        const fold = target.closest('.agent-web-review-fold-toggle') as HTMLElement | null;
        if (fold) {
            event.preventDefault();
            const key = fold.getAttribute('data-fold-key') || '';
            if (key) {
                this.toggleFoldAction.emit(key);
            }
            return;
        }
        const action = target.closest('[data-comment-action]') as HTMLElement | null;
        if (action) {
            const kind = action.getAttribute('data-comment-action');
            const id = action.getAttribute('data-comment-id') || '';
            if (kind === 'delete') {
                event.preventDefault();
                if (id) {
                    this.deleteCommentAction.emit(id);
                }
                return;
            }
            const comment = this.findComment(id);
            if (comment) {
                if (kind === 'focus') {
                    this.focusCommentAction.emit(comment);
                } else if (kind === 'edit') {
                    this.editCommentAction.emit(comment);
                }
            }
            return;
        }
        if (target.closest('.agent-web-review-inline-comments')) {
            return;
        }
        const cell = target.closest('.agent-web-review-split-cell') as HTMLElement | null;
        if (cell) {
            const index = this.rowIndexFromElement(cell);
            if (index >= 0) {
                const entry = this.rowsValue[index];
                const row = entry?.row ?? entry;
                const side = cell.getAttribute('data-cell');
                const picked = side === 'old' ? row?.left : side === 'new' ? row?.right : undefined;
                if (picked) {
                    this.selectLineAction.emit(picked);
                }
            }
            return;
        }
        const line = target.closest('.agent-web-review-line') as HTMLElement | null;
        if (line) {
            if (!(Number(line.getAttribute('data-line')) || 0)) {
                return;
            }
            const index = this.rowIndexFromElement(line);
            if (index >= 0) {
                const entry = this.rowsValue[index];
                const row = entry?.row ?? entry;
                if (row) {
                    this.selectLineAction.emit(row);
                }
            }
        }
    }
}
