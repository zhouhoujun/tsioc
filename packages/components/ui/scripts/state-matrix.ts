import { Attribute, Component, ComponentRef, ComponentsModule } from '@tsdi/components';
import { Application } from '@tsdi/core';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const COMMON_WIDGET_CSS = readFileSync(join(__dirname, '../styles.css'), 'utf8');
import { DENSITY_TOKENS } from '../common/density';
import { ButtonComponent, ButtonModule } from '../button';
import { CheckboxComponent, CheckboxModule } from '../checkbox';
import { TabsComponent, TabsModule } from '../tabs';
import { MenuBarComponent, MenuBarGroup, MenuBarModule } from '../menu-bar';
import { DataTableComponent, DataTableModule } from '../data-table';
import { AccordionComponent, AccordionModule } from '../accordion';
import { ToastProviderComponent, ToastModule } from '../toast';
import { SelectComponent, SelectModule } from '../select';
import { AutoCompleteComponent, AutoCompleteModule } from '../autocomplete';
import { InputComponent, InputModule } from '../input';
import { TreeSelectComponent, TreeSelectModule } from '../tree-select';
import { CascaderComponent, CascaderModule } from '../cascader';
import { ProgressComponent, ProgressModule } from '../progress';
import { SpinnerComponent, SpinnerModule } from '../spinner';

export const STATE_MATRIX_THEMES = ['light', 'dark', 'high-contrast'] as const;
export const STATE_MATRIX_STATES = ['default', 'focus', 'selected', 'open', 'disabled', 'loading', 'readonly', 'error', 'empty'] as const;

/** Component modules used by both the HTML matrix and the terminal preview. */
export const STATE_MATRIX_COMPONENT_MODULES = [
    ButtonModule,
    CheckboxModule,
    TabsModule,
    MenuBarModule,
    DataTableModule,
    AccordionModule,
    ToastModule,
    SelectModule,
    AutoCompleteModule,
    InputModule,
    ProgressModule,
    SpinnerModule,
    TreeSelectModule,
    CascaderModule
];

export interface StateMatrixReport {
    html: string;
    states: Record<string, string>;
    themes: string[];
}

const menuGroups: MenuBarGroup[] = [
    {
        items: [
            { id: 'run', label: 'Run' },
            { id: 'stop', label: 'Stop', disabled: true },
            {
                id: 'view', label: 'View', children: [
                    {
                        id: 'zoom', label: 'Zoom', children: [
                            { id: 'zoom:in', label: 'Zoom In' },
                            { id: 'zoom:out', label: 'Zoom Out' }
                        ]
                    }
                ]
            }
        ]
    }
];

