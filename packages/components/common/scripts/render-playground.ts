import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMMON_WIDGET_CSS } from '../src/style-manifest';
import {
    renderStateMatrix,
    scopeStateMarkup,
    STATE_MATRIX_STATES,
    STATE_MATRIX_THEMES,
    THEME_CSS,
    COMPACT_CSS
} from './state-matrix';
import { renderTuiPreview } from './tui-preview';

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

const PLAYGROUND_CSS = `
* { box-sizing: border-box; }
body { margin: 0; background: #e2e8f0; color: #0f172a; font: 14px/1.5 system-ui, sans-serif; }
header { padding: 18px 24px; background: #0f172a; color: #f8fafc; }
header h1 { margin: 0 0 4px; font-size: 20px; }
header p { margin: 0; color: #cbd5e1; }
header a { color: #7ec8ff; }
main { display: grid; grid-template-columns: minmax(260px, 320px) 1fr; gap: 18px; padding: 18px 24px 48px; align-items: start; }
.panel { background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px; }
.panel h2 { margin: 0 0 12px; font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: #475569; }
.control { display: flex; flex-direction: column; gap: 5px; margin-bottom: 11px; color: #334155; font-size: 12px; }
.control select, .control input[type="text"] { font: inherit; padding: 5px 7px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; color: #0f172a; }
.control input[type="range"] { width: 100%; }
.control-row { display: flex; align-items: center; gap: 8px; }
.control-row output { color: #64748b; font-size: 11px; }
.check { display: flex; align-items: center; gap: 7px; color: #334155; font-size: 12px; }
.stage-wrap { min-width: 0; }
.stage-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.stage-head h2 { margin: 0; font-size: 13px; color: #475569; text-transform: uppercase; letter-spacing: .06em; }
.stage-head button { font: inherit; font-size: 12px; padding: 5px 9px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; color: #334155; cursor: pointer; }
.stage { min-height: 240px; padding: 24px; border: 1px solid var(--page-border, #cbd5e1); border-radius: 12px; background: var(--page-bg, #f8fafc); color: var(--page-fg, #0f172a); overflow: auto; }
.stage-head .modes { display: inline-flex; gap: 6px; margin-left: auto; }
.stage-head .mode { font: inherit; font-size: 12px; padding: 5px 9px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; color: #334155; cursor: pointer; }
.stage-head .mode[aria-pressed="true"] { background: #0f172a; border-color: #0f172a; color: #f8fafc; }
.stage-empty { color: #64748b; font-size: 13px; }
.tui-stage {
    margin: 0;
    min-height: 240px;
    padding: 18px;
    border: 1px solid #1e293b;
    border-radius: 12px;
    background: #0b1220;
    color: #e2e8f0;
    font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
    white-space: pre;
    overflow: auto;
}
.tui-stage[hidden], .stage[hidden] { display: none; }
.event-log { margin-top: 10px; padding: 9px 11px; border-radius: 8px; background: #0f172a; color: #cbd5e1; font: 12px/1.5 ui-monospace, monospace; min-height: 2.4em; }
.hint { margin-top: 10px; color: #64748b; font-size: 12px; }
@media (max-width: 900px) { main { grid-template-columns: 1fr; } }
`;

const COMPONENTS = [
    { id: 'button', label: 'Button', selector: 'ui-button' },
    { id: 'textfield', label: 'TextField', selector: '.ui-text-field' },
    { id: 'select', label: 'Select', selector: '.select-list' },
    { id: 'autocomplete', label: 'Autocomplete', selector: '.ui-autocomplete' },
    { id: 'tree-select', label: 'TreeSelect', selector: '.ui-tree-select' },
    { id: 'cascader', label: 'Cascader', selector: '.ui-cascader' },
    { id: 'datatable', label: 'DataTable', selector: '.ui-data-table' },
    { id: 'tabs', label: 'Tabs', selector: '.tab-bar' },
    { id: 'menu-bar', label: 'MenuBar', selector: '.menu-bar' },
    { id: 'toast', label: 'Toast', selector: '.console-toast-stack' },
    { id: 'progress', label: 'Progress', selector: '.ui-progress' },
    { id: 'spinner', label: 'Spinner', selector: '.ui-spinner' }
];

