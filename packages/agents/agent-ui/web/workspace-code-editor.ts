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

/** Language id used for the status label and lazy grammar lookup. */
export type AgentWebCodeLanguage =
    | 'typescript' | 'javascript' | 'json' | 'css' | 'html' | 'xml'
    | 'markdown' | 'shell' | 'python' | 'text';

export interface AgentWebCodeLanguageInfo {
    language: AgentWebCodeLanguage;
    /** Human-readable label shown in the editor status bar. */
    label: string;
}

const LANGUAGE_BY_EXTENSION: Record<string, AgentWebCodeLanguage> = {
    ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
    js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
    json: 'json', jsonc: 'json',
    css: 'css', scss: 'css', less: 'css',
    html: 'html', htm: 'html', vue: 'html', svelte: 'html',
    xml: 'xml', svg: 'xml',
    md: 'markdown', markdown: 'markdown', mdx: 'markdown',
    sh: 'shell', bash: 'shell', zsh: 'shell', shell: 'shell',
    py: 'python'
};

const LANGUAGE_LABELS: Record<AgentWebCodeLanguage, string> = {
    typescript: 'TypeScript',
    javascript: 'JavaScript',
    json: 'JSON',
    css: 'CSS',
    html: 'HTML',
    xml: 'XML',
    markdown: 'Markdown',
    shell: 'Shell',
    python: 'Python',
    text: 'Plain text'
};

/** Infer the editor language from a file path; unknown files stay plain text. */
export function resolveAgentWebCodeLanguage(path: string): AgentWebCodeLanguageInfo {
    const base = String(path || '').split(/[\\/]/).pop() || '';
    const dot = base.lastIndexOf('.');
    const extension = dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
    const language = LANGUAGE_BY_EXTENSION[extension] || 'text';
    return { language, label: LANGUAGE_LABELS[language] };
}

export async function loadLanguageExtension(language: AgentWebCodeLanguage): Promise<Extension | undefined> {
    switch (language) {
        case 'typescript':
        case 'javascript': {
            const module = await import('@codemirror/lang-javascript');
            return module.javascript({
                typescript: language === 'typescript',
                jsx: language === 'typescript' || language === 'javascript'
            });
        }
        case 'json': {
            const module = await import('@codemirror/lang-json');
            return module.json();
        }
        case 'css': {
            const module = await import('@codemirror/lang-css');
            return module.css();
        }
        case 'html': {
            const module = await import('@codemirror/lang-html');
            return module.html();
        }
        case 'xml': {
            const module = await import('@codemirror/lang-xml');
            return module.xml();
        }
        case 'markdown': {
            const module = await import('@codemirror/lang-markdown');
            return module.markdown();
        }
        case 'shell': {
            const [legacy, languageApi] = await Promise.all([
                import('@codemirror/legacy-modes/mode/shell'),
                import('@codemirror/language')
            ]);
            return languageApi.StreamLanguage.define(legacy.shell);
        }
        case 'python': {
            const [legacy, languageApi] = await Promise.all([
                import('@codemirror/legacy-modes/mode/python'),
                import('@codemirror/language')
            ]);
            return languageApi.StreamLanguage.define(legacy.python);
        }
        default:
            return undefined;
    }
}

export interface CodeMirrorRuntime {
    view: typeof import('@codemirror/view');
    state: typeof import('@codemirror/state');
    commands: typeof import('@codemirror/commands');
    language: typeof import('@codemirror/language');
    search: typeof import('@codemirror/search');
    autocomplete: typeof import('@codemirror/autocomplete');
    highlight: typeof import('@lezer/highlight');
}

/**
 * Load the shared CodeMirror 6 runtime. Every module is imported lazily so the
 * editor never joins the initial web console bundle.
 */
export async function loadCodeMirrorRuntime(): Promise<CodeMirrorRuntime> {
    const [view, state, commands, language, search, autocomplete, highlight] = await Promise.all([
        import('@codemirror/view'),
        import('@codemirror/state'),
        import('@codemirror/commands'),
        import('@codemirror/language'),
        import('@codemirror/search'),
        import('@codemirror/autocomplete'),
        import('@lezer/highlight')
    ]);
    return { view, state, commands, language, search, autocomplete, highlight };
}

