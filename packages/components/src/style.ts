/**
 * Compile component-scoped SCSS-like style declarations into plain CSS.
 *
 * The framework supports a compact, dependency-free SCSS subset: block/line
 * comments, top-level `$variables`, and nested selectors (including `&`).
 * `@media` / `@supports` blocks are flattened with their parent selector;
 * `@keyframes` and `@font-face` bodies are preserved verbatim.
 */
export function compileComponentScss(source: string): string {
    if (!source || typeof source !== 'string') {
        return '';
    }
    let css = stripStyleComments(source);
    css = resolveStyleVariables(css);
    const output = flattenStyleBlock(css, []);
    const trimmed = output.trim();
    return trimmed ? trimmed + '\n' : '';
}

function stripStyleComments(input: string): string {
    return input
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function resolveStyleVariables(input: string): string {
    const variables = new Map<string, string>();
    let css = input.replace(/\$([\w-]+)\s*:\s*([^;{}]+);/g, (_match, name: string, value: string) => {
        variables.set(name, value.trim());
        return '';
    });
    if (!variables.size) {
        return css;
    }
    for (let pass = 0; pass < 8; pass++) {
        let changed = false;
        for (const [name, value] of Array.from(variables.entries())) {
            const next = value.replace(/\$([\w-]+)/g, (match, ref: string) => {
                if (ref === name || !variables.has(ref)) return match;
                changed = true;
                return variables.get(ref)!;
            });
            if (next !== value) variables.set(name, next);
        }
        css = css.replace(/\$([\w-]+)/g, (match, name: string) => {
            if (!variables.has(name)) return match;
            changed = true;
            return variables.get(name)!;
        });
        if (!changed) break;
    }
    return css;
}

function splitTopLevel(text: string, separator: string): string[] {
    const parts: string[] = [];
    let current = '';
    let quote = '';
    let paren = 0;
    let bracket = 0;
    for (let index = 0; index < text.length; index++) {
        const ch = text[index];
        if (quote) {
            current += ch;
            if (ch === '\\') {
                index++;
                if (index < text.length) current += text[index];
            } else if (ch === quote) {
                quote = '';
            }
            continue;
        }
        if (ch === '"' || ch === "'") {
            quote = ch;
            current += ch;
            continue;
        }
        if (ch === '(') paren++;
        else if (ch === ')') paren = Math.max(0, paren - 1);
        else if (ch === '[') bracket++;
        else if (ch === ']') bracket = Math.max(0, bracket - 1);
        if (ch === separator && paren === 0 && bracket === 0) {
            if (current.trim()) parts.push(current.trim());
            current = '';
            continue;
        }
        current += ch;
    }
    if (current.trim()) parts.push(current.trim());
    return parts;
}

function combineStyleSelectors(parents: string[], children: string[]): string[] {
    if (!parents.length) {
        return children;
    }
    const combined: string[] = [];
    for (const parent of parents) {
        for (const child of children) {
            combined.push(child.includes('&') ? child.replace(/&/g, parent) : parent + ' ' + child);
        }
    }
    return combined;
}

function flattenStyleBlock(content: string, parents: string[]): string {
    let output = '';
    let declarations: string[] = [];
    const flushDeclarations = () => {
        if (declarations.length && parents.length) {
            output += parents.join(', ') + ' {\n' + declarations.map(line => '  ' + line).join('\n') + '\n}\n';
        }
        declarations = [];
    };
    let index = 0;
    while (index < content.length) {
        while (index < content.length && /\s/.test(content[index])) index++;
        if (index >= content.length) break;
        const start = index;
        let delimiter = '';
        let quote = '';
        let paren = 0;
        while (index < content.length) {
            const ch = content[index];
            if (quote) {
                if (ch === '\\') { index += 2; continue; }
                if (ch === quote) quote = '';
                index++;
                continue;
            }
            if (ch === '"' || ch === "'") { quote = ch; index++; continue; }
            if (ch === '(') { paren++; index++; continue; }
            if (ch === ')') { paren = Math.max(0, paren - 1); index++; continue; }
            if (paren === 0 && (ch === '{' || ch === ';' || ch === '}')) {
                delimiter = ch;
                break;
            }
            index++;
        }
        const prelude = content.slice(start, index).trim();
        if (!delimiter) break;
        if (delimiter === '}') { index++; continue; }
        if (delimiter === ';') {
            if (prelude) declarations.push(prelude.endsWith(';') ? prelude : prelude + ';');
            index++;
            continue;
        }
        // '{': find the matching closing brace.
        const bodyStart = index + 1;
        let depth = 1;
        index = bodyStart;
        let bodyQuote = '';
        let bodyParen = 0;
        while (index < content.length && depth > 0) {
            const ch = content[index];
            if (bodyQuote) {
                if (ch === '\\') { index += 2; continue; }
                if (ch === bodyQuote) bodyQuote = '';
                index++;
                continue;
            }
            if (ch === '"' || ch === "'") { bodyQuote = ch; index++; continue; }
            if (ch === '(') { bodyParen++; index++; continue; }
            if (ch === ')') { bodyParen = Math.max(0, bodyParen - 1); index++; continue; }
            if (bodyParen === 0) {
                if (ch === '{') depth++;
                else if (ch === '}') depth--;
            }
            index++;
        }
        const body = content.slice(bodyStart, Math.max(bodyStart, index - 1));
        if (!prelude) continue;
        if (prelude.startsWith('@')) {
            flushDeclarations();
            if (/^@(?:-\w+-)?keyframes\b|^@font-face\b/i.test(prelude)) {
                output += prelude + ' {' + body + '}\n';
            } else if (/^@(?:media|supports|container|layer|document)\b/i.test(prelude)) {
                const inner = flattenStyleBlock(body, parents);
                if (inner.trim()) {
                    output += prelude + ' {\n' + inner.replace(/^/gm, '  ').trimEnd() + '\n}\n';
                }
            } else {
                output += prelude + ' {' + body + '}\n';
            }
            continue;
        }
        const selectors = combineStyleSelectors(parents, splitTopLevel(prelude, ','));
        flushDeclarations();
        output += flattenStyleBlock(body, selectors);
    }
    flushDeclarations();
    return output;
}