@Component({
    selector: 'state-matrix-host',
    imports: [ButtonComponent, CheckboxComponent, TabsComponent, MenuBarComponent, DataTableComponent, AccordionComponent, ToastProviderComponent, SelectComponent, AutoCompleteComponent, InputComponent, ProgressComponent, SpinnerComponent, TreeSelectComponent, CascaderComponent],
    template: `
    <div class="state-sample">
        <div class="state-row">
            <ui-button label="Save"></ui-button>
            <ui-button label="Saving" :loading="loadingButton" loadingLabel="Saving…"></ui-button>
            <ui-button label="Disabled" disabled></ui-button>
            <ui-checkbox label="Accept" :checked="checked" :disabled="disabledCheckbox"></ui-checkbox>
        </div>
        <tabs :source="tabsSource" activeId="a">
            <tab-pane data-tab-id="a">Alpha pane</tab-pane>
            <tab-pane data-tab-id="b">Beta pane</tab-pane>
        </tabs>
        <menu-bar label="Actions" :groups="menuGroups"></menu-bar>
        <ui-input label="Name" :value="textValue" :error="textError"
            :readonly="textReadonly" :disabled="textDisabled" clearable></ui-input>
        <ui-progress label="Load" :value="progressValue" :width="10"></ui-progress>
        <ui-spinner label="Syncing" pause></ui-spinner>
        <ui-data-table ariaLabel="Runs" :columns="columns" :rows="tableRows"
            emptyLabel="No rows" :error="tableError"
            :selectedKeys="selectedRows" :loading="loadingTable" selectable></ui-data-table>
        <ui-accordion title="HTTP" :items="accordionItems" :expanded="true"></ui-accordion>
        <select-list title="Assignees" multiple searchable closable="false"
            :options="selectOptions" :values="selectValues" :maxTagCount="2"
            :loading="selectLoading" :disabled="selectDisabled"
            :readonly="selectReadonly" :invalid="selectInvalid"></select-list>
        <ui-autocomplete multiple :options="autoOptions" :values="autoValues"
            :maxTagCount="2" ariaLabel="Autocomplete tags"
            :ariaInvalid="autoError ? 'true' : ''" :readonly="autoReadonly"
            :disabled="autoDisabled"></ui-autocomplete>
        <ui-tree-select :items="treeSelectItems" :multiple="true" :checkable="true"
            :checkedIds="treeChecked" :readonly="treeReadonly" :invalid="treeInvalid"
            :disabled="treeDisabled" ariaLabel="Tree tags"></ui-tree-select>
        <ui-cascader :options="cascadeOptions" :value="cascadePath"
            :readonly="cascadeReadonly" :invalid="cascadeInvalid"
            :disabled="cascadeDisabled" ariaLabel="Region"></ui-cascader>
        <ui-toast-provider></ui-toast-provider>
    </div>`
})
export class StateMatrixHostComponent {
    @Attribute() loadingButton = false;
    @Attribute() loadingTable = false;
    @Attribute() tableError = '';
    @Attribute() checked = true;
    @Attribute() disabledCheckbox = false;
    @Attribute() selectedRows: string[] = [];
    @Attribute() selectValues: string[] = ['a', 'b'];
    @Attribute() selectLoading = false;
    @Attribute() selectDisabled = false;
    @Attribute() autoValues: string[] = ['a', 'b'];
    @Attribute() autoError = '';
    @Attribute() autoReadonly = false;
    @Attribute() autoDisabled = false;
    @Attribute() treeReadonly = false;
    @Attribute() treeInvalid = false;
    @Attribute() treeDisabled = false;
    @Attribute() cascadeReadonly = false;
    @Attribute() cascadeInvalid = false;
    @Attribute() cascadeDisabled = false;
    @Attribute() textDisabled = false;
    @Attribute() textValue = 'Ada';
    @Attribute() progressValue = 40;
    @Attribute() textError = '';
    @Attribute() textReadonly = false;
    @Attribute() selectReadonly = false;
    @Attribute() selectInvalid = false;
    @Attribute() emptyTable = false;
    selectOptions = [
        { label: 'Alpha', value: 'a' },
        { label: 'Beta', value: 'b' },
        { label: 'Gamma', value: 'c' }
    ];
    autoOptions = [
        { label: 'Alpha', value: 'a' },
        { label: 'Beta', value: 'b' },
        { label: 'Gamma', value: 'c' }
    ];
    treeChecked = ['root', 'child'];
    treeSelectItems = [
        { id: 'root', label: 'Root', children: [{ id: 'child', label: 'Child' }] }
    ];
    cascadePath = ['a', 'a1'];
    cascadeOptions = [
        { label: 'A', value: 'a', children: [{ label: 'A1', value: 'a1' }] },
        { label: 'B', value: 'b' }
    ];
    tabsSource = {
        visible: true,
        items: [
            { id: 'a', label: 'Alpha', active: true },
            { id: 'b', label: 'Beta' }
        ]
    };
    menuGroups = menuGroups;
    columns = [
        { key: 'name', label: 'Name', sortable: true },
        { key: 'status', label: 'Status' }
    ];
    rows = [
        { id: 'one', name: 'build', status: 'done' },
        { id: 'two', name: 'test', status: 'running' },
        { id: 'three', name: 'deploy', status: 'queued' }
    ];
    get tableRows() { return this.emptyTable ? [] : this.rows; }
    accordionItems = [
        { id: 'request', label: 'Request', description: 'POST /orders' },
        { id: 'response', label: 'Response', description: '200 OK' }
    ];
}

