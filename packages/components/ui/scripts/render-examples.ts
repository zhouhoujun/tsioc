import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectWidgetCatalog } from '../catalog/collect';
import type { CatalogFileSystem, WidgetCatalogEntry } from '../catalog/types';
import { PLAYGROUND_COMPONENTS, PLAYGROUND_EXAMPLE_STATES, widgetNameForPlayground } from '../catalog/playground';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const COMMON_WIDGET_CSS = readFileSync(join(__dirname, '../styles.css'), 'utf8');
import {
    renderStateMatrix,
    scopeStateMarkup,
    THEME_CSS,
    COMPACT_CSS
} from './state-matrix';
import { renderTuiPreview } from './tui-preview';

const root = join(__dirname, '..');

const fs: CatalogFileSystem = {
    listDirectories(path) {
        return readdirSync(path).filter(name => {
            try {
                return statSync(join(path, name)).isDirectory();
            } catch {
                return false;
            }
        });
    },
    listFiles(path) {
        return readdirSync(path).filter(name => {
            try {
                return statSync(join(path, name)).isFile();
            } catch {
                return false;
            }
        });
    },
    exists(path) {
        return existsSync(path);
    },
    readText(path) {
        return readFileSync(path, 'utf8');
    }
};

const PAGE_CSS = `
* { box-sizing: border-box; }
body { margin: 0; background: var(--page-bg, #f8fafc); color: var(--page-fg, #0f172a); font: 14px/1.55 system-ui, sans-serif; }
a { color: var(--ui-focus-ring, #0b63c6); }
header { padding: 18px 24px; background: var(--page-card, #ffffff); border-bottom: 1px solid var(--page-border, #cbd5e1); }
header h1 { margin: 0 0 5px; font-size: 20px; }
header p { margin: 0; color: var(--page-muted, #64748b); }
.theme-bar { display: inline-flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.theme-bar button { font: inherit; font-size: 12px; padding: 3px 9px; border: 1px solid var(--page-border, #cbd5e1); border-radius: 999px; background: var(--page-card, #ffffff); color: var(--page-fg, #0f172a); cursor: pointer; }
.theme-bar button[aria-pressed="true"] { background: var(--page-fg, #0f172a); border-color: var(--page-fg, #0f172a); color: var(--page-bg, #f8fafc); }
.layout { display: grid; grid-template-columns: minmax(180px, 230px) 1fr; gap: 18px; padding: 18px 24px 48px; align-items: start; }
nav { position: sticky; top: 16px; padding: 12px; border: 1px solid var(--page-border, #cbd5e1); border-radius: 10px; background: var(--page-card, #ffffff); }
nav a { display: block; padding: 2px 4px; color: var(--page-fg, #0f172a); text-decoration: none; border-radius: 4px; font-size: 13px; }
nav a:hover { background: var(--ui-hover-bg, #f1f5f9); }
main { min-width: 0; }
section { margin-bottom: 28px; padding-bottom: 22px; border-bottom: 1px solid var(--page-border, #cbd5e1); }
section h2 { margin: 0 0 4px; font-size: 17px; }
section > p { margin: 0 0 12px; color: var(--page-muted, #64748b); }
.state-bar { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 12px; }
.state-bar button { font: inherit; font-size: 12px; padding: 3px 9px; border: 1px solid var(--page-border, #cbd5e1); border-radius: 999px; background: var(--page-card, #ffffff); color: var(--page-fg, #0f172a); cursor: pointer; }
.state-bar button[aria-pressed="true"] { background: #0f172a; border-color: #0f172a; color: #f8fafc; }
.state-panel[hidden] { display: none; }
.state-links { margin: 8px 0 0; font-size: 12px; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; }
.card { min-width: 0; padding: 12px; border: 1px solid var(--page-border, #cbd5e1); border-radius: 10px; background: var(--page-card, #ffffff); }
.card h3 { margin: 0 0 8px; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--page-muted, #64748b); }
.preview { overflow: auto; }
.tui { margin: 0; min-height: 120px; padding: 12px; border-radius: 8px; background: #0b1220; color: #e2e8f0; font: 12px/1.5 ui-monospace, monospace; white-space: pre; overflow: auto; }
.meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; margin-top: 12px; }
.meta h3 { margin: 0 0 6px; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--page-muted, #64748b); }
.meta ul { margin: 0; padding-left: 1.1rem; }
.chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 4px 0 8px; padding: 0; list-style: none; }
.chips li { padding: 1px 6px; border: 1px solid var(--page-border, #cbd5e1); border-radius: 999px; font: 11px/1.6 ui-monospace, monospace; }
.muted { color: var(--page-muted, #64748b); }
section:last-child { border-bottom: 0; }
@media (max-width: 760px) { .layout { grid-template-columns: 1fr; } nav { position: static; } }
`;

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function componentMarkup(stateHtml: string, selector: string): string {
    try {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM(`<!DOCTYPE html><body>${stateHtml}</body>`);
        const node = dom.window.document.querySelector(selector);
        return node ? node.outerHTML : '';
    } catch {
        return '';
    }
}

