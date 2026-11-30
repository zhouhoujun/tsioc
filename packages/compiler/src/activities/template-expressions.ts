import * as ts from 'typescript';
import { TemplateIRNode } from './template-ir';

/**
 * AOT template expression compiler.
 *
 * Templates are evaluated inside reactive bindings, and the runtime fallback
 * compiles expressions with `new Function`. That is incompatible with a strict
 * CSP (`script-src 'self'` without `'unsafe-eval'`). For statically compiled
 * templates we can generate a plain function at build time instead:
 *
 * ```js
 * function (ctx) {
 *     const { state, $event } = ctx;
 *     return state.pick($event);
 * }
 * ```
 *
 * The generated function destructures the identifiers it references from the
 * expression scope and returns the original expression. No `with`, no eval.
 */

const GLOBAL_IDENTIFIERS = new Set([
    'undefined', 'null', 'true', 'false', 'NaN', 'Infinity',
    'Math', 'JSON', 'Date', 'Number', 'String', 'Boolean', 'Array', 'Object',
    'RegExp', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Promise', 'Symbol', 'BigInt',
    'parseInt', 'parseFloat', 'isNaN', 'isFinite',
    'encodeURI', 'encodeURIComponent', 'decodeURI', 'decodeURIComponent',
    'escape', 'unescape', 'console', 'globalThis', 'window', 'document',
    'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
    'structuredClone', 'queueMicrotask', 'fetch', 'URL', 'URLSearchParams',
    'Intl', 'crypto', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame',
    'localStorage', 'sessionStorage', 'navigator', 'location', 'history',
    'atob', 'btoa', 'TextEncoder', 'TextDecoder'
]);

const RESERVED_NAMES = new Set(['arguments', 'eval']);

const BINDING_ATTRIBUTE = /^(?:@|:|\[|v-|\*)/;
const FOR_DIRECTIVES = new Set(['v-for', '*for']);
const NON_EXPRESSION_DIRECTIVES = new Set([
    'v-slot', 'v-pre', 'v-once', 'v-cloak', 'v-else', 'v-default'
]);

function delimiterPattern(open: string, close: string): RegExp {
    const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`${escape(open)}([\\s\\S]*?)${escape(close)}`, 'g');
}

function collectInterpolations(value: string, pattern: RegExp, out: Set<string>): void {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(value))) {
        const expr = match[1].trim();
        if (expr) {
            out.add(expr);
        }
    }
}

/**
 * `v-for` values are `item in expr` / `let item of expr`, not a plain JS
 * expression. Only the iterable side is evaluated by the runtime.
 */
function collectForExpression(value: string, out: Set<string>): void {
    const match = /(?:^|\s)(?:in|of)\s+([\s\S]+)$/i.exec(value);
    if (!match) {
        return;
    }
    const rhs = match[1].replace(/\s+trackBy\s*:[\s\S]*$/i, '').trim();
    if (rhs) {
        out.add(rhs);
    }
}

function hasTopLevelPipe(expr: string): boolean {
    let paren = 0;
    let brace = 0;
    let bracket = 0;
    let quote = '';
    for (let i = 0; i < expr.length; i++) {
        const char = expr[i];
        const prev = expr[i - 1];
        const next = expr[i + 1];
        if (quote) {
            if (char === '\\') {
                i++;
            } else if (char === quote) {
                quote = '';
            }
            continue;
        }
        if (char === '"' || char === "'" || char === '`') {
            quote = char;
            continue;
        }
        if (char === '(') paren++;
        else if (char === ')') paren--;
        else if (char === '{') brace++;
        else if (char === '}') brace--;
        else if (char === '[') bracket++;
        else if (char === ']') bracket--;
        else if (char === '|' && prev !== '|' && next !== '|' && paren === 0 && brace === 0 && bracket === 0) {
            return true;
        }
    }
    return false;
}

/**
 * Extract every expression referenced by a compiled template IR.
 *
 * Includes `{{...}}` text/attribute interpolations and the values of binding
 * directives (`:prop`, `[prop]`, `@event`, `v-if`, `v-bind`, ...). Structural
 * `v-for` expressions are skipped because they are not plain JS expressions.
 */
