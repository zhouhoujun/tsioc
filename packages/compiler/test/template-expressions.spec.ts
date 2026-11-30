import expect = require('expect');
import * as ts from 'typescript';
import { collectTemplateExpressions, compileTemplateExpression } from '../src/activities/template-expressions';
import { templateToIR } from '../src/activities/template-ir';

const printer = ts.createPrinter();
const emptySource = ts.createSourceFile('empty.ts', '', ts.ScriptTarget.Latest);

function compile(expr: string): string | null {
    const fn = compileTemplateExpression(expr);
    return fn ? printer.printNode(ts.EmitHint.Expression, fn, emptySource) : null;
}

function run(expr: string, scope: any): any {
    const source = compile(expr);
    if (!source) {
        return undefined;
    }
    return (0, eval)(`(${source})`)(scope);
}

describe('AOT template expressions', () => {
    it('compiles method calls with the scope as receiver and keeps literals', () => {
        const source = compile("itemElementId(entry.id, 'x', 0)");
        expect(source).toContain('ctx.itemElementId(ctx.entry.id, "x", 0)');

        const scope = {
            entry: { id: 'e1' },
            prefix: 'p:',
            itemElementId(this: any, id: string, suffix: string, index: number) {
                return `${this.prefix}${id}/${suffix}/${index}`;
            }
        };
        expect(run("itemElementId(entry.id, 'x', 0)", scope)).toBe('p:e1/x/0');
    });

    it('compiles conditionals, optional chaining and object shorthands', () => {
        expect(run("state.flag ? state.a : state.b", { state: { flag: false, a: 1, b: 2 } })).toBe(2);
        expect(run("state.optional?.value ?? 'd'", { state: {} })).toBe('d');
        expect(run("({ state })", { state: 3 })).toEqual({ state: 3 });
    });

    it('leaves globals bare and arrows scoped', () => {
        const source = compile("items.map((item) => item + suffix).join(',')");
        expect(source).toContain('ctx.items.map((item) => item + ctx.suffix)');
        expect(run("Math.max(a, b)", { a: 2, b: 5 })).toBe(5);
    });

    it('skips piped expressions so they keep the runtime fallback', () => {
        expect(compile("state.list | json")).toBe(null);
    });

    it('collects v-for iterable expressions and binding attributes', () => {
        const ir = templateToIR(`
            <div v-for="row in state.routes.slice(0, 6)">
                <span :title="row.name">{{row.label}}</span>
            </div>
        `);
        expect(ir).toBeTruthy();
        const expressions = collectTemplateExpressions(ir!, ['{{', '}}']);
        expect(expressions).toContain('state.routes.slice(0, 6)');
        expect(expressions).toContain('row.name');
        expect(expressions).toContain('row.label');
        expect(expressions).not.toContain('row in state.routes.slice(0, 6)');
    });
});
