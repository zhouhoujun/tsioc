import expect = require('expect');
import { WorkflowManagementMenuComponent } from '../src/visual/components/workflow-management-menu';

/**
 * The management menu is an event source: menu ids leave through the declared
 * EventEmitter outputs (and are consumed by the designer's bindings), never a
 * shared callback bus or a DOM click fallback.
 */
describe('Workflow management menu outputs', () => {
    it('emits theme selections on the theme output only', () => {
        const menu = new WorkflowManagementMenuComponent();
        const actions: string[] = [];
        const themes: string[] = [];
        const locales: string[] = [];
        menu.action.subscribe(id => actions.push(id));
        menu.themeChangeAction.subscribe(theme => themes.push(theme));
        menu.localeChangeAction.subscribe(locale => locales.push(locale));

        menu.menuSelect('theme:dark');
        menu.menuSelect('theme:solarized');
        menu.menuSelect('theme:high-contrast');

        expect(themes).toEqual(['dark', 'solarized', 'high-contrast']);
        expect(actions).toEqual([]);
        expect(locales).toEqual([]);
    });

    it('emits language selections on the locale output only', () => {
        const menu = new WorkflowManagementMenuComponent();
        const actions: string[] = [];
        const themes: string[] = [];
        const locales: string[] = [];
        menu.action.subscribe(id => actions.push(id));
        menu.themeChangeAction.subscribe(theme => themes.push(theme));
        menu.localeChangeAction.subscribe(locale => locales.push(locale));

        menu.menuSelect('language:zh-CN');
        menu.menuSelect('language:en');

        expect(locales).toEqual(['zh-CN', 'en']);
        expect(actions).toEqual([]);
        expect(themes).toEqual([]);
    });

    it('emits command ids on the action output', () => {
        const menu = new WorkflowManagementMenuComponent();
        const actions: string[] = [];
        const themes: string[] = [];
        const locales: string[] = [];
        menu.action.subscribe(id => actions.push(id));
        menu.themeChangeAction.subscribe(theme => themes.push(theme));
        menu.localeChangeAction.subscribe(locale => locales.push(locale));

        menu.menuSelect('plugins');
        menu.menuSelect('metrics');
        menu.menuSelect('run');

        expect(actions).toEqual(['plugins', 'metrics', 'run']);
        expect(themes).toEqual([]);
        expect(locales).toEqual([]);
    });

    it('ignores unknown theme ids instead of falling back to a command', () => {
        const menu = new WorkflowManagementMenuComponent();
        const actions: string[] = [];
        const themes: string[] = [];
        menu.action.subscribe(id => actions.push(id));
        menu.themeChangeAction.subscribe(theme => themes.push(theme));

        menu.menuSelect('theme:neon');

        expect(themes).toEqual([]);
        expect(actions).toEqual([]);
    });
});
