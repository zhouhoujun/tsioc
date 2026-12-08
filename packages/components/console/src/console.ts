import { Injectable, isArray, token } from '@tsdi/ioc';
import { XMLParser } from 'fast-xml-parser';
import {
    AnimationClock,
    noReact,
    NodeType,
    RAttr,
    RComment,
    RCssStyleDeclaration,
    RDomTokenList,
    RElement,
    Renderer,
    RendererStyleFlags2,
    RNode,
    RText,
    TemplateCompilerOptions,
    TemplateParser
} from '@tsdi/components';
import { ConsoleAnimationClock } from './animation-clock';
export class ConsoleCssStyleDeclaration implements RCssStyleDeclaration {
    protected styles: Record<string, string> = {};

    constructor(protected onChange?: () => void) {
    }

    setChangeListener(onChange?: () => void): void {
        this.onChange = onChange;
    }

    removeProperty(propertyName: string): string {
        const value = this.styles[propertyName];
        if (Object.prototype.hasOwnProperty.call(this.styles, propertyName)) {
            delete this.styles[propertyName];
            this.onChange?.();
        }
        return value;
    }

    setProperty(propertyName: string, value: string | null): void {
        if (value == null) {
            this.removeProperty(propertyName);
            return;
        }
        if (this.styles[propertyName] === value) {
            return;
        }
        this.styles[propertyName] = value;
        this.onChange?.();
    }

    getProperties(): Record<string, string> {
        return { ...this.styles };
    }

    applyCssText(value: string): void {
        value.split(';')
            .map(item => item.trim())
            .filter(Boolean)
            .forEach(entry => {
                const index = entry.indexOf(':');
                if (index === -1) {
                    return;
                }
                const name = entry.slice(0, index).trim();
                const cssValue = entry.slice(index + 1).trim();
                if (!name) {
                    return;
                }
                this.setProperty(name, cssValue);
            });
    }
}

export class ConsoleDomTokenList implements RDomTokenList {
    protected tokens = new Set<string>();

    add(token: string): void {
        this.tokens.add(token);
    }

    remove(token: string): void {
        this.tokens.delete(token);
    }

    values(): string[] {
        return Array.from(this.tokens.values());
    }

    reset(tokens: string[]): void {
        this.tokens.clear();
        tokens.forEach(token => this.tokens.add(token));
    }
}

/**
 * Monotonic counter bumped by every tree/style change.
 *
 * The terminal renderer uses it to serve whole-frame layout snapshots: a
 * repaint that only changes the scroll offset (or the hover paint) cannot
 * change any layout input, while every real mutation invalidates the
 * snapshot. This is deliberately a global epoch rather than per-node dirty
 * tracking — a reactive update may replace nodes before the frame renders,
 * so only "anything changed since the last frame" is a safe signal.
 */
let consoleMutationVersion = 0;

export function getConsoleMutationVersion(): number {
    return consoleMutationVersion;
}

export class ConsoleNode implements RNode {
    static readonly CHANGE_EVENT = 'console:change';

    protected readonly eventListeners = new Map<string, EventListener[]>();
    readonly attributes = new Map<string, RAttr>();
    ownerDocument: ConsoleDocument | null = null;

    constructor(
        public nodeType: number,
        public parentNode: ConsoleNode | null = null,
        public childNodes: ConsoleNode[] = [],
        public nextSibling: ConsoleNode | null = null
    ) {
    }

    get parentElement(): ConsoleElement | null {
        return this.parentNode instanceof ConsoleElement ? this.parentNode : null;
    }

    protected detachFromParent(node: ConsoleNode): void {
        if (node.parentNode && node.parentNode !== this) {
            node.parentNode.removeChild(node);
        }
    }

    protected adopt(node: ConsoleNode): void {
        node.ownerDocument = this.ownerDocument;
        node.childNodes.forEach(child => node.adopt(child));
    }

    // Detached nodes must not keep ownerDocument, or stale [focused] bindings can steal focus from the live tree.
    protected clearDocument(node: ConsoleNode = this): void {
        node.ownerDocument = null;
        node.childNodes.forEach(child => node.clearDocument(child));
    }

