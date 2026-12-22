import { Inject, Injectable, isArray, Module, ModuleWithProviders, token, Optional } from '@tsdi/ioc';
import { DOCUMENT, PLATFORM_ID  } from '@tsdi/common';
import {
    TemplateParser, Renderer, RendererStyleFlags2, AbstractTemplateCompiler,
    RComment, RElement, RNode, RText, RAttr,
    AnimationClock, TemplateCompiler, TemplateCompilerOptions, noReact
} from '@tsdi/components';
import { transformBlocks } from '../../src/impl/block';
import { BaseComponentsModule } from '@tsdi/components/ui/common';
import { BrowserAnimationClock } from './animation-clock';

@Injectable()
export class HtmlRenderer implements Renderer {

    private document: Document;

    [noReact] = true;

    destroyNode?: ((node: RNode) => void) | null;

    constructor(
        @Optional() @Inject(DOCUMENT) doc: Object | null,
        @Optional() @Inject(PLATFORM_ID) private platformId: Object | null
    ) {
        if (doc) {
            this.document = doc as Document;
        } else {
            const { JSDOM } = require('jsdom');
            const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
                runScripts: 'dangerously',
                resources: 'usable'
            });
            this.document = dom.window.document;
        }
        this.installStructuralAnchorStyles();
    }

    /**
     * Structural directives (`v-for`/`v-if`/`v-switch`) are anchored on a
     * `<v-container>` element. Embedded views are inserted as its siblings, so
     * the anchor itself must not generate a box; otherwise it consumes a
     * grid/flex slot and shifts the rendered children (dynamic-form fields used
     * to lose their full-width span this way). Keep this in the DOM renderer so
     * no per-element inline styles are needed.
     *
     * `v-show` toggles the shared `.is-hidden` class (the console stylesheet
     * defines it). Author CSS such as `.ui-context-menu { display: flex }`
     * overrides the UA `[hidden]` rule, so the DOM renderer needs the same
     * guarantee or closed menus/popups stay painted.
     */
    /**
     * Install component styles declared on @Component({ styles: [...] }).
     * Component SCSS is compiled by the framework before reaching this hook;
     * each component def owns one style element keyed by its stable id.
     */
    registerStyle(id: string, css: string): void {
        if (!id || !css) {
            return;
        }
        const doc = this.document as Document & {
            head?: { appendChild?(node: any): any };
            createElement?: (name: string) => HTMLElement;
            querySelector?: (selector: string) => Element | null;
        };
        if (!doc?.head || typeof doc.createElement !== 'function') {
            return;
        }
        const selector = `style[data-tsdi-component-style="${id}"]`;
        const existing = doc.querySelector?.(selector) as HTMLStyleElement | null;
        if (existing) {
            if (existing.textContent !== css) {
                existing.textContent = css;
            }
            return;
        }
        const style = doc.createElement('style');
        style.setAttribute('data-tsdi-component-style', id);
        style.textContent = css;
        doc.head.appendChild(style);
    }

    private installStructuralAnchorStyles(): void {
        const doc = this.document as Document & {
            getElementById?: (id: string) => Element | null;
            createElement?: (name: string) => HTMLElement;
        };
        if (!doc?.head || typeof doc.createElement !== 'function') {
            return;
        }
        const id = 'tsdi-structural-container-styles';
        if (doc.getElementById?.(id)) {
            return;
        }
        const style = doc.createElement('style');
        style.setAttribute('id', id);
        style.textContent = 'v-container { display: contents; }\n.is-hidden { display: none !important; }';
        doc.head.appendChild(style);
    }

    createComment(value: string): RComment {
        return this.document.createComment(value) as unknown as RComment;
    }

    createElement(name: string, namespace?: string | null): RElement {
        if (namespace) {
            return this.document.createElementNS(namespace, name) as unknown as RElement;
        }
        return this.document.createElement(name) as unknown as RElement;
    }

    createText(value: string): RText {
        return this.document.createTextNode(value) as unknown as RText;
    }

    appendChild(parent: RNode, newChild: RNode): void {
        (parent as unknown as Element).appendChild(newChild as unknown as Node);
    }

    insertBefore(parent: RNode, newChild: RNode, refChild: RNode | null): void {
        (parent as unknown as Node).insertBefore(newChild as unknown as Node, refChild as unknown as Node);
    }

    removeChild(parent: RNode | null, oldChild: RNode, isHostElement?: boolean): void {
        if (!parent) return;
        try {
            (parent as unknown as Element).removeChild(oldChild as unknown as Node);
        } catch {
            // Child may not be in parent, ignore
        }
    }

    querySelector(node: RNode | RNode[], selector: string): RNode | null {
        const nodes = isArray(node) ? node : [node];
        for (const n of nodes) {
            const el = n as unknown as Element;
            if (this.matchesSelector(n, selector)) {
                return n;
            }
            if (el.querySelector) {
                try {
                    const found = el.querySelector(selector);
                    if (found) return found as unknown as RNode;
                } catch {
                    // Fallback to attribute query for non-standard selectors
                    if (selector.startsWith('[') && selector.endsWith(']')) {
                        const attr = selector.slice(1, -1);
                        const results = this.queryByAttribute(n, attr);
                        return results?.[0] ?? null;
                    }
                }
            }
        }
        return null;
    }

    querySelectorAll(node: RNode | RNode[], selector: string): RNode[] | null {
        const nodes = isArray(node) ? node : [node];
        const results: RNode[] = [];

        for (const n of nodes) {
            const el = n as unknown as Element;
            if (this.matchesSelector(n, selector)) {
                results.push(n);
            }
            if (el.querySelectorAll) {
                try {
                    const found = el.querySelectorAll(selector);
                    results.push(...Array.from(found).map(e => e as unknown as RNode));
                } catch {
                    // Handle multiple selectors like "[v-for],[*for]" first
                    if (selector.includes(',')) {
                        const selectors = selector.split(',').map(s => s.trim());
                        for (const s of selectors) {
                            if (s.startsWith('[') && s.endsWith(']')) {
                                const attrResults = this.queryByAttribute(n, s.slice(1, -1));
                                if (attrResults) results.push(...attrResults);
                            }
                        }
                    } else if (selector.startsWith('[') && selector.endsWith(']')) {
                        // Single attribute selector
                        const attrResults = this.queryByAttribute(n, selector.slice(1, -1));
                        if (attrResults) results.push(...attrResults);
                    }
                }
            }
        }
        return results.length ? results : null;
    }

    queryByAttribute(node: RNode | RNode[], attrName: string, attrValue?: string): RNode[] | null {
        const nodes = isArray(node) ? node : [node];
        const results: RNode[] = [];

        const walk = (n: RNode) => {
            const el = n as unknown as Element;
            if (el.hasAttribute) {
                if (attrValue !== undefined) {
                    if (el.getAttribute(attrName) === attrValue) {
                        results.push(n);
                    }
                } else if (el.hasAttribute(attrName)) {
                    results.push(n);
                }
                if (el.children) {
                    const children = Array.from(el.children);
                    for (const child of children) {
                        walk(child as unknown as RNode);
                    }
                }
            }
        };

        for (const n of nodes) {
            walk(n);
        }
        return results.length ? results : null;
    }

    queryByTagName(node: RNode | RNode[], tagName: string): RNode[] | null {
        const nodes = isArray(node) ? node : [node];
        const results: RNode[] = [];
        const lowerTagName = tagName.toLowerCase();

        const walk = (n: RNode) => {
            const el = n as unknown as Element;
            if (el.tagName) {
                if (el.tagName.toLowerCase() === lowerTagName) {
                    results.push(n);
                }
                if (el.children) {
                    const children = Array.from(el.children);
                    for (const child of children) {
                        walk(child as unknown as RNode);
                    }
                }
            }
        };

        for (const n of nodes) {
            walk(n);
        }
        return results.length ? results : null;
    }

    queryByComponent(node: RNode | RNode[], componentSelector: string): RNode[] | null {
        return this.querySelectorAll(node, componentSelector);
    }

    getAncestors(node: RNode): RNode[] {
        const ancestors: RNode[] = [];
        let parent = (node as unknown as Node).parentNode as unknown as RNode | null;

        while (parent && parent !== (this.document as unknown as RNode)) {
            ancestors.push(parent);
            parent = (parent as unknown as Node).parentNode as unknown as RNode | null;
        }

        return ancestors;
    }

    getDescendants(node: RNode): RNode[] {
        const descendants: RNode[] = [];

        const walk = (n: RNode) => {
            const el = n as unknown as Element;
            if (el.childNodes) {
                const children = Array.from(el.childNodes);
                for (const child of children) {
                    descendants.push(child as unknown as RNode);
                    walk(child as unknown as RNode);
                }
            }
        };

        walk(node);
        return descendants;
    }

    matchesSelector(node: RNode, selector: string): boolean {
        const el = node as unknown as Element;
        if (el.matches) {
            try {
                return el.matches(selector);
            } catch {
                if (selector.includes(',')) {
                    return selector
                        .split(',')
                        .map(item => item.trim())
                        .filter(Boolean)
                        .some(item => this.matchesSelector(node, item));
                }
                if (selector.startsWith('[') && selector.endsWith(']')) {
                    return el.hasAttribute(selector.slice(1, -1));
                }
            }
        }
        return false;
    }

    parentNode(node: RNode): RNode | null {
        return (node as unknown as Node).parentNode as unknown as RNode | null;
    }

    nextSibling(node: RNode): RNode | null {
        return (node as unknown as Node).nextSibling as unknown as RNode | null;
    }

    setAttribute(el: RNode, name: string, value: string, namespace?: string | null): void {
        const element = el as unknown as Element;
        if (typeof name !== 'string' || !name) {
            return;
        }
        if (name.startsWith('@') || name.startsWith(':') || name.startsWith('v-') || name.startsWith('*')) {
            (element as any)[name] = value;
            return;
        }
        if (namespace) {
            element.setAttributeNS(namespace, name, value);
        } else {
            try {
                element.setAttribute(name, value);
            } catch {
                (element as any)[name] = value;
            }
        }
    }

    getAttributes(el: RNode): RAttr[] {
        const element = el as unknown as Element;
        if (!element.attributes) return [];
        const attributes = Array.from(element.attributes).map(attr => ({
            name: attr.name,
            value: attr.value,
            namespace: attr.namespaceURI ?? undefined
        }));
        // Framework attributes (`@event`, `:prop`, `*if`) are not valid DOM
        // attribute names, so `setAttribute` stores them as element
        // properties. Template IR rebuilds go through that path, and a
        // `getAttributes` that only reads the DOM attribute list then hides
        // them from binding generation (compiled templates lost their click
        // handlers once the IR cache was warm). Read them back here so both
        // storage paths look identical to the compiler.
        const withProps = element as unknown as Record<string, unknown>;
        for (const key of Object.keys(withProps)) {
            if (!key.startsWith('@') && !key.startsWith(':') && !key.startsWith('v-') && !key.startsWith('*')) {
                continue;
            }
            if (attributes.some(attr => attr.name === key)) {
                continue;
            }
            attributes.push({ name: key, value: String(withProps[key]), namespace: undefined });
        }
        return attributes;
    }

    removeAttribute(el: RNode, name: string, namespace?: string | null): void {
        const element = el as unknown as Element;
        if (namespace) {
            element.removeAttributeNS(namespace, name);
        } else {
            element.removeAttribute(name);
        }
    }

    addClass(el: RNode, name: string): void {
        (el as unknown as Element).classList.add(name);
    }

    removeClass(el: RNode, name: string): void {
        (el as unknown as Element).classList.remove(name);
    }

    setStyle(el: RNode, style: string, value: any, flags?: RendererStyleFlags2): void {
        const element = el as unknown as HTMLElement;
        element.style.setProperty(style, value);
    }

    removeStyle(el: RNode, style: string, flags?: RendererStyleFlags2): void {
        (el as unknown as HTMLElement).style.removeProperty(style);
    }

    setProperty(el: RNode, name: string, value: any): void {
        // Form controls stringify `undefined`, so a missing bound value used to
        // paint the literal text "undefined" into an empty input/textarea. The
        // console renderer already normalizes nullish values to `''`; mirror it
        // for `value` so DOM and TUI hosts agree on empty form fields.
        if (name === 'value' && value == null) {
            value = '';
        }
        (el as unknown as any)[name] = value;
    }

    setValue(node: RNode, value: string): void {
        (node as unknown as Text | Comment).textContent = value;
    }

    click(node: RNode): void {
        (node as unknown as HTMLElement).click();
    }

}

