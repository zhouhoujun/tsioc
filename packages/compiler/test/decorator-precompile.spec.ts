import expect = require('expect');
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as ts from 'typescript';
import { createAotTransformer } from '../src/activities/AotTransformer';

function transform(source: string): string {
    return transformAt('fixture.ts', source);
}

function transformAt(fileName: string, source: string): string {
    const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2020, true);
    const result = ts.transform(file, [createAotTransformer()]);
    const printed = ts.createPrinter().printFile(result.transformed[0]);
    result.dispose();
    return printed;
}

describe('decorator precompile transformer', () => {
    it('loads the precompiled helpers from the dedicated public entry', () => {
        // The dedicated entry avoids the package-barrel cycle without deep
        // src/ references; AOT output stays on a stable public subpath.
        const output = transform(`
import { Component, Directive } from '@tsdi/components';
@Component({ selector: 'x-box', template: '<div></div>' })
class XBox {}
@Directive({ selector: '[xMark]' })
class XMark {}
`);
        expect(output).toContain('applyPrecompiledComponent as __aotComponent');
        expect(output).toContain('applyPrecompiledDirective as __aotDirective');
        expect(output).toContain('from "@tsdi/components/precompiled";');
        expect(output).not.toContain('@tsdi/components/src/');
        expect(output).not.toContain('from "@tsdi/components";');
    });

    it('precompiles class metadata and keeps compact member/parameter records', () => {
        const output = transform(`
import { Injectable, Inject, Autowired } from '@tsdi/ioc';
@Injectable()
class Service {
    @Autowired()
    value: string;
    constructor(@Inject('token') value: string) {}
}
`);
        expect(output).not.toContain('@Injectable');
        expect(output).not.toContain('@Autowired');
        expect(output).not.toContain('@Inject');
        expect(output).toContain('__aotType(Service');
        expect(output).toContain('__aotDeco(');
        expect(output).toContain('[Injectable,');
        // Compact member/parameter tuples: [decorator, kindIndex, key, index].
        expect(output).toContain('Autowired(), 1, "value"');
        expect(output).toContain("Inject('token'), 3, undefined, 0");
        expect(output).toContain('Reflect.metadata("design:paramtypes"');
        expect(output).toContain('Reflect.metadata("design:type"');
    });

    it('targets the constructor for static members', () => {
        const output = transform(`
import { Injectable, Autowired } from '@tsdi/ioc';
@Injectable()
class Service {
    @Autowired() static shared: string;
    @Autowired() static create(): void {}
    @Autowired() instance: string;
}
`);
        expect(output).toContain('Autowired(), 5, "shared"');
        expect(output).toContain('Autowired(), 6, "create"');
        expect(output).toContain('Autowired(), 1, "instance"');
        expect(output).toContain('Reflect.metadata("design:type", String)(Service, "shared")');
        expect(output).toContain('Reflect.metadata("design:type", String)(Service.prototype, "instance")');
        expect(output).toContain('Reflect.metadata("design:returntype", void 0)(Service, "create")');
    });

    it('applies parameter decorators from the last parameter backwards', () => {
        const output = transform(`
class Service {
    method(@Param('p1') first: string, @Param('p2') second: number) {}
}
`);
        const order = [...output.matchAll(/Param\('(p[0-9]+)'\), 3, \"method\", ([0-9]+)/g)]
            .map(match => [match[1], Number(match[2])]);
        expect(order).toEqual([['p2', 1], ['p1', 0]]);
    });

    it('maps AfterReturning/AfterThrowing arguments to advice metadata', () => {
        const output = transform(`
import { Aspect, AfterReturning, AfterThrowing } from '@tsdi/aop';
@Aspect()
class LogAspect {
    @AfterReturning('execution(*.run(..))', 'result')
    afterReturning() {}
    @AfterThrowing('execution(*.run(..))', 'error', 'ErrorDeco')
    afterThrowing() {}
}
`);
        expect(output).toContain("returning: 'result'");
        expect(output).toContain("throwing: 'error'");
        expect(output).toContain("annotationName: 'ErrorDeco'");
    });

    it('lowers NonePointcut to a precompiled class flag', () => {
        const output = transform(`
import { NonePointcut } from '@tsdi/aop';
@NonePointcut()
class ReadOnly {}
`);
        expect(output).not.toContain('@NonePointcut');
        expect(output).toContain('__aotNoPointcut(ReadOnly)');
        expect(output).toContain('registerPrecompiledNoPointcut as __aotNoPointcut');
    });

    it('compiles template expressions for local template constants', () => {
        const output = transform(`
import { Component } from '@tsdi/components';
const LOCAL_TEMPLATE = \`<div v-if="ready">{{label}}</div>\`;
@Component({ selector: 'x-local', template: LOCAL_TEMPLATE })
class XLocal {}
`);
        expect(output).toContain('expressions:');
        expect(output).toContain('"ready"');
        expect(output).toContain('"label"');
    });

    it('compiles template expressions for relatively imported template constants', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsdi-template-'));
        try {
            fs.writeFileSync(path.join(dir, 'shared.template.ts'),
                'export const SHARED_TEMPLATE = `<div v-if="visible">{{title}}</div>`;\n');
            const output = transformAt(path.join(dir, 'component.ts'), `
import { Component } from '@tsdi/components';
import { SHARED_TEMPLATE } from './shared.template';
@Component({ selector: 'x-shared', template: SHARED_TEMPLATE })
class XShared {}
`);
            expect(output).toContain('expressions:');
            expect(output).toContain('"visible"');
            expect(output).toContain('"title"');
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    it('lowers AOP decorators to registerPrecompiledAspect', () => {
        const output = transform(`
import { Aspect, Before, JoinPoint } from '@tsdi/aop';
@Aspect({ within: Service })
class LogAspect {
    @Before('execution(*.run(..))')
    before(joinPoint: JoinPoint) {}
}
`);
        expect(output).not.toContain('@Aspect');
        expect(output).not.toContain('@Before');
        expect(output).toContain('__aotAspect');
        expect(output).toContain('adviceName: "Before"');
        expect(output).toContain('execution(*.run(..))');
        expect(output).toContain('propertyKey: "before"');
    });
});
