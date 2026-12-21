/**
 * Theme-aware palette for the Context workbench.
 *
 * The workbench is rendered inside the Web console shell, so its charts and
 * legends must follow the active console skin (dark, light, solarized,
 * high-contrast or a custom theme whose CSS variables were synced onto
 * documentElement). CSS variables cover the shell ink/surfaces; category hues
 * get a restrained per-scheme palette inspired by opencode's Context tab.
 */
export type AgentWebContextColorMap = Record<string, string>;

export interface AgentWebContextTheme {
    name: string;
    dark: boolean;
    bg: string;
    panel: string;
    panelRaised: string;
    border: string;
    hover: string;
    text: string;
    strong: string;
    muted: string;
    faint: string;
    accent: string;
    success: string;
    warning: string;
    danger: string;
    fontFamily: string;
    tooltipBackground: string;
    tooltipBorder: string;
    tooltipShadow: string;
    categoryColors: AgentWebContextColorMap;
    breakdownColors: AgentWebContextColorMap;
}

interface ThemeTokens {
    bg: string;
    panel: string;
    panelRaised: string;
    border: string;
    hover: string;
    text: string;
    strong: string;
    muted: string;
    faint: string;
    accent: string;
    success: string;
    warning: string;
    danger: string;
}

const DARK_TOKENS: ThemeTokens = {
    bg: '#0f0f0f', panel: '#181818', panelRaised: '#242424', border: '#333333', hover: '#2a2a2a',
    text: '#e5e5e5', strong: '#f5f5f5', muted: '#8a8a8a', faint: '#666666',
    accent: '#d4d4d4', success: '#8ebc9e', warning: '#d6c08a', danger: '#e1a09a'
};

const LIGHT_TOKENS: ThemeTokens = {
    bg: '#ffffff', panel: '#f6f8fa', panelRaised: '#ffffff', border: '#d0d7de', hover: '#eaeef2',
    text: '#24292f', strong: '#24292f', muted: '#57606a', faint: '#8c959f',
    accent: '#bc4c00', success: '#1a7f37', warning: '#9a6700', danger: '#cf222e'
};

const SOLARIZED_TOKENS: ThemeTokens = {
    bg: '#002b36', panel: '#073642', panelRaised: '#073642', border: '#586e75', hover: '#0a4a5a',
    text: '#93a1a1', strong: '#eee8d5', muted: '#93a1a1', faint: '#657b83',
    accent: '#cb4b16', success: '#859900', warning: '#b58900', danger: '#ff9e9e'
};

const HIGH_CONTRAST_TOKENS: ThemeTokens = {
    bg: '#000000', panel: '#000000', panelRaised: '#111111', border: '#ffffff', hover: '#222222',
    text: '#ffffff', strong: '#ffffff', muted: '#d0d0d0', faint: '#d0d0d0',
    accent: '#ff9900', success: '#00ff66', warning: '#ffdd00', danger: '#ff4d4d'
};

const DARK_CATEGORIES: AgentWebContextColorMap = {
    compaction: '#7c93a1', shell: '#86b89a', agents: '#b096d6', codemode: '#90a6bd',
    files: '#7ba6d9', media: '#c094d6', chat: '#86c2d1', reasoning: '#d2aa6e',
    notices: '#9aa5b1', skills: '#d19bbf', cm_catalog: '#93a4d8', mcp: '#82c1b7',
    agents_local: '#d0ad74', agents_global: '#d0ad74', baseline: '#8f97a1', unattributed: '#6f7680'
};

const LIGHT_CATEGORIES: AgentWebContextColorMap = {
    compaction: '#3f697b', shell: '#1f7a4d', agents: '#6a4fa3', codemode: '#44657f',
    files: '#1b6ec2', media: '#8a3fa8', chat: '#14798c', reasoning: '#9a6700',
    notices: '#57606a', skills: '#a23a7a', cm_catalog: '#4a5ea3', mcp: '#1b7a70',
    agents_local: '#8c5a00', agents_global: '#8c5a00', baseline: '#57606a', unattributed: '#6e7781'
};

const SOLARIZED_CATEGORIES: AgentWebContextColorMap = {
    compaction: '#2aa198', shell: '#859900', agents: '#6c71c4', codemode: '#268bd2',
    files: '#268bd2', media: '#d33682', chat: '#2aa198', reasoning: '#b58900',
    notices: '#93a1a1', skills: '#d33682', cm_catalog: '#268bd2', mcp: '#2aa198',
    agents_local: '#b58900', agents_global: '#b58900', baseline: '#839496', unattributed: '#657b83'
};

const HIGH_CONTRAST_CATEGORIES: AgentWebContextColorMap = {
    compaction: '#88ddff', shell: '#00ff66', agents: '#cc99ff', codemode: '#66ccff',
    files: '#66b3ff', media: '#ff99ff', chat: '#66ffee', reasoning: '#ffdd00',
    notices: '#dddddd', skills: '#ff99cc', cm_catalog: '#99bbff', mcp: '#66ffcc',
    agents_local: '#ffcc66', agents_global: '#ffcc66', baseline: '#ffffff', unattributed: '#aaaaaa'
};