@Injectable()
export class HtmlTemplateParser implements TemplateParser {
    [noReact] = true;
    readonly preferTemplateIR = true;

    constructor(
        private renderer: HtmlRenderer
    ) { }

    parse(template: string): RNode[] {
        const doc = (this.renderer as any).document as Document;
        const container = doc.createElement('div');
        container.innerHTML = transformBlocks(template).trim();
        // Hand back nodes that are no longer attached to the parser wrapper.
        // Structural directives at the template root must see "no parent" so
        // they install their anchor as the root itself (`processConditionalBinding`),
        // exactly like the virtual renderers and the template-plan path. Leaving
        // the wrapper attached made `renderer.parentNode()` report a fake parent,
        // so the root `v-if`/`v-for` element was compiled with children skipped
        // and rendered empty.
        return Array.from(container.childNodes).map(n => {
            container.removeChild(n);
            return n as unknown as RNode;
        });
    }

}

const htmlDefaultOptions = {
    delimiters: ['{{', '}}'],
} as TemplateCompilerOptions;

export const HTML_COMPILER_OPTIONS = token<TemplateCompilerOptions>('HTML_COMPILER_OPTIONS');

@Injectable()
export class HtmlTemplateCompiler extends AbstractTemplateCompiler {

    constructor(
        readonly renderer: HtmlRenderer,
        readonly parser: HtmlTemplateParser,
        @Inject(HTML_COMPILER_OPTIONS, { defaultValue: htmlDefaultOptions }) protected options: TemplateCompilerOptions) {
        super()
    }
}

@Module({
    imports: [BaseComponentsModule],
    providers: [
        HtmlRenderer,
        HtmlTemplateParser,
        HtmlTemplateCompiler,
        BrowserAnimationClock,
        { provide: AnimationClock, useExisting: BrowserAnimationClock },
        { provide: Renderer, useClass: HtmlRenderer, asDefault: true },
        { provide: TemplateParser, useClass: HtmlTemplateParser, asDefault: true },
        { provide: TemplateCompiler, useClass: HtmlTemplateCompiler, asDefault: true }
    ],
    exports: [BaseComponentsModule]
})
export class HtmlTemplateModule {
    static withOptions(options: TemplateCompilerOptions): ModuleWithProviders<HtmlTemplateModule> {
        return {
            module: HtmlTemplateModule,
            providers: [
                { provide: HTML_COMPILER_OPTIONS, useValue: options }
            ]
        }
    }
}