    removeChild(child: ConsoleNode): ConsoleNode {
        const index = this.childNodes.indexOf(child);
        if (index >= 0) {
            this.ownerDocument?.releaseSubtree(child);
            this.childNodes.splice(index, 1);
            child.parentNode = null;
            child.nextSibling = null;
            child.clearDocument();
            this.syncSiblings();
            this.notifyChanged();
        }
        return child;
    }

    replaceChild(node: ConsoleNode, child: ConsoleNode): ConsoleNode {
        const index = this.childNodes.indexOf(child);
        if (index >= 0) {
            this.ownerDocument?.releaseSubtree(child);
            this.detachFromParent(node);
            node.parentNode = this;
            this.adopt(node);
            this.childNodes[index] = node;
            child.parentNode = null;
            child.nextSibling = null;
            child.clearDocument();
            this.syncSiblings();
            this.notifyChanged();
        }
        return child;
    }

    insertBefore(newChild: ConsoleNode, refChild: ConsoleNode | null): void {
        this.detachFromParent(newChild);
        newChild.parentNode = this;
        this.adopt(newChild);
        if (!refChild) {
            this.childNodes.push(newChild);
        } else {
            const index = this.childNodes.indexOf(refChild);
            if (index >= 0) {
                this.childNodes.splice(index, 0, newChild);
            } else {
                this.childNodes.push(newChild);
            }
        }
        this.syncSiblings();
        this.notifyChanged();
    }

    appendChild(newChild: ConsoleNode): ConsoleNode {
        this.detachFromParent(newChild);
        newChild.parentNode = this;
        this.adopt(newChild);
        this.childNodes.push(newChild);
        this.syncSiblings();
        this.notifyChanged();
        return newChild;
    }

    querySelector(selector: string): ConsoleNode | null {
        return this.querySelectorAll(selector)?.[0] || null;
    }

    querySelectorAll(selector: string): ConsoleNode[] | null {
        const results: ConsoleNode[] = [];
        const walk = (node: ConsoleNode) => {
            if (node instanceof ConsoleElement && node.matches(selector)) {
                results.push(node);
            }
            node.childNodes.forEach(child => walk(child));
        };
        walk(this);
        return results.length ? results : null;
    }

    matches(selector: string): boolean {
        return String(selector || '')
            .split(',')
            .map(item => item.trim())
            .filter(Boolean)
            .some(matcher => matchesConsoleSelector(this as any, matcher));
    }

    addEventListener(type: string, listener: EventListener): void {
        const listeners = this.eventListeners.get(type) || [];
        listeners.push(listener);
        this.eventListeners.set(type, listeners);
    }

    hasEventListener(type: string): boolean {
        return !!this.eventListeners.get(type)?.length;
    }

    dispatchEvent(event: Event): boolean {
        const listeners = this.eventListeners.get(event.type);
        if (!listeners?.length) {
            return false;
        }
        listeners.slice().forEach(listener => listener.call(this, event));
        return true;
    }

    removeEventListener(type: string, listener?: EventListener): void {
        if (!listener) {
            this.eventListeners.delete(type);
            return;
        }
        const listeners = this.eventListeners.get(type);
        const index = listeners?.lastIndexOf(listener) ?? -1;
        if (listeners && index >= 0) {
            listeners.splice(index, 1);
            if (!listeners.length) {
                this.eventListeners.delete(type);
            }
        }
    }

    protected syncSiblings(): void {
        this.childNodes.forEach((child, index) => {
            child.parentNode = this;
            child.nextSibling = this.childNodes[index + 1] || null;
        });
    }

    protected notifyChanged(origin?: ConsoleNode): void {
        consoleMutationVersion += 1;
        const source = origin ?? this;
        this.dispatchEvent({ type: ConsoleNode.CHANGE_EVENT, target: source } as unknown as Event);
        this.parentNode?.notifyChanged(source);
    }
}


export class ConsoleDocument {
    protected active?: ConsoleElement;

    get activeElement(): ConsoleElement | null {
        return this.active || null;
    }