export function createHighlight(runtime: CodeMirrorRuntime): Extension {
    const { syntaxHighlighting, HighlightStyle } = runtime.language;
    const { tags } = runtime.highlight;
    return syntaxHighlighting(HighlightStyle.define([
        { tag: tags.keyword, class: 'agent-web-code-keyword' },
        { tag: [tags.name, tags.variableName], class: 'agent-web-code-variable' },
        { tag: [tags.propertyName, tags.attributeName], class: 'agent-web-code-property' },
        { tag: [tags.function(tags.variableName), tags.labelName], class: 'agent-web-code-function' },
        { tag: [tags.typeName, tags.className, tags.namespace], class: 'agent-web-code-type' },
        { tag: [tags.string, tags.special(tags.string)], class: 'agent-web-code-string' },
        { tag: [tags.number, tags.bool, tags.null], class: 'agent-web-code-number' },
        { tag: [tags.comment, tags.lineComment, tags.blockComment], class: 'agent-web-code-comment' },
        { tag: [tags.operator, tags.punctuation, tags.bracket], class: 'agent-web-code-operator' },
        { tag: [tags.meta, tags.annotation], class: 'agent-web-code-meta' },
        { tag: tags.invalid, class: 'agent-web-code-invalid' }
    ]));
}

/**
 * Lazy CodeMirror 6 editor for the browser workspace file drawer.
 *
 * The shared workspace component keeps owning the draft/save/cancel state; this
 * host component only renders the document and reports user edits through
 * `changeAction`. Save/cancel are exposed as keymap bindings and events so the
 * existing keyboard shortcuts keep working.
 */
@Component({
    selector: 'agent-web-code-editor',
    template: `<div class="agent-web-code-editor-body" #body></div>`
})
export class AgentWebCodeEditorComponent implements AfterViewInit, OnDestroy {
    @ViewChild('body', ElementRef) private bodyRef?: ElementRef;

    @Attribute() path = '';
    @Attribute() hint = '';
    @Attribute() saveLabel = '';
    @Attribute() cancelLabel = '';
    @Attribute() get value(): string {
        return this.valueValue;
    }
    set value(next: string) {
        const text = String(next ?? '');
        if (text === this.valueValue) {
            return;
        }
        this.valueValue = text;
        this.applyExternalValue(text);
    }

    @Attribute() changeAction = new EventEmitter<string>();
    @Attribute() saveAction = new EventEmitter<void>();
    @Attribute() cancelAction = new EventEmitter<void>();

    language: AgentWebCodeLanguage = 'text';
    ready = false;

    private valueValue = '';
    private view?: EditorView;
    private status?: HTMLElement;
    private syncing = false;
    private destroyed = false;

    onAfterViewInit(): void {
        void this.initialize();
    }

    onDestroy(): void {
        this.destroyed = true;
        if (this.view) {
            this.view.destroy();
            this.view = undefined;
        }
        this.status = undefined;
    }