export function collectTemplateExpressions(
    ir: TemplateIRNode[],
    delimiters: [string, string]
): string[] {
    const pattern = delimiterPattern(delimiters[0], delimiters[1]);
    const out = new Set<string>();

    const visit = (nodes: TemplateIRNode[]): void => {
        for (const node of nodes) {
            if (node.kind === 'text') {
                collectInterpolations(node.value, pattern, out);
                continue;
            }
            if (node.kind !== 'element') {
                continue;
            }
            for (const [name, value] of node.attrs) {
                // Interpolations can appear in otherwise static attributes.
                collectInterpolations(value, pattern, out);
                if (!value || !BINDING_ATTRIBUTE.test(name)) {
                    continue;
                }
                const lower = name.toLowerCase();
                if (FOR_DIRECTIVES.has(lower)) {
                    collectForExpression(value, out);
                    continue;
                }
                if (NON_EXPRESSION_DIRECTIVES.has(lower)) {
                    continue;
                }
                if (lower.startsWith('#')) {
                    continue;
                }
                const expr = value.trim();
                if (expr) {
                    out.add(expr);
                }
            }
            visit(node.children);
        }
    };

    visit(ir);
    return Array.from(out);
}

function addBindingName(name: ts.BindingName, bound: Set<string>): void {
    if (ts.isIdentifier(name)) {
        bound.add(name.text);
        return;
    }
    for (const element of name.elements) {
        if (ts.isBindingElement(element)) {
            addBindingName(element.name, bound);
        }
    }
}

/**
 * Rewrite free identifiers as `ctx.<name>` property accesses.
 *
 * Unlike destructuring into locals, this preserves method receivers:
 * `itemElementId(entry.id)` becomes `ctx.itemElementId(ctx.entry.id)`, so
 * component methods keep `this`. Globals (Math, JSON, fetch, ...) stay bare.
 */
function prefixFreeIdentifiers(expr: ts.Expression): ts.Expression {
    const result = ts.transform(expr, [context => root => {
        const scopes: Array<Set<string>> = [new Set()];
        const isBound = (name: string): boolean => scopes.some(scope => scope.has(name));
        const ctxAccess = (name: string): ts.Expression =>
            ts.factory.createPropertyAccessExpression(ts.factory.createIdentifier('ctx'), name);

        const visit = (node: ts.Node): ts.Node => {
            if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
                const scope = new Set<string>();
                for (const parameter of node.parameters) {
                    addBindingName(parameter.name, scope);
                }
                const parameters = node.parameters.map(parameter => {
                    if (!parameter.initializer) {
                        return parameter;
                    }
                    return ts.factory.updateParameterDeclaration(
                        parameter,
                        parameter.modifiers,
                        parameter.dotDotDotToken,
                        parameter.name,
                        parameter.questionToken,
                        parameter.type,
                        visit(parameter.initializer) as ts.Expression
                    );
                });
                scopes.push(scope);
                const body = ts.isBlock(node.body)
                    ? ts.visitEachChild(node.body, visit, context)
                    : visit(node.body);
                scopes.pop();
                return ts.isArrowFunction(node)
                    ? ts.factory.updateArrowFunction(
                        node,
                        node.modifiers,
                        node.typeParameters,
                        ts.factory.createNodeArray(parameters),
                        node.type,
                        node.equalsGreaterThanToken,
                        body as ts.ConciseBody
                    )
                    : ts.factory.updateFunctionExpression(
                        node,
                        node.modifiers,
                        node.asteriskToken,
                        node.name,
                        node.typeParameters,
                        ts.factory.createNodeArray(parameters),
                        node.type,
                        body as ts.Block
                    );
            }
            if (ts.isVariableDeclaration(node)) {
                addBindingName(node.name, scopes[scopes.length - 1]);
                if (!node.initializer) {
                    return node;
                }
                return ts.factory.updateVariableDeclaration(
                    node,
                    node.name,
                    node.exclamationToken,
                    node.type,
                    visit(node.initializer) as ts.Expression
                );
            }
            if (ts.isPropertyAccessExpression(node)) {
                return ts.factory.updatePropertyAccessExpression(
                    node,
                    visit(node.expression) as ts.Expression,
                    node.name
                );
            }
            if (ts.isElementAccessExpression(node)) {
                return ts.factory.updateElementAccessExpression(
                    node,
                    visit(node.expression) as ts.Expression,
                    visit(node.argumentExpression) as ts.Expression
                );
            }
            if (ts.isPropertyAssignment(node)) {
                const name = ts.isComputedPropertyName(node.name)
                    ? ts.factory.updateComputedPropertyName(node.name, visit(node.name.expression) as ts.Expression)
                    : node.name;
                return ts.factory.updatePropertyAssignment(node, name, visit(node.initializer) as ts.Expression);
            }
            if (ts.isShorthandPropertyAssignment(node)) {
                if (!isBound(node.name.text) && !GLOBAL_IDENTIFIERS.has(node.name.text)) {
                    return ts.factory.createPropertyAssignment(node.name, ctxAccess(node.name.text));
                }
                return node;
            }
            if (ts.isIdentifier(node)) {
                if (!isBound(node.text) && !GLOBAL_IDENTIFIERS.has(node.text)) {
                    return ctxAccess(node.text);
                }
                return node;
            }
            return ts.visitEachChild(node, visit, context);
        };

        return ts.visitNode(root, visit) as ts.Expression;
    }]);
    return result.transformed[0] as ts.Expression;
}