    focus(element: ConsoleElement): void {
        if (this.active === element) return;
        const previous = this.active;
        this.active = element;
        previous?.dispatchEvent({ type: 'blur', target: previous } as unknown as Event);
        previous?.notifyFocusChanged();
        element.dispatchEvent({ type: 'focus', target: element } as unknown as Event);
        element.notifyFocusChanged();
    }

    blur(element: ConsoleElement): void {
        if (this.active !== element) return;
        this.active = undefined;
        element.dispatchEvent({ type: 'blur', target: element } as unknown as Event);
        element.notifyFocusChanged();
    }

    releaseSubtree(root: ConsoleNode): void {
        let current: ConsoleNode | null = this.active || null;
        while (current) {
            if (current === root) {
                this.active?.blur();
                return;
            }
            current = current.parentNode;
        }
    }
}

export class ConsoleText extends ConsoleNode implements RText {
    protected value = '';

    constructor(textContent: string) {
        super(NodeType.Text);
        this.value = textContent;
    }

    get textContent(): string {
        return this.value;
    }

    set textContent(value: string) {
        const next = String(value ?? '');
        if (this.value === next) {
            return;
        }
        this.value = next;
        this.notifyChanged();
    }
}

export class ConsoleComment extends ConsoleNode implements RComment {
    protected value = '';

    constructor(textContent: string) {
        super(NodeType.Comment);
        this.value = textContent;
    }

    get textContent(): string {
        return this.value;
    }

    set textContent(value: string) {
        const next = String(value ?? '');
        if (this.value === next) {
            return;
        }
        this.value = next;
        this.notifyChanged();
    }
}

export type ConsoleElementAttributeValue = string | number | boolean | null | undefined;

export function queryConsoleNode(root: RNode | RNode[] | null | undefined, selector: string): ConsoleNode | null {
    const nodes = isArray(root) ? root : (root ? [root] : []);
    for (const node of nodes) {
        const result = (node as ConsoleNode)?.querySelector?.(selector);
        if (result) {
            return result;
        }
    }
    return null;
}

export function queryConsoleNodes(root: RNode | RNode[] | null | undefined, selector: string): ConsoleNode[] {
    const nodes = isArray(root) ? root : (root ? [root] : []);
    const results: ConsoleNode[] = [];
    nodes.forEach(node => {
        const found = (node as ConsoleNode)?.querySelectorAll?.(selector);
        if (found?.length) {
            results.push(...found);
        }
    });
    return results;
}

export function syncConsoleElementAttributes(
    root: RNode | RNode[] | null | undefined,
    selector: string,
    attributes: Record<string, ConsoleElementAttributeValue>
): ConsoleElement | null {
    const element = queryConsoleNode(root, selector) as ConsoleElement | null;
    if (!element?.setAttribute) {
        return null;
    }
    Object.entries(attributes).forEach(([name, value]) => {
        if (value == null) {
            element.removeAttribute?.(name);
            return;
        }
        element.setAttribute(name, String(value));
    });
    return element;
}

export function syncConsoleElementsAttributes(
    root: RNode | RNode[] | null | undefined,
    selector: string,
    attributes: Record<string, ConsoleElementAttributeValue>
): ConsoleElement[] {
    const elements = queryConsoleNodes(root, selector).filter((node): node is ConsoleElement => !!(node as ConsoleElement)?.setAttribute);
    elements.forEach(element => {
        Object.entries(attributes).forEach(([name, value]) => {
            if (value == null) {
                element.removeAttribute?.(name);
                return;
            }
            element.setAttribute(name, String(value));
        });
    });
    return elements;
}

export class ConsoleElement extends ConsoleNode implements RElement {
    firstChild: RNode | null = null;
    style: RCssStyleDeclaration = new ConsoleCssStyleDeclaration(() => this.notifyChanged());
    classList = new ConsoleDomTokenList();

