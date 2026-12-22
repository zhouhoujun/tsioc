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
import type { Extension } from '@codemirror/state';
import {
    createHighlight,
    loadCodeMirrorRuntime,
    loadLanguageExtension,
    resolveAgentWebCodeLanguage,
    type AgentWebCodeLanguage,
    type CodeMirrorRuntime
} from './workspace-code-editor';

/**
 * Read-only CodeMirror 6 preview for workspace files.
 *
 * Uses the same lazy runtime, language grammars, highlight style and theme as
 * the workspace editor, so previewing a file shows syntax-highlighted code
 * with line numbers without growing the initial web bundle.
 */
@Component({
    selector: 'agent-web-code-preview',
    template: `<div class="agent-web-code-editor-body agent-web-code-preview-body" #body></div>`
})
export class AgentWebCodePreviewComponent implements AfterViewInit, OnDestroy {
    @ViewChild('body', ElementRef) private bodyRef?: ElementRef;

    @Attribute() get content(): string { return this.contentValue; }
    set content(next: string) {
        const text = String(next ?? '');
        if (text === this.contentValue) return;
        this.contentValue = text;
        this.applyContent();
    }

    @Attribute() get path(): string { return this.pathValue; }
    set path(next: string) {
        const value = String(next ?? '');
        if (value === this.pathValue) return;
        this.pathValue = value;
        this.applyPath();
    }

    @Attribute() scrollAction = new EventEmitter<[number, number]>();

    language: AgentWebCodeLanguage = 'text';
    ready = false;

    private contentValue = '';
    private pathValue = '';
    private view?: EditorView;
    private runtime?: CodeMirrorRuntime;
    private languageCompartment?: any;
    private languageExtension?: Extension;
    private currentLanguage: AgentWebCodeLanguage = 'text';
    private pendingScrollTop?: number;
    private pathGeneration = 0;
    private destroyed = false;
    private scrollGeneration = 0;
    private scrollListener?: () => void;

    onAfterViewInit(): void {
        void this.initialize();
    }

    onDestroy(): void {
        this.destroyed = true;
        this.ready = false;
        if (this.view && this.scrollListener) {
            this.view.scrollDOM.removeEventListener('scroll', this.scrollListener);
        }
        this.scrollListener = undefined;
        if (this.view) {
            this.view.destroy();
            this.view = undefined;
        }
        this.runtime = undefined;
        this.languageCompartment = undefined;
    }

    /** Forwarded scroll offset so workspace files can restore per-file scroll. */
    get scrollTop(): number {
        return this.view?.scrollDOM?.scrollTop ?? this.pendingScrollTop ?? 0;
    }
    set scrollTop(value: number) {
        const top = Math.max(0, Number(value) || 0);
        if (this.view?.scrollDOM) {
            this.pendingScrollTop = undefined;
            this.view.scrollDOM.scrollTop = top;
        } else {
            this.pendingScrollTop = top;
        }
    }

    /** Wait for the lazy CodeMirror view, then scroll to a 1-based line. */
    scrollToLineWhenReady(line: number): void {
        const target = Number(line) || 0;
        if (target <= 0) return;
        const generation = ++this.scrollGeneration;
        let attempts = 0;
        const request = (globalThis as { requestAnimationFrame?: (cb: () => void) => number }).requestAnimationFrame;
        const attempt = (): void => {
            if (this.destroyed || generation !== this.scrollGeneration) return;
            if (this.ready && this.view) {
                this.scrollToLine(target);
                return;
            }
            if (typeof request === 'function' && attempts++ < 60) {
                request(attempt);
                return;
            }
            this.scrollToLine(target);
        };
        Promise.resolve().then(attempt);
    }

