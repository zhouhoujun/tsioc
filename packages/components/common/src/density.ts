/**
 * Density contract shared by DOM and terminal renderers.
 *
 * DOM hosts apply the token map to the document root as `--ui-density-*`
 * variables; terminal hosts read the same map directly. Standard values match
 * the existing widget defaults so applying density is backward compatible.
 */
export type UiDensity = 'standard' | 'compact';

export type DensityTokens = Record<string, string>;

export const DENSITY_TOKENS: Record<UiDensity, DensityTokens> = {
    standard: {
        '--ui-density-gap': '0.5ch',
        '--ui-density-pad-x': '0.75ch',
        '--ui-density-pad-y': '0.15em',
        '--ui-density-control-height': '1.8em',
        '--ui-density-row-height': '1.8em',
        '--ui-density-font-size': '14px',
        '--ui-density-label-size': '12px',
        '--ui-space-1': '4px',
        '--ui-space-2': '8px',
        '--ui-space-3': '12px',
        '--ui-space-4': '16px',
        '--ui-font-size-body': '14px',
        '--ui-font-size-label': '12px'
    },
    compact: {
        '--ui-density-gap': '0.25ch',
        '--ui-density-pad-x': '0.5ch',
        '--ui-density-pad-y': '0.1em',
        '--ui-density-control-height': '1.5em',
        '--ui-density-row-height': '1.5em',
        '--ui-density-font-size': '13px',
        '--ui-density-label-size': '11px',
        '--ui-space-1': '2px',
        '--ui-space-2': '4px',
        '--ui-space-3': '8px',
        '--ui-space-4': '12px',
        '--ui-font-size-body': '13px',
        '--ui-font-size-label': '11px'
    }
};

export function normalizeUiDensity(value: any): UiDensity {
    return value === 'compact' ? 'compact' : 'standard';
}

export function isUiDensity(value: any): value is UiDensity {
    return value === 'standard' || value === 'compact';
}

/** Token map for a density; safe for both DOM CSS variables and TUI skins. */
export function resolveDensityTokens(density: UiDensity | string | undefined): DensityTokens {
    return { ...DENSITY_TOKENS[normalizeUiDensity(density)] };
}

/** Apply density attributes and variables to a DOM root. */
export function applyDensityToDocument(doc: Document | null | undefined, density: UiDensity | string | undefined): void {
    if (!doc) {
        return;
    }
    const root = doc.documentElement || (doc as any).body;
    if (!root || typeof root.setAttribute !== 'function') {
        return;
    }
    const value = normalizeUiDensity(density);
    root.setAttribute('data-density', value);
    root.setAttribute('data-ui-density', value);
    if (!root.style || typeof root.style.setProperty !== 'function') {
        return;
    }
    for (const [name, token] of Object.entries(resolveDensityTokens(value))) {
        root.style.setProperty(name, token);
    }
}