    constructor(
        readonly tagName: string,
        readonly className: string = '',
        nodeType: number = NodeType.Element,
        parentNode: ConsoleNode | null = null,
        childNodes: ConsoleNode[] = [],
        nextSibling: ConsoleNode | null = null
    ) {
        super(nodeType, parentNode, childNodes, nextSibling);
        if (className) {
            className.split(/\s+/).filter(Boolean).forEach(token => this.classList.add(token));
        }
    }

    get textContent(): string | null {
        const text = this.childNodes.map(child => {
            if (child instanceof ConsoleText || child instanceof ConsoleComment) {
                return child.textContent;
            }
            if (child instanceof ConsoleElement) {
                return child.textContent || '';
            }
            return '';
        }).join('');
        return text || null;
    }

    get focused(): boolean {
        return this.ownerDocument?.activeElement === this;
    }

    get focusable(): boolean {
        const explicit = this.getAttribute('focusable');
        if (explicit != null) return explicit.toLowerCase() !== 'false';
        return ['input', 'textarea', 'select', 'button'].includes(this.tagName.toLowerCase());
    }

    focus(): void {
        if (this.focusable) this.ownerDocument?.focus(this);
    }

    blur(): void {
        this.ownerDocument?.blur(this);
    }

    notifyFocusChanged(): void {
        // Focus is an interaction target, not a template attribute mutation.
        // Emitting a tree change here would re-run [focused] bindings, which
        // can synchronously request focus again and create a render loop.
    }

    hasAttribute(name: string): boolean {
        return this.resolveAttribute(name) != null;
    }

    getAttribute(name: string): string | null {
        return this.resolveAttribute(name)?.value ?? null;
    }

    protected resolveAttribute(name: string): RAttr | undefined {
        const direct = this.attributes.get(name);
        if (direct) {
            return direct;
        }
        const lowered = name.toLowerCase();
        if (lowered !== name) {
            const lower = this.attributes.get(lowered);
            if (lower) {
                return lower;
            }
        }
        for (const [key, attr] of this.attributes.entries()) {
            if (key.toLowerCase() === lowered) {
                return attr;
            }
        }
        return undefined;
    }

    setAttribute(name: string, value: string): void {
        const next = String(value ?? '');
        const previous = this.attributes.get(name)?.value;
        this.attributes.set(name, { name, value: next });
        if (name === 'class') {
            this.classList.reset(next.split(/\s+/).filter(Boolean));
        } else if (name === 'style') {
            const styles = new ConsoleCssStyleDeclaration();
            styles.applyCssText(next);
            styles.setChangeListener(() => this.notifyChanged());
            this.style = styles;
        }
        if (previous !== next) {
            this.notifyChanged();
        }
    }

    removeAttribute(name: string): void {
        const hadAttribute = this.attributes.delete(name);
        if (name === 'class') {
            this.classList.reset([]);
        } else if (name === 'style') {
            this.style = new ConsoleCssStyleDeclaration(() => this.notifyChanged());
        }
        if (hadAttribute) {
            this.notifyChanged();
        }
    }

    hasAttributeNS(namespace: string, localName: string): boolean {
        return this.attributes.has(`${localName}:${namespace}`);
    }

    getAttributeNS(namespace: string | null, localName: string): string | null {
        return this.attributes.get(`${localName}:${namespace}`)?.value ?? null;
    }

    setAttributeNS(namespace: string, name: string, value: string): void {
        const key = `${name}:${namespace}`;
        const next = String(value ?? '');
        const previous = this.attributes.get(key)?.value;
        this.attributes.set(key, { name, namespace, value: next });
        if (previous !== next) {
            this.notifyChanged();
        }
    }

    removeAttributeNS(namespace: string, localName: string): void {
        if (this.attributes.delete(`${localName}:${namespace}`)) {
            this.notifyChanged();
        }
    }

    setProperty(name: string, value: any): void {
        const next = String(value ?? '');
        const previous = this.attributes.get(name)?.value;
        this.attributes.set(name, { name, value: next });
        if (previous !== next) {
            this.notifyChanged();
        }
    }
}