    /** Scroll the preview viewport to a 1-based source line. */
    scrollToLine(line: number): void {
        const target = Number(line) || 0;
        const view = this.view;
        const runtime = this.runtime;
        if (target <= 0 || !view || !runtime) return;
        const number = Math.max(1, Math.min(view.state.doc.lines, Math.floor(target)));
        const docLine = view.state.doc.line(number);
        view.dispatch({
            effects: runtime.view.EditorView.scrollIntoView(docLine.from, { y: 'start', yMargin: 48 })
        });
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
        const info = resolveAgentWebCodeLanguage(this.pathValue);
        this.language = info.language;
        let runtime: CodeMirrorRuntime;
        let languageExtension: Extension | undefined;
        try {
            [runtime, languageExtension] = await Promise.all([
                loadCodeMirrorRuntime(),
                loadLanguageExtension(info.language)
            ]);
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
        const latest = resolveAgentWebCodeLanguage(this.pathValue);
        if (latest.language !== info.language) {
            try {
                languageExtension = await loadLanguageExtension(latest.language);
            } catch {
                languageExtension = undefined;
            }
            if (this.destroyed) {
                return;
            }
        }
        this.language = latest.language;
        this.runtime = runtime;
        this.languageExtension = languageExtension;
        this.currentLanguage = latest.language;
        this.mount(runtime, body, languageExtension);
    }

    protected mount(runtime: CodeMirrorRuntime, body: HTMLElement, languageExtension: Extension | undefined): void {
        const { view: viewApi, state: stateApi } = runtime;
        this.languageCompartment = new stateApi.Compartment();
        const state = stateApi.EditorState.create({
            doc: this.contentValue,
            extensions: [
                viewApi.EditorView.editable.of(false),
                stateApi.EditorState.readOnly.of(true),
                viewApi.lineNumbers(),
                viewApi.EditorView.contentAttributes.of({
                    'aria-label': this.pathValue || 'File preview',
                    spellcheck: 'false'
                }),
                this.languageCompartment.of(languageExtension ?? []),
                createHighlight(runtime),
                viewApi.EditorView.updateListener.of((update: ViewUpdate) => {
                    if (this.destroyed) return;
                    if (update.docChanged) {
                        this.contentValue = update.state.doc.toString();
                    }
                })
            ]
        });
        const view = new viewApi.EditorView({ state, parent: body });
        (view as any)[noReact] = true;
        this.view = view;
        this.ready = true;
        if (this.pendingScrollTop !== undefined) {
            view.scrollDOM.scrollTop = this.pendingScrollTop;
            this.pendingScrollTop = undefined;
        }
        this.scrollListener = () => {
            const scroller = view.scrollDOM;
            this.scrollAction.emit([scroller?.scrollTop || 0, scroller?.scrollLeft || 0]);
        };
        view.scrollDOM.addEventListener('scroll', this.scrollListener);
    }

    protected applyContent(): void {
        const view = this.view;
        if (!view || this.destroyed) {
            return;
        }
        if (view.state.doc.toString() === this.contentValue) {
            return;
        }
        view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: this.contentValue }
        });
    }

    protected applyPath(): void {
        const view = this.view;
        if (!view) {
            return;
        }
        if (view.contentDOM) {
            view.contentDOM.setAttribute('aria-label', this.pathValue || 'File preview');
        }
        const info = resolveAgentWebCodeLanguage(this.pathValue);
        this.language = info.language;
        if (info.language === this.currentLanguage) {
            return;
        }
        const generation = ++this.pathGeneration;
        const runtime = this.runtime;
        if (!runtime || !this.languageCompartment) {
            return;
        }
        void loadLanguageExtension(info.language).then(extension => {
            if (this.destroyed || generation !== this.pathGeneration || !this.view) {
                return;
            }
            this.languageExtension = extension;
            this.currentLanguage = info.language;
            this.view.dispatch({
                effects: this.languageCompartment.reconfigure(extension ?? [])
            });
        }).catch(() => {
            if (this.destroyed || generation !== this.pathGeneration || !this.view) {
                return;
            }
            this.currentLanguage = info.language;
        });
    }
}
