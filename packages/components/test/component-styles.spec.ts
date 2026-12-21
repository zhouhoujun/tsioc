import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentRef, ComponentsModule, compileComponentScss } from '../src';
import { HtmlTemplateModule } from '../html/src';
import { DOCUMENT } from '@tsdi/common';

@Component({
    selector: 'component-styles-spec',
    template: `<section class="style-demo"><span class="child">styled</span></section>`,
    styles: [`
        $ink: #123456;
        .style-demo {
            color: $ink;
            .child { padding: 4px; }
            &:hover { color: red; }
        }
        @media (min-width: 1px) {
            .style-demo { display: block; }
        }
    `]
})
class ComponentStylesSpecComponent { }

@Suite('component styles metadata')
export class ComponentStylesTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(ComponentStylesSpecComponent, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [{
                provide: DOCUMENT,
                useFactory: () => {
                    const { JSDOM } = require('jsdom');
                    return new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>').window.document;
                }
            }]
        });
    }

    @Test('compiles the scss subset used by component styles')
    compilesScssSubset() {
        const css = compileComponentScss(`
            $ink: #123456;
            .scope {
                color: $ink;
                .child { padding: 4px; }
                &:hover { color: red; }
            }
            @media (min-width: 1px) {
                .scope { display: block; }
            }
        `);
        expect(css).toContain('.scope {');
        expect(css).toContain('color: #123456;');
        expect(css).toContain('.scope .child {');
        expect(css).toContain('padding: 4px;');
        expect(css).toContain('.scope:hover {');
        expect(css).toContain('color: red;');
        expect(css).toContain('@media (min-width: 1px)');
        expect(css).toContain('display: block;');
        expect(compileComponentScss('')).toEqual('');
    }

    @Test('injects @Component styles into the HTML document once per component')
    async injectsComponentStyles() {
        const ref = this.ctx.runners.getRef(ComponentStylesSpecComponent) as ComponentRef<ComponentStylesSpecComponent>;
        const root = ref.hostView.rootNodes[0] as any;
        const doc = root.ownerDocument as Document;
        const style = doc.querySelector('style[data-tsdi-component-style]') as HTMLStyleElement | null;
        expect(!!style).toEqual(true);
        const cssText = style?.textContent || '';
        expect(cssText).toContain('.style-demo {');
        expect(cssText).toContain('color: #123456;');
        expect(cssText).toContain('.style-demo .child {');
        expect(cssText).toContain('.style-demo:hover {');
        // Rendering the same definition again reuses the style element.
        await ref.render();
        expect(doc.querySelectorAll('style[data-tsdi-component-style]').length).toEqual(1);
    }

    @After()
    async clean() {
        await this.ctx?.close();
    }
}
