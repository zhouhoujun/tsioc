import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { ThemeService, applyDensityToDocument, applyThemeToDocument, contrastRatio, ensureContrast, generateThemeTokens, hexToOklch, isDarkTheme, mixOklch, oklchToHex, resolveDensityTokens, resolveThemeTokens, themeTokens } from '../common';
import { JSDOM } from 'jsdom';

@Suite('common theme service')
export class ThemeServiceTest {
    @Test('toggles built-in themes and notifies subscribers')
    toggles() {
        const service = new ThemeService();
        const seen: string[] = [];
        const unsubscribe = service.subscribe(theme => seen.push(theme));
        expect(service.current).toBe('light');
        expect(service.isDark).toBe(false);
        service.setTheme('dark');
        expect(service.current).toBe('dark');
        expect(service.isDark).toBe(true);
        expect(seen).toEqual(['light', 'dark']);
        expect(service.toggle()).toBe('solarized');
        expect(isDarkTheme('solarized')).toBe(true);
        unsubscribe();
        service.onDestroy();
    }

    @Test('brand themes are generated from anchors and derive dark mode')
    brandThemes() {
        const tokens = generateThemeTokens({ bg: '#101418', fg: '#d0d7de', accent: '#ffb000' });
        expect(contrastRatio(tokens.fg, tokens.bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens.accentFg, tokens.accent)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens.mutedFg, tokens.bg)).toBeGreaterThanOrEqual(3);
        expect(tokens.panelBg).not.toEqual(tokens.bg);

        const oklch = hexToOklch('#ffb000');
        expect(oklch).toBeTruthy();
        expect(oklchToHex(oklch!)).toEqual('#ffb000');
        expect(mixOklch('#000000', '#ffffff', 0.5)).toMatch(/^#[0-9a-f]{6}$/);

        const service = new ThemeService();
        service.registerTheme('brand', { bg: '#101418', fg: '#d0d7de', accent: '#ffb000' });
        expect(service.available).toContain('brand');
        service.setTheme('brand');
        expect(service.current).toEqual('brand');
        expect(service.isDark).toEqual(true);
        expect(service.tokens.accent).toEqual('#ffb000');
        service.unregisterTheme('brand');
        expect(service.available).not.toContain('brand');
        service.onDestroy();
    }

    @Test('built-in token sets keep readable text contrast')
    tokensContrast() {
        for (const theme of ['light', 'dark', 'solarized', 'high-contrast']) {
            const tokens = themeTokens(theme);
            expect(contrastRatio(tokens.fg, tokens.bg)).toBeGreaterThanOrEqual(4.5);
            expect(contrastRatio(tokens.mutedFg, tokens.bg)).toBeGreaterThanOrEqual(3);
            expect(contrastRatio(tokens.accentFg, tokens.accent)).toBeGreaterThanOrEqual(4.5);
            expect(contrastRatio(tokens.danger, tokens.bg)).toBeGreaterThanOrEqual(3);
        }
        expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 0);
        expect(contrastRatio('not-a-color', '#000000')).toBe(1);
        expect(contrastRatio(ensureContrast('#777777', '#ffffff'), '#ffffff')).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ensureContrast('#888888', '#000000'), '#000000')).toBeGreaterThanOrEqual(4.5);
        expect(ensureContrast('#000000', '#ffffff')).toEqual('#000000');
        expect(ensureContrast('bad', '#ffffff')).toEqual('bad');
        const branded = resolveThemeTokens('light', { accent: '#ffcc00', bg: '#101010', fg: '#111111' });
        expect(contrastRatio(branded.fg, branded.bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(branded.accentFg, branded.accent)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(branded.danger, branded.bg)).toBeGreaterThanOrEqual(3);
        expect(branded.bg).toEqual('#101010');
    }

    @Test('applies optional token variables without changing the default contract')
    appliesTokens() {
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        const service = new ThemeService();
        service.setTheme('dark');
        service.applyTo(dom.window.document, { tokens: true });
        const root = dom.window.document.documentElement;
        expect(root.getAttribute('data-theme')).toBe('dark');
        expect(root.style.getPropertyValue('--ui-bg')).toBe('#0d1117');
        expect(root.style.getPropertyValue('--ui-muted-fg')).toBe('#9da7b3');
        expect(root.style.getPropertyValue('--ui-accent-fg')).toBe('#0d1117');
        // Common widgets consume the stable component variables, not only the
        // raw token names.
        expect(root.style.getPropertyValue('--ui-card-bg')).toBe('#161b22');
        expect(root.style.getPropertyValue('--ui-field-bg')).toBe('#0d1117');
        expect(root.style.getPropertyValue('--ui-border')).toBe('#30363d');
        expect(root.style.getPropertyValue('--ui-link-fg')).toBe('#4493f8');
        expect(root.style.getPropertyValue('--ui-danger-fg')).toBe('#ff7b72');
        service.onDestroy();
    }

    @Test('density tokens are shared by DOM variables and terminal skins')
    density() {
        const standard = resolveDensityTokens('standard');
        const compact = resolveDensityTokens('compact');
        expect(standard['--ui-space-2']).toEqual('8px');
        expect(compact['--ui-space-2']).toEqual('4px');
        expect(compact['--ui-density-control-height']).toEqual('1.5em');
        expect(standard['--ui-density-row-pad-x']).toEqual('0.5ch');
        expect(compact['--ui-density-row-pad-x']).toEqual('0.35ch');
        expect(compact['--ui-density-tab-pad-y']).toEqual('3px');
        expect(compact['--ui-density-menu-item-pad-x']).toEqual('6px');
        expect(compact['--ui-density-toast-offset']).toEqual('8px');
        expect(resolveDensityTokens('invalid')['--ui-space-2']).toEqual('8px');

        const service = new ThemeService();
        const seen: string[] = [];
        const unsubscribe = service.subscribeDensity(value => seen.push(value));
        expect(service.density).toEqual('standard');
        service.setDensity('compact');
        expect(service.density).toEqual('compact');
        expect(service.densityTokens['--ui-density-row-height']).toEqual('1.5em');
        expect(service.toggleDensity()).toEqual('standard');
        unsubscribe();

        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        service.setDensity('compact');
        service.applyTo(dom.window.document, { density: true });
        const root = dom.window.document.documentElement;
        expect(root.getAttribute('data-density')).toEqual('compact');
        expect(root.getAttribute('data-ui-density')).toEqual('compact');
        expect(root.style.getPropertyValue('--ui-space-2')).toEqual('4px');
        expect(root.style.getPropertyValue('--ui-density-control-height')).toEqual('1.5em');
        applyDensityToDocument(dom.window.document, 'standard');
        expect(root.getAttribute('data-density')).toEqual('standard');
        expect(root.style.getPropertyValue('--ui-space-2')).toEqual('8px');
        service.onDestroy();
    }

    @Test('applies theme attributes to the document')
    appliesDocumentTheme() {
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        applyThemeToDocument(dom.window.document, 'high-contrast');
        const root = dom.window.document.documentElement;
        expect(root.getAttribute('data-theme')).toBe('high-contrast');
        expect(root.getAttribute('data-agent-theme')).toBe('high-contrast');
        expect(root.getAttribute('data-workspace-theme')).toBe('high-contrast');
    }
}