function keyboardHtml(entry?: WidgetCatalogEntry): string {
    if (!entry?.keyboard?.length) {
        return '<p class="muted">No component-specific keyboard override; the host keeps native activation and navigation. See the catalog for the full contract.</p>';
    }
    return `<ul>${entry.keyboard.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
}

function surfacesHtml(entry?: WidgetCatalogEntry): string {
    const lines: string[] = [];
    if (entry?.surfaces?.html) {
        lines.push(`<li><strong>DOM</strong>: ${escapeHtml(entry.surfaces.html)}</li>`);
    }
    if (entry?.surfaces?.console) {
        lines.push(`<li><strong>TUI</strong>: ${escapeHtml(entry.surfaces.console)}</li>`);
    }
    if (!lines.length) {
        lines.push('<li>Shared template emits the same roles and ARIA state in DOM and terminal hosts.</li>');
    }
    const aria = (entry?.attributes ?? []).filter(attribute => /^aria/i.test(attribute.name));
    const chips = aria.length
        ? `<ul class="chips">${aria.map(attribute => `<li>${escapeHtml(attribute.name)}</li>`).join('')}</ul>`
        : '';
    return `${chips}<ul>${lines.join('')}</ul>`;
}

export async function renderExamplesHtml(): Promise<string> {
    const entries = collectWidgetCatalog(fs, root);
    const byName = new Map(entries.map(entry => [entry.name, entry]));
    const report = await renderStateMatrix();
    const tuiStates = await renderTuiPreview(PLAYGROUND_COMPONENTS.map(component => component.selector));
    const defaultState = 'default';

    const nav = PLAYGROUND_COMPONENTS
        .map(component => `<a href="#example-${escapeHtml(component.id)}">${escapeHtml(component.label)}</a>`)
        .join('\n');

    const sections = PLAYGROUND_COMPONENTS.map(component => {
        const widget = widgetNameForPlayground(component.id);
        const entry = widget ? byName.get(widget) : undefined;
        const states = PLAYGROUND_EXAMPLE_STATES[component.id] || [defaultState];
        const summary = entry?.summary || `${component.label} component`;
        const playground = `./playground.html?component=${encodeURIComponent(component.id)}&amp;state=${encodeURIComponent(states[0])}`;
        const catalog = widget ? `./catalog.html#widget-${encodeURIComponent(widget)}` : './catalog.html';
        const tabs = states.map((state, index) => `<button type="button" data-example-state="${escapeHtml(state)}" aria-pressed="${index === 0}">${escapeHtml(state)}</button>`).join('');
        const panels = states.map((state, index) => {
            const markup = componentMarkup(report.states[state] || '', component.selector);
            const scoped = markup ? scopeStateMarkup(markup, `ex-${component.id}-${state}`) : '';
            const tui = tuiStates[state]?.[component.selector] || '';
            return `<div class="state-panel" id="example-${escapeHtml(component.id)}-state-${escapeHtml(state)}" data-example-state="${escapeHtml(state)}"${index ? ' hidden' : ''}>
<div class="grid">
    <article class="card">
        <h3>${escapeHtml(state)} · DOM</h3>
        <div class="preview">${scoped || '<p class="muted">No fixture for this state.</p>'}</div>
    </article>
    <article class="card">
        <h3>${escapeHtml(state)} · TUI</h3>
        <pre class="tui">${tui || 'No terminal fixture for this state.'}</pre>
    </article>
</div>
<p class="state-links"><a href="./playground.html?component=${encodeURIComponent(component.id)}&amp;state=${encodeURIComponent(state)}">Open ${escapeHtml(state)} in playground</a></p>
</div>`;
        }).join('\n');
        return `<section id="example-${escapeHtml(component.id)}" data-name="${escapeHtml(component.label.toLowerCase())}">
<h2>${escapeHtml(component.label)} <span class="muted">${escapeHtml(component.selector)}</span></h2>
<p>${escapeHtml(summary)}</p>
<div class="state-bar" role="group" aria-label="${escapeHtml(component.label)} states">${tabs}</div>
${panels}
<div class="meta">
    <div><h3>Keyboard</h3>${keyboardHtml(entry)}</div>
    <div><h3>A11y / surfaces</h3>${surfacesHtml(entry)}</div>
</div>
<p><a href="${playground}">Open states in playground</a> · <a href="${catalog}">Catalog metadata</a></p>
</section>`;
    }).join('\n');

    return `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>@tsdi/components/ui examples</title>
<style>${COMMON_WIDGET_CSS}${THEME_CSS}${COMPACT_CSS}${PAGE_CSS}</style>
</head>
<body>
<header>
<h1>@tsdi/components/ui examples</h1>
<p>DOM and TUI state snapshots from the real fixtures with keyboard and accessibility contracts. <a href="./playground.html">Playground</a> · <a href="./catalog.html">Catalog</a> · <a href="./catalog-states.html">State matrix</a></p>
<div class="theme-bar" role="group" aria-label="Examples theme">
    <button type="button" data-example-theme="light" aria-pressed="true">Light</button>
    <button type="button" data-example-theme="dark" aria-pressed="false">Dark</button>
    <button type="button" data-example-theme="high-contrast" aria-pressed="false">High contrast</button>
</div>
</header>
<div class="layout">
<nav aria-label="Examples">
${nav}
</nav>
<main>
${sections}
</main>
</div>
<script>
(function () {
    function activate(section, state, updateHash) {
        var buttons = Array.prototype.slice.call(section.querySelectorAll('.state-bar button[data-example-state]'));
        var panels = Array.prototype.slice.call(section.querySelectorAll('.state-panel'));
        var active = null;
        buttons.forEach(function (item) {
            item.setAttribute('aria-pressed', item.getAttribute('data-example-state') === state ? 'true' : 'false');
        });
        panels.forEach(function (panel) {
            var match = panel.getAttribute('data-example-state') === state;
            panel.hidden = !match;
            if (match) { active = panel; }
        });
        if (updateHash && active) {
            try {
                history.replaceState(null, '', location.pathname + location.search + '#' + active.id);
            } catch (error) {
                location.hash = active.id;
            }
        }
    }

    Array.prototype.slice.call(document.querySelectorAll('.state-bar')).forEach(function (bar) {
        var section = bar.closest('section');
        if (!section) { return; }
        Array.prototype.slice.call(bar.querySelectorAll('button[data-example-state]')).forEach(function (button) {
            button.addEventListener('click', function () {
                activate(section, button.getAttribute('data-example-state'), true);
            });
        });
    });

    function applyHash() {
        var id = decodeURIComponent(String(location.hash || '').replace(/^#/, ''));
        var panel = id ? document.getElementById(id) : null;
        if (!panel || !panel.classList.contains('state-panel')) { return false; }
        var section = panel.closest('section');
        if (!section) { return false; }
        activate(section, panel.getAttribute('data-example-state'), false);
        return true;
    }

    var themes = ['light', 'dark', 'high-contrast'];
    var themeButtons = Array.prototype.slice.call(document.querySelectorAll('button[data-example-theme]'));
    function setTheme(theme, updateUrl) {
        if (themes.indexOf(theme) < 0) { theme = 'light'; }
        document.documentElement.setAttribute('data-theme', theme);
        themeButtons.forEach(function (button) {
            button.setAttribute('aria-pressed', button.getAttribute('data-example-theme') === theme ? 'true' : 'false');
        });
        if (updateUrl) {
            try {
                var url = new URL(location.href);
                url.searchParams.set('theme', theme);
                history.replaceState(null, '', url.pathname + url.search + url.hash);
            } catch (error) {
                // file:// hosts may reject history updates; the preview still works.
            }
        }
    }
    themeButtons.forEach(function (button) {
        button.addEventListener('click', function () {
            setTheme(button.getAttribute('data-example-theme'), true);
        });
    });
    var params = new URLSearchParams(location.search);
    setTheme(params.get('theme') || 'light', false);
    applyHash();
    window.addEventListener('hashchange', applyHash);
})();
</script>
</body>
</html>`;
}

async function main(): Promise<void> {
    const output = process.argv[2] || join(root, 'docs', 'examples.html');
    writeFileSync(output, await renderExamplesHtml(), 'utf8');
    console.log(`examples -> ${output}`);
}

if (require.main === module) {
    main().catch(error => {
        console.error(error);
        process.exit(1);
    });
}