export const THEME_CSS = `
[data-theme="light"] {
    --page-bg: #f8fafc; --page-fg: #0f172a; --page-muted: #64748b; --page-card: #ffffff;
    --page-border: #cbd5e1; --ui-bg: #ffffff; --ui-fg: #0f172a; --ui-text: #0f172a;
    --ui-border: #cbd5e1; --ui-muted-fg: #64748b; --ui-panel-bg: #f8fafc;
    --ui-card-bg: #ffffff; --ui-hover-bg: #f1f5f9; --ui-selected-bg: #e0f2fe;
    --ui-tone-bg: #2563eb; --ui-tone-fg: #ffffff; --ui-tone-border: #2563eb;
    --ui-focus-ring: #2563eb; --ui-danger-fg: #dc2626; --ui-success-fg: #16a34a;
}
[data-theme="dark"] {
    --page-bg: #0f172a; --page-fg: #e2e8f0; --page-muted: #94a3b8; --page-card: #111c2e;
    --page-border: #334155; --ui-bg: #0f172a; --ui-fg: #e2e8f0; --ui-text: #e2e8f0;
    --ui-border: #475569; --ui-muted-fg: #94a3b8; --ui-panel-bg: #16233a;
    --ui-card-bg: #111c2e; --ui-hover-bg: #1e293b; --ui-selected-bg: #1e3a5f;
    --ui-tone-bg: #38bdf8; --ui-tone-fg: #082f49; --ui-tone-border: #38bdf8;
    --ui-focus-ring: #38bdf8; --ui-danger-fg: #f87171; --ui-success-fg: #4ade80;
}
[data-theme="high-contrast"] {
    --page-bg: #000000; --page-fg: #ffffff; --page-muted: #e5e5e5; --page-card: #000000;
    --page-border: #ffffff; --ui-bg: #000000; --ui-fg: #ffffff; --ui-text: #ffffff;
    --ui-border: #ffffff; --ui-muted-fg: #e5e5e5; --ui-panel-bg: #111111;
    --ui-card-bg: #000000; --ui-hover-bg: #333333; --ui-selected-bg: #1d4ed8;
    --ui-tone-bg: #ffff00; --ui-tone-fg: #000000; --ui-tone-border: #ffff00;
    --ui-focus-ring: #ffff00; --ui-danger-fg: #ff6b6b; --ui-success-fg: #6bff6b;
}
`;

export const COMPACT_CSS = `:root[data-density="compact"] { ${Object.entries(DENSITY_TOKENS.compact).map(([key, value]) => `${key}: ${value};`).join(' ')} }`;

const PAGE_CSS = `
* { box-sizing: border-box; }
body { margin: 0; background: #e2e8f0; color: #0f172a; font: 14px/1.5 system-ui, sans-serif; }
header { padding: 20px 24px; background: #0f172a; color: #f8fafc; }
header h1 { margin: 0 0 4px; font-size: 20px; }
header p { margin: 0; color: #cbd5e1; }
header a { color: #7ec8ff; }
main { padding: 20px 24px 48px; }
section.theme-section { margin-bottom: 28px; }
section.theme-section > h2 { margin: 0 0 10px; font-size: 15px; text-transform: uppercase; letter-spacing: .08em; }
.matrix-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 14px; }
.matrix-card { border: 1px solid var(--page-border); border-radius: 10px; background: var(--page-card); color: var(--page-fg); padding: 10px; overflow: hidden; }
.matrix-card > h3 { margin: 0 0 8px; font-size: 12px; letter-spacing: .05em; color: var(--page-muted); text-transform: uppercase; }
.state-sample { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
.state-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.matrix-card .ui-toast-provider,
.state-sample .ui-toast-provider { position: static; inset: auto; display: block; }
.matrix-card .ui-toast-provider .console-toast-stack,
.state-sample .ui-toast-provider .console-toast-stack { position: static; max-width: 100%; }
.matrix-card [data-matrix-focus="true"] { outline: 2px solid var(--ui-focus-ring); outline-offset: 1px; }
.matrix-card .menu-bar-popup, .matrix-card .menu-bar-submenu { position: static; max-height: none; }
.matrix-card .menu-bar-submenu.is-open { display: flex; margin-left: 14px; }
.matrix-card[hidden], .theme-section[hidden] { display: none !important; }
.matrix-controls { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin: 0 0 18px; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; background: #ffffff; }
.matrix-controls label { display: inline-flex; gap: 6px; align-items: center; font-size: 12px; color: #334155; }
.matrix-controls select { padding: 3px 6px; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff; color: #0f172a; }
.matrix-controls output { color: #475569; font-size: 12px; }
.matrix-card[data-state="disabled"] .state-sample { opacity: .9; }
.matrix-card[data-state="loading"] .state-sample { --ui-disabled-opacity: 1; }
`;

/** Scope ids/labels/radio names so 18 cards can coexist on one static page. */
export function scopeStateMarkup(markup: string, prefix: string): string {
    const idRef = /(aria-labelledby|aria-describedby|aria-controls|aria-activedescendant|aria-owns|for)="([^"]*)"/g;
    let output = markup.replace(/(\sid)="([^"]+)"/g, ` id="${prefix}-$2"`);
    output = output.replace(/\bname="([^"]*)"/g, `name="${prefix}-$1"`);
    output = output.replace(idRef, (_match, attribute: string, value: string) => {
        const ids = value.split(/\s+/).filter(Boolean).map(id => `${prefix}-${id}`).join(' ');
        return `${attribute}="${ids}"`;
    });
    return output;
}

