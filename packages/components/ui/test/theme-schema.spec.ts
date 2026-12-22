import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    registerThemeDefinition,
    registerThemeDefinitions,
    ThemeService,
    themeTokens,
    validateThemeDefinition
} from '../common';

@Suite('common theme definitions')
export class ThemeDefinitionTest {
    @Test('validates and registers a JSON theme definition')
    registers() {
        const service = new ThemeService();
        const result = validateThemeDefinition({
            name: 'Brand',
            anchors: { bg: '#101418', fg: '#d0d7de', accent: '#ffb000' }
        }, service);
        expect(result.errors).toEqual([]);
        expect(result.name).toEqual('brand');
        expect(result.anchors?.bg).toEqual('#101418');

        expect(registerThemeDefinition(service, {
            name: 'brand',
            anchors: { bg: '#101418', fg: '#d0d7de', accent: '#ffb000' }
        })).toEqual('brand');
        expect(service.available).toContain('brand');
        service.setTheme('brand');
        expect(service.tokens.accent).toEqual('#ffb000');
        service.onDestroy();
    }

    @Test('rejects missing anchors, bad hex values and unknown bases')
    rejects() {
        const service = new ThemeService();
        const missing = validateThemeDefinition({ name: 'brand', anchors: { fg: '#ffffff', accent: '#ff0000' } }, service);
        expect(missing.errors).toContain('Theme anchor "bg" is required.');

        const badHex = validateThemeDefinition({ name: 'brand', anchors: { bg: 'black', fg: '#ffffff', accent: '#ff0000' } }, service);
        expect(badHex.errors.some(error => error.includes('"bg" must be a hex color'))).toEqual(true);

        const badName = validateThemeDefinition({ name: 'Brand Theme!', anchors: { bg: '#000000', fg: '#ffffff', accent: '#ff0000' } }, service);
        expect(badName.errors.some(error => error.includes('lower-case letters'))).toEqual(true);

        const unknownBase = validateThemeDefinition({ name: 'brand', extends: 'missing', anchors: { accent: '#ff0000' } }, service);
        expect(unknownBase.errors).toContain('Base theme "missing" is not available.');

        expect(registerThemeDefinition(service, { name: 'brand', anchors: { accent: '#ff0000' } })).toBeNull();
        expect(service.available).not.toContain('brand');
        service.onDestroy();
    }

    @Test('inherits anchors from a built-in or registered base')
    inherited() {
        const service = new ThemeService();
        const builtIn = validateThemeDefinition({
            name: 'brand',
            extends: 'dark',
            anchors: { accent: '#ffb000' }
        }, service);
        expect(builtIn.errors).toEqual([]);
        expect(builtIn.anchors?.bg).toEqual(themeTokens('dark').bg);
        expect(builtIn.anchors?.fg).toEqual(themeTokens('dark').fg);
        expect(builtIn.anchors?.accent).toEqual('#ffb000');

        service.registerTheme('parent', { bg: '#101418', fg: '#d0d7de', accent: '#4493f8' });
        const child = validateThemeDefinition({ name: 'child', extends: 'parent', anchors: { danger: '#ff5555' } }, service);
        expect(child.errors).toEqual([]);
        expect(child.anchors?.bg).toEqual('#101418');
        expect(child.anchors?.danger).toEqual('#ff5555');
        service.onDestroy();
    }

    @Test('registers a catalogue and skips invalid entries')
    catalogue() {
        const service = new ThemeService();
        const registered = registerThemeDefinitions(service, [
            { name: 'one', anchors: { bg: '#101418', fg: '#d0d7de', accent: '#ffb000' } },
            { name: 'two', anchors: { bg: 'nope', fg: '#ffffff', accent: '#ff0000' } },
            { name: 'three', anchors: { bg: '#ffffff', fg: '#111111', accent: '#0969da' } }
        ]);
        expect(registered).toEqual(['one', 'three']);
        expect(service.available).toContain('one');
        expect(service.available).toContain('three');
        expect(service.available).not.toContain('two');
        service.onDestroy();
    }
}
