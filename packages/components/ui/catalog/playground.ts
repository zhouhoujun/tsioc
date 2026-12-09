/** Components that the interactive playground can isolate from the state fixture. */
export interface PlaygroundComponent {
    id: string;
    label: string;
    selector: string;
}

/** State tabs offered by the examples page for each component. */
export const PLAYGROUND_EXAMPLE_STATES: Record<string, string[]> = {
    button: ['default', 'loading', 'disabled'],
    textfield: ['default', 'readonly', 'error'],
    select: ['default', 'selected', 'readonly', 'error'],
    autocomplete: ['default', 'selected', 'readonly', 'error'],
    'tree-select': ['default', 'selected', 'readonly', 'error'],
    cascader: ['default', 'readonly', 'error'],
    datatable: ['default', 'selected', 'loading', 'empty'],
    tabs: ['default', 'selected'],
    'menu-bar': ['default', 'open'],
    toast: ['open'],
    progress: ['default', 'loading'],
    spinner: ['default']
};

export function exampleStatesFor(id: string): string[] {
    return PLAYGROUND_EXAMPLE_STATES[id] || ['default'];
}

/** Pick the closest examples state so deep links always land on a real tab. */
export function exampleStateFor(id: string, state: string): string {
    const states = exampleStatesFor(id);
    return states.indexOf(state) >= 0 ? state : states[0];
}

export const PLAYGROUND_COMPONENTS: PlaygroundComponent[] = [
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

/** Catalog widget directory names that differ from their playground id. */
const WIDGET_ALIASES: Record<string, string> = {
    'text-field': 'textfield',
    'data-table': 'datatable'
};

export function playgroundComponentForWidget(widget: string): PlaygroundComponent | undefined {
    const id = WIDGET_ALIASES[widget] || widget;
    return PLAYGROUND_COMPONENTS.find(component => component.id === id);
}

export function widgetNameForPlayground(id: string): string | undefined {
    const alias = Object.keys(WIDGET_ALIASES).find(widget => WIDGET_ALIASES[widget] === id);
    return alias || (PLAYGROUND_COMPONENTS.some(component => component.id === id) ? id : undefined);
}
