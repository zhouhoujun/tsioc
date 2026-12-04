/**
 * Mirrors the active terminal theme onto the browser document.
 *
 * The shared theme is a style map, so the web skin cannot infer its name from
 * CSS. The console root and the document element both need the name, and mobile
 * browsers paint their status bar from the `theme-color` meta tag.
 */
import { isAgentConsoleThemeName } from '../src/AgentConsoleTheme';

const AGENT_WEB_THEME_COLORS: Record<string, string> = {
    dark: '#0b0f14',
    light: '#ffffff',
    solarized: '#002b36',
    graphite: '#101010',
    'high-contrast': '#000000'
};

export function syncAgentWebTheme(doc: Document, root: Element | null | undefined, themeName?: string): string {
    const requested = String(themeName || 'dark');
    const name = isAgentConsoleThemeName(requested) ? requested : 'dark';
    root?.setAttribute('data-theme', name);
    doc.documentElement?.setAttribute('data-agent-theme', name);
    doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', AGENT_WEB_THEME_COLORS[name] || AGENT_WEB_THEME_COLORS.dark);
    const html = doc.documentElement as unknown as { style?: { colorScheme?: string } };
    if (html.style) {
        html.style.colorScheme = name === 'light' ? 'light' : 'dark';
    }
    return name;
}