function matchesConsoleSelector(node: ConsoleElement, matcher: string): boolean {
    const tokens = matcher
        .replace(/\s*>\s*/g, ' > ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (!tokens.length) {
        return false;
    }

    let current: ConsoleElement = node;
    let position = tokens.length - 1;
    if (!matchesConsoleCompound(current, tokens[position])) {
        return false;
    }
    position -= 1;

    while (position >= 0) {
        if (tokens[position] === '>') {
            position -= 1;
            if (position < 0) {
                return false;
            }
            const parent = current.parentNode;
            if (!(parent instanceof ConsoleElement) || !matchesConsoleCompound(parent, tokens[position])) {
                return false;
            }
            current = parent;
            position -= 1;
            continue;
        }

        let ancestor: any = current.parentNode;
        let found = false;
        while (ancestor) {
            if (ancestor instanceof ConsoleElement && matchesConsoleCompound(ancestor, tokens[position])) {
                current = ancestor;
                found = true;
                break;
            }
            ancestor = ancestor.parentNode;
        }
        if (!found) {
            return false;
        }
        position -= 1;
    }
    return true;
}

function matchesConsoleCompound(node: ConsoleElement, matcher: string): boolean {
    let rest = matcher;
    let matched = false;
    const tag = /^[a-zA-Z][\w-]*/.exec(rest)?.[0];
    if (tag) {
        if (String(node.tagName).toLowerCase() !== tag.toLowerCase()) {
            return false;
        }
        matched = true;
        rest = rest.slice(tag.length);
    }
    while (rest.length) {
        if (rest.startsWith('.')) {
            const name = /^\.([\w-]+)/.exec(rest)?.[1];
            if (!name || !node.classList.values().includes(name)) {
                return false;
            }
            matched = true;
            rest = rest.slice(name.length + 1);
            continue;
        }
        if (rest.startsWith('[')) {
            const end = rest.indexOf(']');
            if (end < 0) {
                return false;
            }
            const body = rest.slice(1, end).trim();
            const eq = body.indexOf('=');
            if (eq >= 0) {
                const name = body.slice(0, eq).trim();
                const value = body.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
                if (node.getAttribute(name) !== value) {
                    return false;
                }
            } else if (!body || !node.hasAttribute(body)) {
                return false;
            }
            matched = true;
            rest = rest.slice(end + 1);
            continue;
        }
        return false;
    }
    return matched;
}

@Injectable()
export class ConsoleRenderer implements Renderer {
    [noReact] = true;
    readonly document = new ConsoleDocument();

    destroyNode?: ((node: RNode) => void) | null;

    createComment(value: string): ConsoleComment {
        return new ConsoleComment(value);
    }

    createElement(name: string, namespace?: string | null): ConsoleElement {
        const element = namespace ? new ConsoleElement(`${namespace}:${name}`) : new ConsoleElement(name);
        element.ownerDocument = this.document;
        return element;
    }

    createText(value: string): ConsoleText {
        return new ConsoleText(value);
    }

    appendChild(parent: ConsoleNode, newChild: ConsoleNode): void {
        parent.appendChild(newChild);
        if (parent instanceof ConsoleElement) {
            parent.firstChild = parent.childNodes[0] || null;
        }
    }

    insertBefore(parent: ConsoleNode, newChild: ConsoleNode, refChild: ConsoleNode | null): void {
        parent.insertBefore(newChild, refChild);
        if (parent instanceof ConsoleElement) {
            parent.firstChild = parent.childNodes[0] || null;
        }
    }

    removeChild(parent: ConsoleNode | null, oldChild: ConsoleNode): void {
        if (!parent) {
            return;
        }
        parent.removeChild(oldChild);
        if (parent instanceof ConsoleElement) {
            parent.firstChild = parent.childNodes[0] || null;
        }
    }

    querySelector(el: RNode | RNode[], selector: string): RNode | null {
        const nodes = isArray(el) ? el : [el];
        for (const node of nodes) {
            const result = (node as ConsoleNode).querySelector(selector);
            if (result) {
                return result;
            }
        }
        return null;
    }