function breakdownColors(categories: AgentWebContextColorMap, tokens: ThemeTokens): AgentWebContextColorMap {
    return {
        system: categories.cm_catalog,
        user: categories.shell || tokens.success,
        assistant: categories.reasoning || tokens.warning,
        tool: categories.agents,
        other: categories.unattributed || tokens.muted
    };
}

function parseColorLuma(value: string): number | null {
    const text = String(value || '').trim();
    if (!text) return null;
    const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
        const raw = hex[1].length === 3 ? hex[1].split('').map(ch => ch + ch).join('') : hex[1];
        const r = parseInt(raw.slice(0, 2), 16);
        const g = parseInt(raw.slice(2, 4), 16);
        const b = parseInt(raw.slice(4, 6), 16);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    const rgb = text.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgb) {
        return 0.2126 * Number(rgb[1]) + 0.7152 * Number(rgb[2]) + 0.0722 * Number(rgb[3]);
    }
    return null;
}

function themeTokens(name: string): { tokens: ThemeTokens; dark: boolean; family: 'dark' | 'light' | 'solarized' | 'high-contrast' } {
    if (name === 'light') return { tokens: LIGHT_TOKENS, dark: false, family: 'light' };
    if (name === 'solarized') return { tokens: SOLARIZED_TOKENS, dark: true, family: 'solarized' };
    if (name === 'high-contrast') return { tokens: HIGH_CONTRAST_TOKENS, dark: true, family: 'high-contrast' };
    if (name === 'graphite') return { tokens: DARK_TOKENS, dark: true, family: 'dark' };
    return { tokens: DARK_TOKENS, dark: true, family: 'dark' };
}

function readVar(style: CSSStyleDeclaration | null | undefined, name: string, fallback: string): string {
    if (!style) return fallback;
    try {
        const value = String(style.getPropertyValue(name) || '').trim();
        return value || fallback;
    } catch {
        return fallback;
    }
}

export interface AgentWebContextThemeOptions {
    themeName?: string;
    document?: Document | null;
}

export function resolveAgentWebContextTheme(options: AgentWebContextThemeOptions = {}): AgentWebContextTheme {
    const doc = options.document ?? (globalThis as { document?: Document }).document ?? null;
    const html = doc?.documentElement as HTMLElement | null | undefined;
    const attrTheme = String(html?.getAttribute?.('data-agent-theme') || '').trim();
    let requested = String(options.themeName || '').trim();
    if (!requested || requested === 'system') {
        requested = attrTheme || (html?.getAttribute?.('data-agent-system-scheme') === 'light' ? 'light' : 'dark');
    }
    const base = themeTokens(requested);
    let computed: CSSStyleDeclaration | null = null;
    if (doc && html) {
        try {
            const view = doc.defaultView;
            computed = (view?.getComputedStyle ? view.getComputedStyle(html) : null) || null;
        } catch {
            computed = null;
        }
    }
    const tokens: ThemeTokens = {
        bg: readVar(computed, '--agent-web-bg', base.tokens.bg),
        panel: readVar(computed, '--agent-web-panel', base.tokens.panel),
        panelRaised: readVar(computed, '--agent-web-panel-raised', base.tokens.panelRaised),
        border: readVar(computed, '--agent-web-border', base.tokens.border),
        hover: readVar(computed, '--agent-web-hover', base.tokens.hover),
        text: readVar(computed, '--agent-web-text', base.tokens.text),
        strong: readVar(computed, '--agent-web-strong', base.tokens.strong),
        muted: readVar(computed, '--agent-web-muted', base.tokens.muted),
        faint: readVar(computed, '--agent-web-faint', base.tokens.faint),
        accent: readVar(computed, '--agent-web-accent', base.tokens.accent),
        success: readVar(computed, '--agent-web-success', base.tokens.success),
        warning: readVar(computed, '--agent-web-warning', base.tokens.warning),
        danger: readVar(computed, '--agent-web-danger', base.tokens.danger)
    };
    const luma = parseColorLuma(tokens.bg);
    const dark = luma != null ? luma < 128 : base.dark;
    const knownTheme = requested === 'light' || requested === 'solarized' || requested === 'high-contrast'
        || requested === 'graphite' || requested === 'dark';
    const family = knownTheme ? base.family : (dark ? 'dark' : 'light');
    const categories = family === 'light' ? LIGHT_CATEGORIES
        : family === 'solarized' ? SOLARIZED_CATEGORIES
        : family === 'high-contrast' ? HIGH_CONTRAST_CATEGORIES
        : DARK_CATEGORIES;
    const fontFamily = readVar(computed, '--agent-web-sans', 'Inter, ui-sans-serif, system-ui, sans-serif');
    const shadow = family === 'light'
        ? '0 10px 28px rgba(31, 35, 40, 0.16)'
        : family === 'high-contrast'
            ? '0 0 0 1px #ffffff, 0 10px 28px rgba(0, 0, 0, 0.55)'
            : '0 10px 28px rgba(0, 0, 0, 0.36)';
    return {
        name: requested || 'dark',
        dark,
        ...tokens,
        fontFamily,
        tooltipBackground: tokens.panelRaised,
        tooltipBorder: tokens.border,
        tooltipShadow: shadow,
        categoryColors: categories,
        breakdownColors: breakdownColors(categories, tokens)
    };
}
