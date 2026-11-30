import expect = require('expect');
import { evaluateExpression, registerPrecompiledExpressions } from '../src/impl/compiler-fns';

const delimiter = /\{\{([\s\S]*?)\}\}/g;

describe('AOT expression registry', () => {
    it('uses a registered expression instead of the eval fallback', () => {
        registerPrecompiledExpressions({
            "aotProbe('x')": (scope: any) => `aot:${scope.value}`
        });

        const result = evaluateExpression("aotProbe('x')", { value: 7 }, {} as any, delimiter);
        expect(result).toBe('aot:7');
    });

    it('replaces a cached eval result when the expression is registered later', () => {
        const expr = 'state.late + 1';
        const scope = { state: { late: 1 } };
        // Cache the eval-based fallback first (Node tests allow eval).
        expect(evaluateExpression(expr, scope, {} as any, delimiter)).toBe(2);

        registerPrecompiledExpressions({
            [expr]: (ctx: any) => `late:${ctx.state.late}`
        });

        expect(evaluateExpression(expr, scope, {} as any, delimiter)).toBe('late:1');
    });
});