    querySelectorAll(el: RNode | RNode[], selector: string): RNode[] | null {
        const nodes = isArray(el) ? el : [el];
        const results: RNode[] = [];
        nodes.forEach(node => {
            const found = (node as ConsoleNode).querySelectorAll(selector);
            if (found?.length) {
                results.push(...found);
            }
        });
        return results.length ? results : null;
    }

    parentNode(node: RNode): RNode | null {
        return (node as ConsoleNode).parentNode;
    }

    nextSibling(node: RNode): RNode | null {
        return (node as ConsoleNode).nextSibling || null;
    }

    setAttribute(el: RNode, name: string, value: string, namespace?: string | null): void {
        const node = el as ConsoleElement;
        if (namespace) {
            node.setAttributeNS(namespace, name, value);
            return;
        }
        node.setAttribute(name, value);
    }

    removeAttribute(el: RNode, name: string, namespace?: string | null): void {
        const node = el as ConsoleElement;
        if (namespace) {
            node.removeAttributeNS(namespace, name);
            return;
        }
        node.removeAttribute(name);
    }

    matchesSelector(node: RNode, selector: string): boolean {
    return node instanceof ConsoleElement ? node.matches(selector) : false;
  }

  getAttributes(el: RNode): RAttr[] {
        return Array.from((el as ConsoleElement).attributes.values());
    }

    addClass(el: RElement, name: string): void {
        (el as ConsoleElement).classList.add(name);
    }

    removeClass(el: RElement, name: string): void {
        (el as ConsoleElement).classList.remove(name);
    }

    setStyle(el: RElement, style: string, value: any): void {
        (el as ConsoleElement).style.setProperty(style, String(value ?? ''));
    }

    removeStyle(el: RElement, style: string, flags?: RendererStyleFlags2): void {
        void flags;
        (el as ConsoleElement).style.removeProperty(style);
    }

    setProperty(el: RElement, name: string, value: any): void {
        (el as ConsoleElement).setProperty(name, value);
    }

    setValue(node: RText | RComment, value: string): void {
        (node as ConsoleText | ConsoleComment).textContent = value;
    }

    click(node: RNode): void {
        (node as ConsoleNode).dispatchEvent({ type: 'click', target: node } as unknown as Event);
    }

    renderToLines(node: RNode | RNode[]): string[] {
        const nodes = isArray(node) ? node : [node];
        const lines: string[] = [];
        const collectText = (current: ConsoleNode, nested = false): string => {
            if (current instanceof ConsoleText || current instanceof ConsoleComment) {
                return current.textContent;
            }
            if (current instanceof ConsoleElement) {
                const text = current.childNodes.map(child => collectText(child, true)).join('');
                return nested ? text : text.trim();
            }
            return '';
        };
        const pushLine = (value: string) => {
            const line = value.trimEnd();
            if (line) {
                lines.push(line);
            }
        };
        const walk = (current: RNode) => {
            if (current instanceof ConsoleText) {
                pushLine(current.textContent);
                return;
            }
            if (current instanceof ConsoleComment) {
                return;
            }
            const element = current as ConsoleElement;
            const tag = (element.tagName || '').toLowerCase();
            switch (tag) {
                case 'h1':
                case 'h2':
                case 'h3':
                case 'h4':
                case 'p':
                case 'button':
                case 'label':
                case 'span':
                case 'li':
                case 'a': {
                    pushLine(collectText(element));
                    return;
                }
                case 'input': {
                    pushLine(element.getAttribute('value') || collectText(element));
                    return;
                }
                case 'textarea': {
                    const value = element.getAttribute('value') || collectText(element);
                    String(value || '')
                        .split('\n')
                        .forEach(line => pushLine(line));
                    return;
                }
                case 'br':
                    lines.push('');
                    return;
                default:
                    element.childNodes.forEach(child => walk(child));
                    return;
            }
        };
        nodes.forEach(nodeItem => walk(nodeItem));
        return lines.filter((line, index, items) => index === 0 || line || items[index - 1]);
    }
}

