/** Components that the interactive playground can isolate from the state fixture. */
export interface PlaygroundComponent {
    id: string;
    label: string;
    selector: string;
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