/**
 * Compile one template expression into a runtime-free function.
 *
 * Returns `null` for expressions that cannot be compiled safely (pipes,
 * statements, syntax errors, `this`), so the caller can keep the runtime
 * fallback for them.
 */
export function compileTemplateExpression(expr: string): ts.FunctionExpression | null {
    try {
    const trimmed = expr.trim();
    if (!trimmed || hasTopLevelPipe(trimmed)) {
        return null;
    }

    const source = ts.createSourceFile(
        'tsdi-expression.ts',
        `(${trimmed});`,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TS
    );
    if ((source as any).parseDiagnostics?.length) {
        return null;
    }
    const statement = source.statements[0];
    if (!statement || !ts.isExpressionStatement(statement)) {
        return null;
    }
    // Reusing parser nodes keeps source positions from the synthetic
    // expression file; printing them with the component's source file drops
    // literals. Deep-clone when available and synthesize literals so the
    // emitted function is position-independent.
    const deepClone = (ts as any).getSynthesizedDeepClone as ((node: ts.Node) => ts.Node) | undefined;
    const parsed = deepClone ? deepClone(statement.expression) as ts.Expression : statement.expression;
    const expression = synthesizeLiterals(parsed);
    const transformed = prefixFreeIdentifiers(expression);
    const factory = ts.factory;

    return factory.createFunctionExpression(
        undefined,
        undefined,
        undefined,
        undefined,
        [factory.createParameterDeclaration(undefined, undefined, 'ctx')],
        undefined,
        factory.createBlock([factory.createReturnStatement(transformed)], true)
    );
    } catch {
        // Malformed/dynamic expressions keep the runtime fallback.
        return null;
    }
}

function synthesizeLiterals(node: ts.Expression): ts.Expression {
    const result = ts.transform(node, [context => root => {
        const visit = (child: ts.Node): ts.Node => {
            if (ts.isNumericLiteral(child)) {
                return ts.factory.createNumericLiteral(child.text);
            }
            if (ts.isStringLiteral(child)) {
                return ts.factory.createStringLiteral(child.text);
            }
            if (ts.isNoSubstitutionTemplateLiteral(child)) {
                return ts.factory.createNoSubstitutionTemplateLiteral(child.text);
            }
            return ts.visitEachChild(child, visit, context);
        };
        return ts.visitNode(root, visit) as ts.Expression;
    }]);
    return result.transformed[0] as ts.Expression;
}

/** Build the `expressions: { "expr": function (ctx) { ... } }` metadata object. */
export function templateExpressionsExpression(
    expressions: Map<string, ts.FunctionExpression>
): ts.ObjectLiteralExpression | null {
    if (!expressions.size) {
        return null;
    }
    const factory = ts.factory;
    return factory.createObjectLiteralExpression(
        Array.from(expressions, ([expr, fn]) =>
            factory.createPropertyAssignment(factory.createStringLiteral(expr), fn)
        ),
        false
    );
}

/** Compile every expression found in the template IR. */
export function templateExpressionsFromIR(
    ir: TemplateIRNode[],
    delimiters: [string, string]
): Map<string, ts.FunctionExpression> {
    const compiled = new Map<string, ts.FunctionExpression>();
    for (const expr of collectTemplateExpressions(ir, delimiters)) {
        const fn = compileTemplateExpression(expr);
        if (fn) {
            compiled.set(expr, fn);
        }
    }
    return compiled;
}