function tick(): Promise<void> {
    return Promise.resolve().then(() => Promise.resolve());
}

export type StateMatrixCapture = (state: string, root: any) => void | Promise<void>;

/**
 * Drives the shared fixture through every state once. Both the HTML matrix and
 * the terminal preview capture the same DOM/console tree, so their state
 * semantics cannot drift apart.
 */
export async function driveStateMatrix(
    rootRef: ComponentRef<StateMatrixHostComponent>,
    capture: StateMatrixCapture
): Promise<void> {
    await rootRef.render();
    await tick();
    const host = rootRef.instance as StateMatrixHostComponent;
    const root = rootRef.hostView.rootNodes[0] as any;
    const tabs = rootRef.hostView.query(TabsComponent) as ComponentRef<TabsComponent>;
    const menu = rootRef.hostView.query(MenuBarComponent) as ComponentRef<MenuBarComponent>;
    const toast = rootRef.hostView.query(ToastProviderComponent) as ComponentRef<ToastProviderComponent>;

    const reset = async () => {
        host.loadingButton = false;
        host.loadingTable = false;
        host.tableError = '';
        host.checked = true;
        host.disabledCheckbox = false;
        host.selectedRows = [];
        host.selectValues = ['a', 'b'];
        host.autoValues = ['a', 'b'];
        host.autoError = '';
        host.autoReadonly = false;
        host.autoDisabled = false;
        host.treeReadonly = false;
        host.treeInvalid = false;
        host.treeDisabled = false;
        host.cascadeReadonly = false;
        host.cascadeInvalid = false;
        host.cascadeDisabled = false;
        host.textDisabled = false;
        host.selectLoading = false;
        host.selectDisabled = false;
        host.textValue = 'Ada';
        host.progressValue = 40;
        host.textError = '';
        host.textReadonly = false;
        host.selectReadonly = false;
        host.selectInvalid = false;
        host.emptyTable = false;
        host.tabsSource.items[0].active = true;
        host.tabsSource.items[1].active = false;
        tabs.instance.activeId = 'a';
        menu.instance.close(false);
        toast.instance.clear();
        await tick();
        const button = root.querySelector('ui-button button');
        button?.removeAttribute('data-matrix-focus');
    };

    const record = async (state: string) => {
        await tick();
        await capture(state, root);
    };

    await reset();
    await record('default');

    const focusButton = root.querySelector('ui-button button');
    focusButton?.setAttribute('data-matrix-focus', 'true');
    await record('focus');
    focusButton?.removeAttribute('data-matrix-focus');

    host.checked = false;
    host.tabsSource.items[0].active = false;
    host.tabsSource.items[1].active = true;
    tabs.instance.activeId = 'b';
    host.selectedRows = ['one'];
    host.selectValues = ['a', 'b', 'c'];
    host.autoValues = ['a', 'b', 'c'];
    await record('selected');

    await reset();
    menu.instance.open = true;
    menu.instance.activeSubmenuPath = ['view', 'zoom'];
    menu.instance.hoverSubmenuPath = ['view', 'zoom'];
    toast.instance.show('Saved', { durationMs: 0, actionLabel: 'Undo' });
    toast.instance.show('Indexed', { tone: 'success', durationMs: 0 });
    toast.instance.show('Upload failed', { tone: 'error', durationMs: 0 });
    await record('open');

    await reset();
    host.disabledCheckbox = true;
    host.selectDisabled = true;
    host.textDisabled = true;
    host.autoDisabled = true;
    host.treeDisabled = true;
    host.cascadeDisabled = true;
    await record('disabled');

    await reset();
    host.loadingButton = true;
    host.loadingTable = true;
    host.selectLoading = true;
    host.progressValue = 72;
    await record('loading');

    await reset();
    host.textReadonly = true;
    host.selectReadonly = true;
    host.autoReadonly = true;
    host.treeReadonly = true;
    host.cascadeReadonly = true;
    await record('readonly');

    await reset();
    host.textError = 'Required';
    host.tableError = 'Failed to load table data';
    host.selectInvalid = true;
    host.autoError = 'Invalid';
    host.treeInvalid = true;
    host.cascadeInvalid = true;
    await record('error');

    await reset();
    host.emptyTable = true;
    await record('empty');
}

