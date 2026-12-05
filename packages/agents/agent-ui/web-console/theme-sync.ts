/**
 * Mirrors the active terminal theme onto the browser document.
 *
 * The shared theme is a style map, so the web skin cannot infer its name from
 * CSS. The console root and the document element both need the name, and mobile
 * browsers paint their status bar from the `theme-color` meta tag.
 */
import { isAgentConsoleThemeName } from '../src/AgentConsoleTheme';
import type { ThemeAnchors } from '@tsdi/components/common';

const AGENT_WEB_THEME_COLORS: Record<string, string> = {
    dark: '#0b0f14',
    light: '#ffffff',
    solarized: '#002b36',
    graphite: '#101010',
    'high-contrast': '#000000'
};

const CUSTOM_THEME_VARS = [
    '--agent-web-bg', '--agent-web-panel', '--agent-web-panel-raised', '--agent-web-border',
    '--agent-web-text', '--agent-web-muted', '--agent-web-accent', '--agent-web-focus',
    '--agent-web-danger', '--agent-web-strong'
];

function applyCustomAnchors(doc: Document, anchors?: ThemeAnchors): void {
    const style = (doc.documentElement as any)?.style as CSSStyleDeclaration | undefined;
    if (!style) return;
    for (const name of CUSTOM_THEME_VARS) style.removeProperty(name);
    if (!anchors) return;
    const mix = (left: string, right: string, percent: number) => `color-mix(in srgb, ${left} ${percent}%, ${right})`;
    style.setProperty('--agent-web-bg', anchors.bg);
    style.setProperty('--agent-web-panel', mix(anchors.bg, anchors.fg, 94));
    style.setProperty('--agent-web-panel-raised', mix(anchors.bg, anchors.fg, 90));
    style.setProperty('--agent-web-border', mix(anchors.bg, anchors.fg, 70));
    style.setProperty('--agent-web-text', anchors.fg);
    style.setProperty('--agent-web-muted', mix(anchors.fg, anchors.bg, 62));
    style.setProperty('--agent-web-accent', anchors.accent);
    style.setProperty('--agent-web-focus', anchors.accent);
    style.setProperty('--agent-web-danger', anchors.danger || '#e07a7a');
    style.setProperty('--agent-web-strong', anchors.fg);
}

export function syncAgentWebTheme(doc: Document, root: Element | null | undefined, themeName?: string, anchors?: ThemeAnchors): string {
    const requested = String(themeName || 'dark');
    const known = isAgentConsoleThemeName(requested);
    const name = known || (requested && anchors) ? requested : 'dark';
    root?.setAttribute('data-theme', name);
    doc.documentElement?.setAttribute('data-agent-theme', name);
    applyCustomAnchors(doc, known ? undefined : anchors);
    doc.querySelector('meta[name="theme-color"]')?.setAttribute(
        'content',
        anchors?.bg || AGENT_WEB_THEME_COLORS[name] || AGENT_WEB_THEME_COLORS.dark
    );
    const html = doc.documentElement as unknown as { style?: { colorScheme?: string } };
    if (html.style) {
        html.style.colorScheme = name === 'light' ? 'light' : 'dark';
    }
    return name;
}
