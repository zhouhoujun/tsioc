import { Injectable } from '@tsdi/ioc';
import { applyThemeTokens, generateThemeTokens, parseHexColor, relativeLuminance, themeTokens, ThemeAnchors, ThemeTokens } from './theme-tokens';
import { applyDensityToDocument, normalizeUiDensity, resolveDensityTokens, UiDensity } from './density';

export type ThemeName = 'light' | 'dark' | 'solarized' | 'high-contrast' | string;

export const BUILT_IN_THEMES: ThemeName[] = ['light', 'dark', 'solarized', 'high-contrast'];

export type ThemeListener = (theme: ThemeName) => void;
export type DensityListener = (density: UiDensity) => void;

export function isThemeName(value: any): value is ThemeName {
    return typeof value === 'string' && value.trim().length > 0;
}

export function isDarkTheme(theme: ThemeName): boolean {
    return theme === 'dark' || theme === 'solarized' || theme === 'high-contrast';
}

/**
 * Renderer-neutral theme store. Hosts subscribe or apply the current theme to
 * the document; renderers own the actual CSS variables.
 */
@Injectable()
export class ThemeService {
    protected theme: ThemeName = 'light';
    protected densityValue: UiDensity = 'standard';
    protected readonly listeners = new Set<ThemeListener>();
    protected readonly densityListeners = new Set<DensityListener>();
    protected readonly customThemes = new Map<string, ThemeTokens>();

    get current(): ThemeName {
        return this.theme;
    }

    get available(): ThemeName[] {
        return [...BUILT_IN_THEMES, ...this.customThemes.keys()];
    }

    get isDark(): boolean {
        const bg = parseHexColor(this.tokens.bg);
        return bg ? relativeLuminance(bg) < 0.5 : isDarkTheme(this.theme);
    }

    /** Standard or compact widget density shared by DOM and terminal skins. */
    get density(): UiDensity {
        return this.densityValue;
    }

    get densityTokens(): Record<string, string> {
        return resolveDensityTokens(this.densityValue);
    }

    setDensity(density: UiDensity | string): void {
        const next = normalizeUiDensity(density);
        if (next === this.densityValue) {
            return;
        }
        this.densityValue = next;
        for (const listener of [...this.densityListeners]) {
            listener(next);
        }
    }

    toggleDensity(): UiDensity {
        this.setDensity(this.densityValue === 'compact' ? 'standard' : 'compact');
        return this.densityValue;
    }

    /** Semantic colors for the current theme (hosts may override via CSS). */
    get tokens(): ThemeTokens {
        return this.tokensFor(this.theme);
    }

    /** Tokens for one named theme, including registered custom themes. */
    tokensFor(name: ThemeName): ThemeTokens {
        return this.customThemes.get(String(name || '')) ?? themeTokens(name);
    }

    /** Register or replace a brand theme generated from a few anchors. */
    registerTheme(name: ThemeName, anchors: ThemeAnchors): void {
        const key = isThemeName(name) ? String(name).trim() : '';
        if (!key) {
            return;
        }
        this.customThemes.set(key, generateThemeTokens(anchors));
        if (key === this.theme) {
            this.emit();
        }
    }

    unregisterTheme(name: ThemeName): void {
        if (this.customThemes.delete(String(name || ''))) {
            this.emit();
        }
    }

    setTheme(theme: ThemeName): void {
        const next = isThemeName(theme) ? theme : 'light';
        if (next === this.theme) {
            return;
        }
        this.theme = next;
        this.emit();
    }

    toggle(order: ThemeName[] = BUILT_IN_THEMES): ThemeName {
        const list = order?.length ? order : BUILT_IN_THEMES;
        const index = list.indexOf(this.theme);
        this.setTheme(list[(index + 1) % list.length]);
        return this.theme;
    }

    subscribe(listener: ThemeListener): () => void {
        this.listeners.add(listener);
        listener(this.theme);
        return () => this.listeners.delete(listener);
    }

    subscribeDensity(listener: DensityListener): () => void {
        this.densityListeners.add(listener);
        listener(this.densityValue);
        return () => this.densityListeners.delete(listener);
    }

    applyTo(doc?: Document | null, options?: { tokens?: boolean; density?: boolean }): void {
        applyThemeToDocument(doc, this.theme);
        if (options?.tokens) {
            applyThemeTokens(doc, this.theme);
        }
        if (options?.density) {
            applyDensityToDocument(doc, this.densityValue);
        }
    }

    onDestroy(): void {
        this.listeners.clear();
        this.densityListeners.clear();
        this.customThemes.clear();
    }

    protected emit(): void {
        for (const listener of [...this.listeners]) {
            listener(this.theme);
        }
    }
}

/**
 * Mirror the theme to document attributes used by HTML/TUI/desktop skins.
 * `data-theme` is the canonical contract; the other names keep existing hosts
 * (agent-ui, web console) working without coupling.
 */
export function applyThemeToDocument(doc: Document | null | undefined, theme: ThemeName): void {
    if (!doc) {
        return;
    }
    const root = doc.documentElement || (doc as any).body;
    if (!root || typeof root.setAttribute !== 'function') {
        return;
    }
    const value = isThemeName(theme) ? theme : 'light';
    root.setAttribute('data-theme', value);
    root.setAttribute('data-agent-theme', value);
    root.setAttribute('data-workspace-theme', value);
}