export async function renderPlaygroundHtml(): Promise<string> {
    const report = await renderStateMatrix();
    const tuiStates = await renderTuiPreview(COMPONENTS.map(component => component.selector));
    const templates = STATE_MATRIX_STATES.map(state => `
    <template id="state-${state}" data-state="${state}">${scopeStateMarkup(report.states[state] || '', `pg-${state}`)}</template>`).join('');
    const tuiTemplates = STATE_MATRIX_STATES.map(state => `
    <template id="tui-state-${state}" data-state="${state}">${COMPONENTS.map(component => `
        <pre data-selector="${escapeHtml(component.selector)}">${tuiStates[state]?.[component.selector] || ''}</pre>`).join('')}</template>`).join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>@tsdi/components/common playground</title>
<style>${COMMON_WIDGET_CSS}${THEME_CSS}${COMPACT_CSS}${PLAYGROUND_CSS}</style>
</head>
<body data-theme="light">
<header>
    <h1>@tsdi/components/common playground</h1>
    <p>Pick a component, state, theme and density. CSS variables update the live preview. <a href="./catalog-states.html">State matrix</a> · <a href="./catalog.html">Catalog</a></p>
</header>
<main>
    <section class="panel" aria-label="Playground controls">
        <h2>Controls</h2>
        <label class="control">Component
            <select id="component-filter">
                ${COMPONENTS.map(component => `<option value="${component.id}">${component.label}</option>`).join('')}
            </select>
        </label>
        <label class="control">State
            <select id="state-filter">
                ${STATE_MATRIX_STATES.map(state => `<option value="${state}">${state}</option>`).join('')}
            </select>
        </label>
        <label class="control">Theme
            <select id="theme-filter">
                ${STATE_MATRIX_THEMES.map(theme => `<option value="${theme}">${theme}</option>`).join('')}
            </select>
        </label>
        <label class="check"><input type="checkbox" id="density-toggle" /> Compact density</label>
        <label class="control">Preset
            <select id="preset-filter">
                <option value="default">Default</option>
                <option value="emerald">Emerald</option>
                <option value="amber">Amber</option>
                <option value="rose">Rose</option>
                <option value="violet">Violet</option>
                <option value="custom">Custom</option>
            </select>
        </label>
        <label class="control">Accent
            <span class="control-row"><input type="color" id="accent-picker" value="#2563eb" /><output id="accent-value">#2563eb</output></span>
        </label>
        <label class="control">Radius
            <span class="control-row"><input type="range" id="radius-range" min="0" max="18" value="8" /><output id="radius-value">8px</output></span>
        </label>
        <label class="control">Control height
            <span class="control-row"><input type="range" id="control-height" min="0" max="48" step="1" value="0" /><output id="control-height-value">auto</output></span>
        </label>
        <label class="control">Control padding
            <span class="control-row"><input type="range" id="control-pad" min="0" max="20" step="1" value="0" /><output id="control-pad-value">auto</output></span>
        </label>
        <p class="hint">The preview is cloned from the real rendered state matrix, so DOM classes, ARIA and keyboard semantics are preserved. Control height/padding write the shared <code>--ui-control-*</code> tokens.</p>
    </section>
    <section class="stage-wrap">
        <div class="stage-head">
            <h2 id="preview-title">Preview</h2>
            <span class="modes" role="group" aria-label="Preview renderer">
                <button class="mode" id="view-dom" type="button" data-view="dom" aria-pressed="true">DOM</button>
                <button class="mode" id="view-tui" type="button" data-view="tui" aria-pressed="false">TUI</button>
            </span>
            <button id="copy-markup" type="button">Copy markup</button>
            <button id="copy-tokens" type="button">Copy tokens</button>
            <button id="copy-link" type="button">Copy link</button>
        </div>
        <div class="stage" id="preview" data-theme="light"></div>
        <pre class="tui-stage" id="tui-preview" hidden></pre>
        <div class="event-log" id="event-log" role="status">Preview ready.</div>
    </section>
</main>
${templates}
${tuiTemplates}
<script>
(function () {
    var components = ${JSON.stringify(COMPONENTS)};
    var componentFilter = document.getElementById('component-filter');
    var stateFilter = document.getElementById('state-filter');
    var themeFilter = document.getElementById('theme-filter');
    var densityToggle = document.getElementById('density-toggle');
    var presetFilter = document.getElementById('preset-filter');
    var accentPicker = document.getElementById('accent-picker');
    var accentValue = document.getElementById('accent-value');
    var radiusRange = document.getElementById('radius-range');
    var radiusValue = document.getElementById('radius-value');
    var controlHeight = document.getElementById('control-height');
    var controlHeightValue = document.getElementById('control-height-value');
    var controlPad = document.getElementById('control-pad');
    var controlPadValue = document.getElementById('control-pad-value');
    var preview = document.getElementById('preview');
    var tuiPreview = document.getElementById('tui-preview');
    var viewButtons = Array.prototype.slice.call(document.querySelectorAll('.mode'));
    var previewTitle = document.getElementById('preview-title');
    var eventLog = document.getElementById('event-log');
    var copyButton = document.getElementById('copy-markup');
    var copyTokens = document.getElementById('copy-tokens');
    var copyLink = document.getElementById('copy-link');
    var viewMode = 'dom';

    var presets = {
        default: { accent: '#2563eb', radius: 8 },
        emerald: { accent: '#059669', radius: 8 },
        amber: { accent: '#d97706', radius: 6 },
        rose: { accent: '#e11d48', radius: 8 },
        violet: { accent: '#7c3aed', radius: 10 }
    };

    var params = new URLSearchParams(window.location.search);
    if (params.get('component')) { componentFilter.value = params.get('component'); }
    if (params.get('state')) { stateFilter.value = params.get('state'); }
    if (params.get('theme')) { themeFilter.value = params.get('theme'); }
    if (params.get('density') === 'compact') { densityToggle.checked = true; }
    if (params.get('preset') && presets[params.get('preset')]) {
        presetFilter.value = params.get('preset');
        var preset = presets[params.get('preset')];
        accentPicker.value = preset.accent;
        radiusRange.value = preset.radius;
    }
    if (params.get('accent')) { accentPicker.value = params.get('accent'); }
    if (params.get('radius')) { radiusRange.value = params.get('radius'); }
    if (params.get('controlHeight')) { controlHeight.value = params.get('controlHeight'); }
    if (params.get('controlPad')) { controlPad.value = params.get('controlPad'); }
    if (params.get('view') === 'tui') { viewMode = 'tui'; }

    function selectedComponent() {
        return components.filter(function (item) { return item.id === componentFilter.value; })[0] || components[0];
    }

    function apply() {
        var component = selectedComponent();
        var state = stateFilter.value;
        var theme = themeFilter.value;
        var template = document.getElementById('state-' + state);
        var tuiTemplate = document.getElementById('tui-state-' + state);
        var message = '';
        preview.innerHTML = '';
        preview.setAttribute('data-theme', theme);
        if (!template) {
            message = 'No template for this state.';
        } else {
            var node = template.content.querySelector(component.selector);
            if (!node) {
                message = 'This component is not present in the ' + state + ' state.';
            } else {
                preview.appendChild(node.cloneNode(true));
            }
        }
        if (message) {
            preview.innerHTML = '<p class="stage-empty">' + message + '</p>';
        }
        if (tuiTemplate) {
            var tuiNode = tuiTemplate.content.querySelector('pre[data-selector="' + component.selector + '"]');
            if (tuiNode) {
                tuiPreview.innerHTML = tuiNode.innerHTML;
            } else {
                tuiPreview.textContent = message || 'This component is not present in the ' + state + ' state.';
            }
        } else {
            tuiPreview.textContent = message || 'No terminal preview for this state.';
        }
        preview.hidden = viewMode === 'tui';
        tuiPreview.hidden = viewMode !== 'tui';
        viewButtons.forEach(function (button) {
            button.setAttribute('aria-pressed', button.getAttribute('data-view') === viewMode ? 'true' : 'false');
        });
        var density = densityToggle.checked ? 'compact' : 'standard';
        document.documentElement.setAttribute('data-density', density);
        document.documentElement.setAttribute('data-ui-density', density);
        preview.style.setProperty('--ui-tone-bg', accentPicker.value);
        preview.style.setProperty('--ui-tone-border', accentPicker.value);
        preview.style.setProperty('--ui-focus-ring', accentPicker.value);
        preview.style.setProperty('--ui-radius', radiusRange.value + 'px');
        preview.style.setProperty('--ui-radius-md', radiusRange.value + 'px');
        if (Number(controlHeight.value) > 0) {
            preview.style.setProperty('--ui-control-height', controlHeight.value + 'px');
        } else {
            preview.style.removeProperty('--ui-control-height');
        }
        if (Number(controlPad.value) > 0) {
            preview.style.setProperty('--ui-control-pad-x', controlPad.value + 'px');
        } else {
            preview.style.removeProperty('--ui-control-pad-x');
        }
        accentValue.textContent = accentPicker.value;
        radiusValue.textContent = radiusRange.value + 'px';
        controlHeightValue.textContent = Number(controlHeight.value) > 0 ? controlHeight.value + 'px' : 'auto';
        controlPadValue.textContent = Number(controlPad.value) > 0 ? controlPad.value + 'px' : 'auto';
        previewTitle.textContent = component.label + ' · ' + state + (viewMode === 'tui' ? ' · TUI' : '');
        eventLog.textContent = 'Rendered ' + component.label + ' / ' + state + ' / ' + theme + ' / ' + density + ' / ' + viewMode.toUpperCase() + '.';
        try {
            var next = new URLSearchParams(window.location.search);
            next.set('component', component.id);
            next.set('state', state);
            next.set('theme', theme);
            next.set('density', density);
            next.set('view', viewMode);
            next.set('preset', presetFilter.value);
            next.set('accent', accentPicker.value);
            next.set('radius', radiusRange.value);
            next.set('controlHeight', controlHeight.value);
            next.set('controlPad', controlPad.value);
            window.history.replaceState(null, '', window.location.pathname + '?' + next.toString());
        } catch (error) {
            // file:// hosts may reject history updates; the preview still works.
        }
    }

    presetFilter.addEventListener('change', function () {
        var preset = presets[presetFilter.value];
        if (preset) {
            accentPicker.value = preset.accent;
            radiusRange.value = preset.radius;
        }
        apply();
    });
    accentPicker.addEventListener('input', function () {
        presetFilter.value = 'custom';
        apply();
    });
    radiusRange.addEventListener('input', function () {
        presetFilter.value = 'custom';
        apply();
    });
    [componentFilter, stateFilter, themeFilter, densityToggle, controlHeight, controlPad].forEach(function (control) {
        control.addEventListener('input', apply);
        control.addEventListener('change', apply);
    });
    viewButtons.forEach(function (button) {
        button.addEventListener('click', function () {
            viewMode = button.getAttribute('data-view') === 'tui' ? 'tui' : 'dom';
            apply();
        });
    });
    function tokenText() {
        var lines = [
            ':root {',
            '    --ui-tone-bg: ' + accentPicker.value + ';',
            '    --ui-tone-border: ' + accentPicker.value + ';',
            '    --ui-focus-ring: ' + accentPicker.value + ';',
            '    --ui-radius: ' + radiusRange.value + 'px;',
            '    --ui-radius-md: ' + radiusRange.value + 'px;'
        ];
        if (Number(controlHeight.value) > 0) {
            lines.push('    --ui-control-height: ' + controlHeight.value + 'px;');
        }
        if (Number(controlPad.value) > 0) {
            lines.push('    --ui-control-pad-x: ' + controlPad.value + 'px;');
        }
        lines.push('}');
        return lines.join('\\n');
    }
    copyButton.addEventListener('click', function () {
        var text = viewMode === 'tui' ? tuiPreview.textContent : preview.innerHTML;
        var label = viewMode === 'tui' ? 'Terminal preview copied.' : 'Preview markup copied.';
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { eventLog.textContent = label; });
        } else {
            eventLog.textContent = 'Clipboard unavailable.';
        }
    });
    copyTokens.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(tokenText()).then(function () { eventLog.textContent = 'Theme tokens copied.'; });
        } else {
            eventLog.textContent = 'Clipboard unavailable.';
        }
    });
    copyLink.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(window.location.href).then(function () { eventLog.textContent = 'Playground link copied.'; });
        } else {
            eventLog.textContent = 'Clipboard unavailable.';
        }
    });
    apply();
})();
</script>
</body>
</html>`;
}

async function main(): Promise<void> {
    const output = process.argv[2] || join(__dirname, '..', 'docs', 'playground.html');
    writeFileSync(output, await renderPlaygroundHtml(), 'utf8');
    console.log(`playground -> ${output}`);
}

if (require.main === module) {
    main().catch(error => {
        console.error(error);
        process.exit(1);
    });
}
