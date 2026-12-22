import { BUILT_IN_THEMES, ThemeService, ThemeName } from './theme';
import { parseHexColor, ThemeAnchors, themeTokens, ThemeTokens } from './theme-tokens';

/** JSON shape accepted from a host theme catalogue. */
export interface ThemeDefinition {
    /** Stable theme name; lower-case letters, digits and dashes. */
    name?: string;
    /** Base theme whose anchors fill any omitted anchor. */
    extends?: string;
    /** Brand anchors (hex colors). */
    anchors?: Partial<ThemeAnchors>;
}

export interface ThemeDefinitionResult {
    /** Normalized name, empty when validation failed. */
    name: string;
    /** Normalized anchors, empty when validation failed. */
    anchors?: ThemeAnchors;
    /** Diagnostics in host order; empty means valid. */
    errors: string[];
}

const THEME_NAME = /^[a-z0-9][a-z0-9-]*$/;

function normalizeName(value: unknown): string {
    return String(value ?? '').trim().toLowerCase();
}

function anchorOf(tokens: ThemeTokens | undefined, key: keyof ThemeAnchors): string | undefined {
    if (!tokens) {
        return undefined;
    }
    return String(tokens[key] ?? '').trim() || undefined;
}

/**
 * Validate and normalize one JSON theme definition.
 *
 * `extends` may name a built-in or previously registered theme; its anchors
 * fill omitted values. Every supplied anchor must be a parseable hex color so
 * a typo in a theme catalogue fails closed instead of generating muddy tokens.
 */
export function validateThemeDefinition(
    input: unknown,
    service?: ThemeService | null
): ThemeDefinitionResult {
    const errors: string[] = [];
    const raw = input && typeof input === 'object' ? input as ThemeDefinition : {};
    const name = normalizeName(raw.name);
    if (!name) {
        errors.push('Theme name is required.');
    } else if (!THEME_NAME.test(name)) {
        errors.push(`Theme name "${name}" must use lower-case letters, digits and dashes.`);
    }

    const baseName = normalizeName(raw.extends);
    const baseAvailable = !!baseName && (service ? service.available.includes(baseName) : BUILT_IN_THEMES.includes(baseName));
    const base: ThemeTokens | undefined = baseAvailable
        ? (service ? service.tokensFor(baseName) : themeTokens(baseName))
        : undefined;
    if (baseName && !baseAvailable) {
        errors.push(`Base theme "${baseName}" is not available.`);
    }

    const supplied = raw.anchors && typeof raw.anchors === 'object' ? raw.anchors : {};
    const anchors: Partial<ThemeAnchors> = {
        bg: String(supplied.bg ?? '').trim() || anchorOf(base, 'bg'),
        fg: String(supplied.fg ?? '').trim() || anchorOf(base, 'fg'),
        accent: String(supplied.accent ?? '').trim() || anchorOf(base, 'accent'),
        danger: String(supplied.danger ?? '').trim() || anchorOf(base, 'danger'),
        success: String(supplied.success ?? '').trim() || anchorOf(base, 'success'),
        warning: String(supplied.warning ?? '').trim() || anchorOf(base, 'warning')
    };

    for (const key of ['bg', 'fg', 'accent'] as const) {
        if (!anchors[key]) {
            errors.push(`Theme anchor "${key}" is required.`);
        }
    }
    for (const key of ['bg', 'fg', 'accent', 'danger', 'success', 'warning'] as const) {
        const value = anchors[key];
        if (value && !parseHexColor(value)) {
            errors.push(`Theme anchor "${key}" must be a hex color (${value}).`);
        }
    }

    if (errors.length) {
        return { name, errors };
    }
    return {
        name,
        anchors: {
            bg: anchors.bg!,
            fg: anchors.fg!,
            accent: anchors.accent!,
            ...(anchors.danger ? { danger: anchors.danger } : {}),
            ...(anchors.success ? { success: anchors.success } : {}),
            ...(anchors.warning ? { warning: anchors.warning } : {})
        },
        errors
    };
}

/** Validate and register one theme definition; returns the name or null. */
export function registerThemeDefinition(service: ThemeService, input: unknown): ThemeName | null {
    const result = validateThemeDefinition(input, service);
    if (result.errors.length || !result.anchors) {
        return null;
    }
    service.registerTheme(result.name, result.anchors);
    return result.name;
}

/** Register a catalogue, skipping invalid entries; returns the registered names. */
export function registerThemeDefinitions(service: ThemeService, definitions: unknown[]): ThemeName[] {
    const registered: ThemeName[] = [];
    for (const definition of Array.isArray(definitions) ? definitions : []) {
        const name = registerThemeDefinition(service, definition);
        if (name) {
            registered.push(name);
        }
    }
    return registered;
}
