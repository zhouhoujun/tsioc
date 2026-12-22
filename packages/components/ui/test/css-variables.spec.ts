import expect = require('expect');
import { CssVariablesDirective } from '../common/css-variables';

/**
 * The directive bridges a theme model's declaration string to class-based
 * styles. It must replace/clear the host `style` attribute without touching
 * component internals.
 */
describe('CssVariablesDirective', () => {
    const create = () => {
        const attributes = new Map<string, string>();
        const element = { tagName: 'DIV' };
        const renderer = {
            setAttribute: (_el: any, name: string, value: string) => { attributes.set(name, value); },
            removeAttribute: (_el: any, name: string) => { attributes.delete(name); }
        };
        const directive = new CssVariablesDirective(
            { nativeElement: element } as any,
            renderer as any
        );
        return { directive, attributes };
    };

    it('writes the declaration string to the host style attribute', () => {
        const { directive, attributes } = create();
        directive.cssVariables = '--console-text: #fff; --console-bg: #000;';
        expect(attributes.get('style')).toBe('--console-text: #fff; --console-bg: #000;');
    });

    it('clears the style attribute for an empty string', () => {
        const { directive, attributes } = create();
        directive.cssVariables = '--console-text: #fff;';
        directive.cssVariables = '';
        expect(attributes.has('style')).toBe(false);
    });

    it('ignores a missing host element', () => {
        const directive = new CssVariablesDirective(
            { nativeElement: undefined } as any,
            { setAttribute: () => { throw new Error('must not write'); }, removeAttribute: () => undefined } as any
        );
        expect(() => { directive.cssVariables = '--x: 1;'; }).not.toThrow();
    });
});