@Injectable()
export class ConsoleTemplateParser implements TemplateParser {
    [noReact] = true;
    protected readonly parser = new XMLParser({
        preserveOrder: true,
        ignoreAttributes: false,
        attributeNamePrefix: '',
        textNodeName: '#text',
        commentPropName: '#comment',
        trimValues: false,
        parseTagValue: false,
        parseAttributeValue: false,
        allowBooleanAttributes: true,
        htmlEntities: true
    });

    constructor(private renderer: ConsoleRenderer) {
    }

    parse(template: string): RNode[] {
        const normalized = this.normalizeVoidElements(template.trim());
        const parsed = this.parser.parse(`<console-root>${normalized}</console-root>`) as Array<Record<string, unknown>>;
        const root = parsed.find(entry => Object.prototype.hasOwnProperty.call(entry, 'console-root'));
        const children = root?.['console-root'];
        return Array.isArray(children)
            ? children.map(entry => this.convertParsedNode(entry as Record<string, unknown>)).filter((node): node is ConsoleNode => !!node)
            : [];
    }

    protected normalizeVoidElements(template: string): string {
        const names = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
        let result = '';
        let cursor = 0;
        while (cursor < template.length) {
            const start = template.indexOf('<', cursor);
            if (start < 0) {
                result += template.slice(cursor);
                break;
            }
            result += template.slice(cursor, start);
            const nameMatch = template.slice(start).match(/^<\s*(\/?)\s*([a-zA-Z][\w:-]*)/);
            if (!nameMatch || !names.has(nameMatch[2].toLowerCase())) {
                result += '<';
                cursor = start + 1;
                continue;
            }
            let quote = '';
            let end = start + nameMatch[0].length;
            for (; end < template.length; end++) {
                const char = template[end];
                if (quote) {
                    if (char === quote) {
                        quote = '';
                    }
                } else if (char === '"' || char === "'") {
                    quote = char;
                } else if (char === '>') {
                    break;
                }
            }
            if (end >= template.length) {
                result += template.slice(start);
                break;
            }
            if (nameMatch[1]) {
                cursor = end + 1;
                continue;
            }
            const tag = template.slice(start, end);
            result += /\/\s*$/.test(tag) ? `${tag}>` : `${tag}/>`;
            cursor = end + 1;
        }
        return result;
    }

    protected convertParsedNode(node: Record<string, unknown>): ConsoleNode | null {
        if (Object.prototype.hasOwnProperty.call(node, '#text')) {
            const value = String(node['#text'] ?? '');
            return value.trim() ? this.renderer.createText(value) as ConsoleText : null;
        }
        if (Object.prototype.hasOwnProperty.call(node, '#comment')) {
            const content = node['#comment'];
            const value = Array.isArray(content) && content.length
                ? String((content[0] as Record<string, unknown>)['#text'] ?? '')
                : '';
            return this.renderer.createComment(value) as ConsoleComment;
        }
        const tagName = Object.keys(node).find(key => key !== ':@');
        if (!tagName) {
            return null;
        }
        const element = this.renderer.createElement(tagName.toLowerCase()) as ConsoleElement;
        const attributes = node[':@'];
        if (attributes && typeof attributes === 'object') {
            Object.entries(attributes as Record<string, unknown>).forEach(([name, value]) => {
                this.renderer.setAttribute(element, name, value === true ? '' : String(value ?? ''));
            });
        }
        const children = node[tagName];
        if (Array.isArray(children)) {
            children.forEach(child => {
                const converted = this.convertParsedNode(child as Record<string, unknown>);
                if (converted) {
                    this.renderer.appendChild(element, converted);
                }
            });
        }
        return element;
    }
}

export const CONSOLE_TEMPLATE = token<TemplateCompilerOptions>('CONSOLE_TEMPLATE');

export const DEFAULT_CONSOLE_TEMPLATE_OPTIONS = {
    delimiters: ['{{', '}}']
} as TemplateCompilerOptions;

export function provideConsoleTemplateDefaults(options: TemplateCompilerOptions) {
    return [
        ConsoleAnimationClock,
        { provide: AnimationClock, useExisting: ConsoleAnimationClock },
        { provide: CONSOLE_TEMPLATE, useValue: options }
    ];
}