    /** External (parent state) value push; ignore values already in the doc. */
    protected applyExternalValue(text: string): void {
        if (!this.view || this.destroyed) {
            return;
        }
        if (this.view.state.doc.toString() === text) {
            return;
        }
        const { anchor, head } = this.view.state.selection.main;
        this.syncing = true;
        try {
            this.view.dispatch({
                changes: { from: 0, to: this.view.state.doc.length, insert: text },
                selection: {
                    anchor: Math.min(anchor, text.length),
                    head: Math.min(head, text.length)
                }
            });
        } finally {
            this.syncing = false;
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
        const info = resolveAgentWebCodeLanguage(this.path);
        this.language = info.language;
        this.status = this.createStatus(root, info, this.hint);
        let runtime: CodeMirrorRuntime;
        let languageExtension: Extension | undefined;
        try {
            [runtime, languageExtension] = await Promise.all([
                loadCodeMirrorRuntime(),
                loadLanguageExtension(info.language)
            ]);
        } catch (error) {
            this.showLoadError(body, error);
            return;
        }
        if (this.destroyed || !body.isConnected) {
            return;
        }
        this.mount(runtime, body, languageExtension);
    }

    protected createStatus(root: HTMLElement, info: AgentWebCodeLanguageInfo, hint: string): HTMLElement {
        const doc = root.ownerDocument;
        let status = root.querySelector('.agent-web-code-editor-status') as HTMLElement | null;
        if (!status) {
            status = doc.createElement('div');
            status.className = 'agent-web-code-editor-status';
            root.appendChild(status);
        }
        (status as any)[noReact] = true;
        status.textContent = '';
        const label = doc.createElement('span');
        label.className = 'agent-web-code-editor-status-label';
        label.textContent = hint ? `${info.label} · ${hint}` : info.label;
        (label as any)[noReact] = true;
        status.appendChild(label);
        if (this.saveLabel || this.cancelLabel) {
            const actions = doc.createElement('span');
            actions.className = 'agent-web-code-editor-status-actions';
            (actions as any)[noReact] = true;
            const action = (text: string, primary: boolean, emit: () => void): void => {
                const button = doc.createElement('button');
                button.type = 'button';
                button.className = `agent-web-code-editor-status-action${primary ? ' is-primary' : ''}`;
                button.textContent = text;
                (button as any)[noReact] = true;
                button.addEventListener('click', emit);
                actions.appendChild(button);
            };
            if (this.cancelLabel) action(this.cancelLabel, false, () => this.cancelAction.emit());
            if (this.saveLabel) action(this.saveLabel, true, () => this.saveAction.emit());
            status.appendChild(actions);
        }
        return status;
    }

    protected showLoadError(body: HTMLElement, error: unknown): void {
        const doc = body.ownerDocument;
        const note = doc.createElement('div');
        note.className = 'agent-web-code-editor-error';
        note.textContent = error instanceof Error ? error.message : String(error);
        (note as any)[noReact] = true;
        body.appendChild(note);
    }

    protected mount(runtime: CodeMirrorRuntime, body: HTMLElement, languageExtension: Extension | undefined): void {
        const { view: viewApi, state: stateApi, commands, language, search, autocomplete } = runtime;
        const initialValue = this.valueValue;
        const extensions: Extension[] = [
            viewApi.lineNumbers(),
            viewApi.highlightActiveLineGutter(),
            viewApi.highlightSpecialChars(),
            commands.history(),
            language.foldGutter(),
            viewApi.drawSelection(),
            viewApi.dropCursor(),
            stateApi.EditorState.allowMultipleSelections.of(true),
            language.indentOnInput(),
            language.bracketMatching(),
            autocomplete.closeBrackets(),
            viewApi.highlightActiveLine(),
            search.search({ top: true }),
            search.highlightSelectionMatches(),
            stateApi.Prec.highest(viewApi.keymap.of([
                ...autocomplete.closeBracketsKeymap,
                ...commands.defaultKeymap,
                ...search.searchKeymap,
                ...commands.historyKeymap,
                ...language.foldKeymap,
                commands.indentWithTab,
                {
                    key: 'Mod-s',
                    preventDefault: true,
                    run: () => {
                        this.saveAction.emit();
                        return true;
                    }
                },
                {
                    key: 'Escape',
                    run: () => {
                        this.cancelAction.emit();
                        return true;
                    }
                }
            ])),
            createHighlight(runtime),
            viewApi.EditorView.updateListener.of((update: ViewUpdate) => {
                if (this.destroyed || this.syncing || !update.docChanged) {
                    return;
                }
                const text = update.state.doc.toString();
                this.valueValue = text;
                this.changeAction.emit(text);
            })
        ];
        if (languageExtension) {
            extensions.push(languageExtension);
        }
        const state = stateApi.EditorState.create({ doc: initialValue, extensions });
        const view = new viewApi.EditorView({ state, parent: body });
        (view as any)[noReact] = true;
        this.view = view;
        this.ready = true;
        view.focus();
    }
}
