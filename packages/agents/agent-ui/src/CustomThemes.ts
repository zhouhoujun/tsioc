import { validateThemeDefinition } from '@tsdi/components/ui/theme-schema';
import type { ThemeAnchors } from '@tsdi/components/ui/theme-tokens';
import { agentConsoleThemeFromAnchors, type Theme } from './Theme';

export interface ThemeCatalog {
    names: string[];
    themes: Record<string, Theme>;
    anchors: Record<string, ThemeAnchors>;
    errors: string[];
}

/**
 * Validate the workspace `themes.json` catalogue and build console palettes.
 *
 * Invalid entries are skipped (never registered) and reported for diagnostics;
 * a malformed catalogue must not stop the console from starting.
 */
export function buildThemeCatalog(definitions: unknown): ThemeCatalog {
    const list = Array.isArray(definitions)
        ? definitions
        : (definitions && typeof definitions === 'object' && Array.isArray((definitions as any).themes)
            ? (definitions as any).themes
            : []);
    const catalog: ThemeCatalog = { names: [], themes: {}, anchors: {}, errors: [] };
    for (const definition of list) {
        const result = validateThemeDefinition(definition);
        if (result.errors.length || !result.anchors) {
            catalog.errors.push(...result.errors);
            continue;
        }
        if (result.name === 'system') {
            catalog.errors.push('The theme name "system" is reserved for the host color scheme.');
            continue;
        }
        catalog.names.push(result.name);
        catalog.themes[result.name] = agentConsoleThemeFromAnchors(result.anchors);
        catalog.anchors[result.name] = result.anchors;
    }
    return catalog;
}