export async function renderStateMatrix(): Promise<StateMatrixReport> {
    const { JSDOM } = require('jsdom');
    const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
    const doc = dom.window.document;
    const ctx = await Application.run(StateMatrixHostComponent, {
        deps: [
            HtmlTemplateModule,
            ComponentsModule,
            ...STATE_MATRIX_COMPONENT_MODULES
        ],
        providers: [{ provide: DOCUMENT, useValue: doc }]
    });
    try {
        const rootRef = (ctx as any).runners.getRef(StateMatrixHostComponent) as ComponentRef<StateMatrixHostComponent>;
        const states: Record<string, string> = {};
        await driveStateMatrix(rootRef, async (state, root) => {
            states[state] = root.innerHTML;
        });

        const sections = STATE_MATRIX_THEMES.map(theme => {
            const cards = STATE_MATRIX_STATES.map(state => `
        <article class="matrix-card" data-state="${state}" data-theme="${theme}">
            <h3>${state}</h3>
            ${scopeStateMarkup(states[state] || '', `${theme}-${state}`)}
        </article>`).join('');
            return `
    <section class="theme-section" data-theme-section="${theme}">
        <h2>${theme}</h2>
        <div class="matrix-grid">${cards}
        </div>
    </section>`;
        }).join('\n');

        const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>@tsdi/components/ui state matrix</title>
<style>${COMMON_WIDGET_CSS}${THEME_CSS}${COMPACT_CSS}${PAGE_CSS}</style>
</head>
<body>
<header>
<h1>@tsdi/components/ui state matrix</h1>
<p>${STATE_MATRIX_STATES.length} states × ${STATE_MATRIX_THEMES.length} themes, rendered from the real renderer-neutral components. <a href="./playground.html">Open playground</a> · <a href="./examples.html">Examples</a></p>
</header>
<main>
<div class="matrix-controls" role="toolbar" aria-label="State matrix filters">
    <label>Theme
        <select id="theme-filter">
            <option value="all">All</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="high-contrast">High contrast</option>
        </select>
    </label>
    <label>State
        <select id="state-filter">
            <option value="all">All</option>
            <option value="default">Default</option>
            <option value="focus">Focus</option>
            <option value="selected">Selected</option>
            <option value="open">Open</option>
            <option value="disabled">Disabled</option>
            <option value="loading">Loading</option>
            <option value="readonly">Readonly</option>
            <option value="error">Error</option>
            <option value="empty">Empty</option>
        </select>
    </label>
    <label><input type="checkbox" id="density-toggle"> Compact density</label>
    <output id="matrix-count" role="status"></output>
</div>
${sections}
</main>
<script>
(function () {
    var theme = document.getElementById('theme-filter');
    var state = document.getElementById('state-filter');
    var density = document.getElementById('density-toggle');
    var count = document.getElementById('matrix-count');
    function apply() {
        var selectedTheme = theme.value;
        var selectedState = state.value;
        var visible = 0;
        document.querySelectorAll('.matrix-card').forEach(function (card) {
            var show = (selectedTheme === 'all' || card.dataset.theme === selectedTheme)
                && (selectedState === 'all' || card.dataset.state === selectedState);
            card.hidden = !show;
            if (show) { visible += 1; }
        });
        document.querySelectorAll('.theme-section').forEach(function (section) {
            var any = Array.prototype.some.call(section.querySelectorAll('.matrix-card'), function (card) {
                return !card.hidden;
            });
            section.hidden = !any;
        });
        document.documentElement.dataset.density = density.checked ? 'compact' : 'standard';
        count.textContent = visible + ' card' + (visible === 1 ? '' : 's');
    }
    theme.addEventListener('change', apply);
    state.addEventListener('change', apply);
    density.addEventListener('change', apply);
    apply();
})();
</script>
</body>
</html>`;
        // Serialized renderer output keeps template indentation; generated docs
        // should stay whitespace-clean for `git diff --check`.
        return {
            html: html.replace(/[ \t]+$/gm, ''),
            states,
            themes: [...STATE_MATRIX_THEMES]
        };
    } finally {
        await ctx.close();
    }
}

/** Strip per-process id counters so visual signatures are reproducible. */
export function normalizeStateMarkup(markup: string): string {
    return markup.replace(
        /\b(id|aria-labelledby|aria-controls|aria-describedby|aria-activedescendant|for|name)="([^"]*)"/g,
        (_match, attribute: string, value: string) => `${attribute}="${value.replace(/-\d+/g, '-N')}"`
    );
}

export async function renderStateMatrixHtml(): Promise<string> {
    return (await renderStateMatrix()).html;
}
