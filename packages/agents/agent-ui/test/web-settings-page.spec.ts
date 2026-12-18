import expect = require('expect');
import { AfterEach, BeforeEach, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { AgentModule } from '@tsdi/agent';
import { AgentConsoleComponent, AgentConsoleSessionState, AgentConsoleSettingsStore, AgentUiModule } from '../src';
import { mountAgentWebSettingsPage, type AgentWebSettingsPageHandle } from '../web-console/settings-page';

async function settle(times = 128): Promise<void> {
    for (let index = 0; index < times; index++) {
        await Promise.resolve();
    }
}

function buttonLabelText(button: Element): string {
    const label = button.querySelector('.ui-button-label');
    return (label?.textContent || button.textContent || '').trim();
}

@Suite('web settings page')
export class AgentConsoleWebSettingsPageTest {
    ctx!: ApplicationContext;
    dom!: any;
    ref!: ComponentRef<AgentConsoleComponent>;
    page!: AgentWebSettingsPageHandle;
    saved: Array<Record<string, any>> = [];

    @BeforeEach()
    async init() {
        const { JSDOM } = require('jsdom');
        this.dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.saved = [];
        this.ctx = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: DOCUMENT, useValue: this.dom.window.document },
                {
                    provide: AgentConsoleSettingsStore,
                    useValue: {
                        load: async () => ({}),
                        save: async (_workspace: string, data: Record<string, any>) => { this.saved.push(data); }
                    }
                }
            ]
        });
        this.ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        this.page = await mountAgentWebSettingsPage({
            document: this.dom.window.document,
            state: this.ctx.get(AgentConsoleSessionState)
        });
        // JSDOM drops the first synthetic KeyboardEvent dispatched on a fresh
        // document after an app bootstrap installs capture-phase keyboard
        // listeners. Prime the event path so the Esc assertion below measures
        // the popup handler, not that environment quirk.
        this.dom.window.document.dispatchEvent(new this.dom.window.KeyboardEvent('keydown', { key: 'Escape' }));
    }

    @AfterEach()
    async clean() {
        const page = this.page;
        const ctx = this.ctx;
        const dom = this.dom;
        this.page = undefined as any;
        this.ctx = undefined as any;
        this.ref = undefined as any;
        this.dom = undefined;
        await page?.dispose();
        await ctx?.close();
        dom?.window?.close?.();
    }

    protected get instance(): any {
        return this.ref.instance;
    }

    protected get state(): any {
        return this.ref.instance.sessionState;
    }

    protected get pageElement(): HTMLElement {
        return this.page.element;
    }

    protected click(element: Element): void {
        element.dispatchEvent(new this.dom.window.MouseEvent('click', { bubbles: true }));
    }

    @Test('opens as a route page with schema cards, switches and action buttons')
    async rendersPage() {
        await this.instance.openSettingsPage();
        await settle();
        const page = this.pageElement.querySelector('[data-settings-page]') as HTMLElement;
        expect(page).toBeTruthy();
        // `v-show` keeps the shell mounted; visibility is the semantic hidden state.
        expect(page.hasAttribute('hidden')).toEqual(false);
        // The browser owns `/settings` as a page; the TUI keeps the modal dialog.
        expect(page.getAttribute('role')).toEqual('region');
        expect(page.hasAttribute('aria-modal')).toEqual(false);
        expect(page.getAttribute('data-settings-surface')).toEqual('page');
        expect(page.textContent).toContain('Settings · General');
        expect(!!page.querySelector('.settings-page-sidebar')).toEqual(true);
        expect(!!page.querySelector('.settings-page-main')).toEqual(true);
        expect(page.querySelector('.settings-page-close')?.textContent || '').toContain('Back to app');
        expect(page.querySelector('.settings-page-description')?.textContent || '').toContain('Theme, language');
        expect(Array.from(page.querySelectorAll('.settings-page-sections .ui-button .tsdi-icon'))
            .map(icon => icon.getAttribute('data-icon')))
            .toEqual(['sliders', 'sparkles', 'shield', 'users', 'puzzle', 'keyboard', 'database']);
        expect(page.querySelectorAll('.ui-card').length).toBeGreaterThan(3);
        // Schema rows live inside the card body, after the title/subtitle
        // header. Projecting them ahead of the card broke the reading order
        // in the browser (value above title, body outside the card).
        const themeCard = Array.from(page.querySelectorAll('.ui-card'))
            .find(card => (card.textContent || '').includes('Theme')) as HTMLElement;
        expect(themeCard).toBeTruthy();
        expect(themeCard.querySelector('.ui-card-title')?.textContent).toContain('Theme');
        expect(themeCard.querySelector('.ui-card-body [data-settings-row="theme"]')).toBeTruthy();
        // Toggles render as switches; fixed choices render selects.
        expect(page.querySelector('[data-settings-row="thinking"] .ui-switch')).toBeTruthy();
        expect(page.querySelector('[data-settings-row="thinking"] .ui-badge')).toBeTruthy();
        expect(page.querySelector('[data-settings-row="theme"] .ui-switch')).toBeFalsy();
        const themeSelect = page.querySelector('[data-settings-row="theme"] select.settings-page-select') as HTMLSelectElement;
        expect(!!themeSelect).toEqual(true);
        expect(Array.from(themeSelect.options).map(option => option.value)).toContain(themeSelect.value);
        const sections = Array.from(page.querySelectorAll('.settings-page-sections .ui-button'))
            .map(button => buttonLabelText(button));
        expect(sections).toContain('Permissions');
        expect(sections).toContain('Data & tooling');
        expect(this.state.settingsPageOpen).toEqual(true);
        expect(this.state.settingsCenterOpen).toEqual(false);
        // The console tree keeps its terminal nodes: the page is a separate app.
        const consoleRoot = this.ref.hostView.rootNodes[0] as unknown as HTMLElement;
        expect(consoleRoot.querySelector('[data-settings-page]')).toBeFalsy();
    }

    @Test('theme is a choice row that applies immediately')
    async themeRow() {
        await this.instance.openSettingsPage();
        await settle();
        const select = this.pageElement.querySelector('[data-settings-row="theme"] select.settings-page-select') as HTMLSelectElement;
        expect(!!select).toEqual(true);
        const values = Array.from(select.options).map(option => option.value);
        expect(values).toContain('dark');
        expect(values).toContain('system');
        select.value = 'light';
        select.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        expect((this.instance as any).activeThemeName).toEqual('light');
        expect(this.state.settingsPageOpen).toEqual(true);
        const refreshed = this.pageElement.querySelector('[data-settings-row="theme"] select') as HTMLSelectElement;
        expect(refreshed.value).toEqual('light');
    }

    @Test('a select row applies the chosen option without opening a dialog')
    async selectsSetting() {
        this.state.setConsoleOptions({ transcriptWindowMessages: 40 });
        await this.instance.openSettingsPage();
        await settle();
        const row = this.pageElement.querySelector('[data-settings-row="transcriptWindow"]') as HTMLElement;
        const select = row.querySelector('select.settings-page-select') as HTMLSelectElement;
        expect(!!select).toEqual(true);
        // A choice row owns its control: no "Change" button and no dialog.
        expect(row.querySelector('.ui-button')).toBeFalsy();
        expect(row.querySelector('.settings-page-value')).toBeFalsy();
        expect(Array.from(select.options).map(option => option.value)).toEqual(['20', '40', '80', '120']);
        expect(select.value).toEqual('40');
        select.value = '80';
        select.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        expect(this.state.consoleOptions.transcriptWindowMessages).toEqual(80);
        expect(this.saved.some(patch => patch.transcriptWindowMessages === 80)).toEqual(true);
        // Picking a value keeps the routed page (and its section) in place.
        expect(this.state.settingsPageOpen).toEqual(true);
        const refreshed = this.pageElement.querySelector('[data-settings-row="transcriptWindow"] select') as HTMLSelectElement;
        expect(refreshed.value).toEqual('80');
    }

    @Test('boolean rows render switches instead of dialog buttons')
    async rendersBooleanRows() {
        await this.instance.openSettingsPage();
        await settle();
        for (const id of ['raw', 'timestamps', 'steer']) {
            const row = this.pageElement.querySelector(`[data-settings-row="${id}"]`) as HTMLElement;
            expect(!!row).toEqual(true);
            expect(row.querySelector('.ui-switch')).toBeTruthy();
            // Only the reset affordance may remain as a button; the row no
            // longer needs a "Change" dialog action.
            const buttons = Array.from(row.querySelectorAll('.ui-button'))
                .map(button => button.getAttribute('aria-label') || '');
            expect(buttons).not.toContain('Change');
        }
        this.state.setShowTimestamps(true);
        await settle();
        const row = this.pageElement.querySelector('[data-settings-row="timestamps"]') as HTMLElement;
        this.click(row.querySelector('.ui-switch') as Element);
        await settle();
        expect(this.state.showTimestamps).toEqual(false);
        expect(this.saved.some(patch => patch.showTimestamps === false)).toEqual(true);
        expect(this.state.settingsPageOpen).toEqual(true);

        // Plan/memories live in the Agents section but follow the same rule.
        const agents = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Agents') as HTMLElement;
        this.click(agents);
        await settle();
        for (const id of ['plan', 'memories']) {
            const agentRow = this.pageElement.querySelector(`[data-settings-row="${id}"]`) as HTMLElement;
            expect(!!agentRow).toEqual(true);
            expect(agentRow.querySelector('.ui-switch')).toBeTruthy();
        }
        const memories = this.pageElement.querySelector('[data-settings-row="memories"]') as HTMLElement;
        this.click(memories.querySelector('.ui-switch') as Element);
        await settle();
        expect(this.saved.some(patch => patch.memoryInjection === false)).toEqual(true);
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('a switch applies the row and keeps the page open')
    async togglesSetting() {
        const before = this.state.showThinking === true;
        await this.instance.openSettingsPage();
        await settle();
        const row = this.pageElement.querySelector('[data-settings-row="thinking"]') as HTMLElement;
        this.click(row.querySelector('.ui-switch') as Element);
        await settle();
        expect(this.state.showThinking === true).toEqual(!before);
        expect(this.state.settingsPageOpen).toEqual(true);
        expect(this.pageElement.querySelector('[data-settings-page]')).toBeTruthy();
        // The row reflects the new value after the schema rebuild.
        const refreshed = this.pageElement.querySelector('[data-settings-row="thinking"]') as HTMLElement;
        expect(refreshed.textContent || '').toContain(before ? 'hidden' : 'shown');
        // The page uses the same host persist path as the overlay: the value
        // reaches the workspace settings store (browser = settings.json + ui).
        expect(this.saved.some(patch => patch.showThinking === !before)).toEqual(true);
    }

    @Test('thinking level renders a localized select and persists the pick')
    async rendersThinkingLevelSelect() {
        await this.instance.openSettingsPage();
        await settle();
        // Thinking level lives in the Model section.
        const model = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Model') as HTMLElement;
        this.click(model);
        await settle();
        const select = this.pageElement.querySelector('[data-settings-row="thinkingLevel"] select.settings-page-select') as HTMLSelectElement;
        expect(!!select).toEqual(true);
        expect(Array.from(select.options).map(option => option.value)).toEqual(['low', 'medium', 'high', 'max']);
        expect(Array.from(select.options).map(option => (option.textContent || '').trim())).toEqual(['Low', 'Medium', 'High', 'Max']);
        select.value = 'high';
        select.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        expect((this.instance as any).modelReasoningEffort).toEqual('high');
        expect(this.saved.some(patch => patch.thinkingLevel === 'high')).toEqual(true);
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('model renders a native select with profiles and live catalog models')
    async rendersModelSelect() {
        let activated = '';
        this.instance.appRpc = {
            request: async (method: string, params: any) => {
                if (method === 'model.list') {
                    return [
                        { name: 'fast', provider: 'deepseek', model: 'deepseek-chat' },
                        { name: 'strong', provider: 'deepseek', model: 'deepseek-reasoner' }
                    ];
                }
                if (method === 'model.catalog') {
                    return {
                        provider: 'deepseek',
                        models: [
                            { id: 'deepseek-chat', name: 'DeepSeek Chat' },
                            { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner' }
                        ]
                    };
                }
                if (method === 'model.activate') {
                    activated = String(params?.name || '');
                    return { provider: 'deepseek', model: activated.split('/').pop(), modelProfile: activated };
                }
                return undefined;
            }
        };
        (this.instance as any).options.model = {
            provider: 'deepseek',
            model: 'deepseek-chat',
            defaultProfile: 'fast',
            profiles: {
                fast: { provider: 'deepseek', model: 'deepseek-chat' },
                strong: { provider: 'deepseek', model: 'deepseek-reasoner' }
            }
        };
        this.state.modelProfile = 'fast';
        await this.instance.openSettingsPage();
        await settle();
        const modelTab = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Model') as HTMLElement;
        this.click(modelTab);
        await settle();
        const select = this.pageElement.querySelector('[data-settings-row="model"] select.settings-page-select') as HTMLSelectElement;
        expect(!!select).toEqual(true);
        expect(select.value).toEqual('profile:fast');
        expect(Array.from(select.options).map(option => option.value)).toEqual(expect.arrayContaining([
            'profile:fast',
            'model:deepseek/deepseek-chat',
            'model:deepseek/deepseek-reasoner'
        ]));
        const fastSelect = this.pageElement.querySelector('[data-settings-row="fast"] select.settings-page-select') as HTMLSelectElement;
        expect(!!fastSelect).toEqual(true);
        expect(fastSelect.value).toEqual('profile:fast');
        expect(Array.from(fastSelect.options).map(option => option.value)).toEqual(['profile:fast', 'profile:strong']);
        fastSelect.value = 'profile:strong';
        fastSelect.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        expect(activated).toEqual('strong');
        const modelSelect = this.pageElement.querySelector('[data-settings-row="model"] select.settings-page-select') as HTMLSelectElement;
        modelSelect.value = 'model:deepseek/deepseek-reasoner';
        modelSelect.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        expect(activated).toEqual('deepseek/deepseek-reasoner');
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('permission choices render selects and apply in place')
    async rendersPermissionSelects() {
        await this.instance.openSettingsPage();
        await settle();
        const permissions = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Permissions') as HTMLElement;
        this.click(permissions);
        await settle();
        // Security level is a fixed choice: native select, localized option labels.
        const level = this.pageElement.querySelector('[data-settings-row="securityLevel"] select.settings-page-select') as HTMLSelectElement;
        expect(!!level).toEqual(true);
        expect(Array.from(level.options).map(option => option.value)).toEqual(['read-only', 'ask', 'auto', 'full']);
        expect(Array.from(level.options).every(option => (option.textContent || '').trim().length > 0)).toEqual(true);
        // Approval timeout applies through the same policy/persistence path.
        const timeout = this.pageElement.querySelector('[data-settings-row="approvalTimeout"] select.settings-page-select') as HTMLSelectElement;
        expect(!!timeout).toEqual(true);
        timeout.value = '60';
        timeout.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        expect(this.instance.options.policy.limits.approvalTimeoutMs).toEqual(60000);
        expect(this.saved.some(patch => patch.approvalTimeoutMs === 60000)).toEqual(true);
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('permissions section edits workspace and session approval rules in place')
    async editsApprovalRules() {
        const pickSection = (label: string): HTMLElement => Array.from(
            this.pageElement.querySelectorAll('.settings-page-sections .ui-button')
        ).find(button => buttonLabelText(button) === label) as HTMLElement;
        const findCardButton = (card: HTMLElement, label: string): HTMLElement => Array.from(
            card.querySelectorAll('.settings-integration-controls button')
        ).find(button => buttonLabelText(button) === label) as HTMLElement;

        await this.instance.openSettingsPage();
        await settle();
        this.click(pickSection('Permissions'));
        await settle();

        const cards = this.pageElement.querySelector('[data-settings-approval]') as HTMLElement;
        expect(!!cards).toEqual(true);
        const workspace = cards.querySelector('[data-settings-approval-scope="workspace"]') as HTMLElement;
        expect(!!workspace).toEqual(true);
        const rows = (): HTMLElement[] => Array.from(workspace.querySelectorAll('.settings-integration-row.has-controls')) as HTMLElement[];
        // Runtime defaults are projected as the ordered workspace list.
        expect(rows().length).toEqual(6);
        expect(rows()[0].textContent || '').toContain('ask shell.exec');

        // Add: the ordered list is appended and persisted through the same
        // policy/persistence path the terminal `/permissions rules add` uses.
        const [actionSelect, categorySelect] = Array.from(workspace.querySelectorAll('select.settings-page-select')) as HTMLSelectElement[];
        actionSelect.value = 'deny';
        actionSelect.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        categorySelect.value = 'network';
        categorySelect.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        this.click(Array.from(workspace.querySelectorAll('button')).find(button => buttonLabelText(button) === 'Add rule') as HTMLElement);
        await settle();
        const added = this.instance.options.policy.approval.requireApproval;
        expect(added.length).toEqual(7);
        expect(added[6]).toEqual({ category: 'network', action: 'deny' });
        expect(this.saved.some(patch => Array.isArray(patch.approvalRequireApproval) && patch.approvalRequireApproval.length === 7)).toEqual(true);
        expect(this.state.settingsPageOpen).toEqual(true);
        expect(rows().length).toEqual(7);
        expect(rows()[6].textContent || '').toContain('deny network');

        // Move: only the last row can move up; earlier rows expose a disabled Up.
        this.click(findCardButton(rows()[6], 'Up'));
        await settle();
        const moved = this.instance.options.policy.approval.requireApproval;
        expect(moved[5]).toEqual({ category: 'network', action: 'deny' });
        expect(moved[6]).toEqual('playwright_browser');

        // Remove drops the selected index only.
        this.click(findCardButton(workspace, 'Remove'));
        await settle();
        const removed = this.instance.options.policy.approval.requireApproval;
        expect(removed.length).toEqual(6);
        expect(removed[0]).toEqual('fs.write');

        // Reset restores the runtime defaults.
        this.click(Array.from(workspace.querySelectorAll('button')).find(button => buttonLabelText(button) === 'Reset to defaults') as HTMLElement);
        await settle();
        expect(this.instance.options.policy.approval.requireApproval).toEqual([
            'shell.exec', 'fs.write', 'fs.delete', 'sudo.exec', 'deploy', 'playwright_browser'
        ]);

        // Session scope is per tab and independent of the workspace list.
        const session = cards.querySelector('[data-settings-approval-scope="session"]') as HTMLElement;
        expect(!!session).toEqual(true);
        const sessionSelects = Array.from(session.querySelectorAll('select.settings-page-select')) as HTMLSelectElement[];
        sessionSelects[0].value = 'allow';
        sessionSelects[0].dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        sessionSelects[1].value = 'mcp';
        sessionSelects[1].dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        this.click(Array.from(session.querySelectorAll('button')).find(button => buttonLabelText(button) === 'Add rule') as HTMLElement);
        await settle();
        expect(this.state.sessionApprovalRules[this.state.sessionId]).toEqual([{ category: 'mcp', action: 'allow' }]);
        expect(this.saved.some(patch => patch.sessionApprovalRules
            && patch.sessionApprovalRules[this.state.sessionId]?.[0]?.category === 'mcp')).toEqual(true);
        expect(this.instance.options.policy.approval.requireApproval.length).toEqual(6);

        this.click(Array.from(session.querySelectorAll('button')).find(button => buttonLabelText(button) === 'Remove') as HTMLElement);
        await settle();
        expect(this.state.sessionApprovalRules[this.state.sessionId]).toBeUndefined();
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('permissions section adds and edits custom names/resource approval rules')
    async editsCustomApprovalRuleObjects() {
        const pickSection = (label: string): HTMLElement => Array.from(
            this.pageElement.querySelectorAll('.settings-page-sections .ui-button')
        ).find(button => buttonLabelText(button) === label) as HTMLElement;
        await this.instance.openSettingsPage();
        await settle();
        this.click(pickSection('Permissions'));
        await settle();
        const workspace = this.pageElement.querySelector('[data-settings-approval-scope="workspace"]') as HTMLElement;
        const selects = Array.from(workspace.querySelectorAll('select.settings-page-select')) as HTMLSelectElement[];
        selects[0].value = 'allow';
        selects[0].dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        selects[1].value = 'fs';
        selects[1].dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        const names = workspace.querySelector('.settings-approval-names') as HTMLInputElement;
        const resource = workspace.querySelector('.settings-approval-resource') as HTMLInputElement;
        names.value = 'fs.write, fs.delete';
        names.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        resource.value = 'src/**';
        resource.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        await settle();
        this.click(Array.from(workspace.querySelectorAll('button')).find(button => buttonLabelText(button) === 'Add rule') as HTMLElement);
        await settle();
        const added = this.instance.options.policy.approval.requireApproval;
        expect(added.length).toEqual(7);
        expect(added[6]).toEqual({
            category: 'fs',
            action: 'allow',
            names: ['fs.write', 'fs.delete'],
            resource: 'src/**'
        });
        expect(this.saved.some(patch => Array.isArray(patch.approvalRequireApproval)
            && patch.approvalRequireApproval[6]?.resource === 'src/**')).toEqual(true);
        const rows = (): HTMLElement[] => Array.from(workspace.querySelectorAll('.settings-integration-row.has-controls')) as HTMLElement[];
        expect(rows()[6].textContent || '').toContain('fs.write, fs.delete');
        expect(rows()[6].textContent || '').toContain('src/**');

        // Edit loads the existing object rule into the same form and updates it in place.
        this.click(Array.from(rows()[6].querySelectorAll('button')).find(button => buttonLabelText(button) === 'Edit') as HTMLElement);
        await settle();
        expect((workspace.querySelector('.settings-approval-resource') as HTMLInputElement).value).toEqual('src/**');
        const editSelects = Array.from(workspace.querySelectorAll('select.settings-page-select')) as HTMLSelectElement[];
        editSelects[0].value = 'deny';
        editSelects[0].dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        const editResource = workspace.querySelector('.settings-approval-resource') as HTMLInputElement;
        editResource.value = 'src/app.ts';
        editResource.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        await settle();
        this.click(Array.from(workspace.querySelectorAll('button')).find(button => buttonLabelText(button) === 'Save rule') as HTMLElement);
        await settle();
        const updated = this.instance.options.policy.approval.requireApproval;
        expect(updated.length).toEqual(7);
        expect(updated[6]).toEqual({
            category: 'fs',
            action: 'deny',
            names: ['fs.write', 'fs.delete'],
            resource: 'src/app.ts'
        });
        expect(this.saved.some(patch => Array.isArray(patch.approvalRequireApproval)
            && patch.approvalRequireApproval[6]?.resource === 'src/app.ts')).toEqual(true);
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('personality is a preset select that persists or clears the choice')
    async rendersPersonalitySelect() {
        await this.instance.openSettingsPage();
        await settle();
        const agents = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Agents') as HTMLElement;
        this.click(agents);
        await settle();
        const select = this.pageElement.querySelector('[data-settings-row="personality"] select.settings-page-select') as HTMLSelectElement;
        expect(!!select).toEqual(true);
        const values = Array.from(select.options).map(option => option.value);
        expect(values).toContain('concise');
        expect(values).toContain('friendly');
        expect(values).toContain('');
        expect((select.options[0].textContent || '').trim()).toEqual('None');
        select.value = 'concise';
        select.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        expect(this.instance.options.ui.personality).toEqual('concise');
        expect(this.saved.some(patch => patch.personality === 'concise')).toEqual(true);
        const cleared = this.pageElement.querySelector('[data-settings-row="personality"] select') as HTMLSelectElement;
        cleared.value = '';
        cleared.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        expect(this.instance.options.ui.personality).toBeUndefined();
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('async choice rows fill in on the routed page')
    async rendersAsyncChoiceRows() {
        const runtime: any = (this.instance as any).runtime;
        if (runtime) {
            runtime.listAgentProfiles = () => [
                { name: 'build', mode: 'primary' },
                { name: 'review', mode: 'primary', description: 'Reviewer profile' }
            ];
        }
        await this.instance.openSettingsPage();
        await settle();
        const agents = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Agents') as HTMLElement;
        this.click(agents);
        await settle();
        const archetype = this.pageElement.querySelector('[data-settings-row="archetype"] select.settings-page-select') as HTMLSelectElement;
        expect(!!archetype).toEqual(true);
        // The profile list resolves asynchronously; the page re-projects once it does.
        expect(Array.from(archetype.options).map(option => option.value)).toEqual(['build', 'review']);
        expect(archetype.value).toEqual('build');

        const permissions = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Permissions') as HTMLElement;
        this.click(permissions);
        await settle();
        const permissionTitles = Array.from(this.pageElement.querySelectorAll('.settings-page-grid .ui-card-title'))
            .map(node => (node.textContent || '').trim());
        expect(permissionTitles).toContain('Sandbox');
        expect(permissionTitles.some(title => /[{}:：]/.test(title))).toEqual(false);
        const sessionLevel = this.pageElement.querySelector('[data-settings-row="sessionSecurityLevel"] select.settings-page-select') as HTMLSelectElement;
        expect(!!sessionLevel).toEqual(true);
        expect(Array.from(sessionLevel.options).map(option => option.value)).toEqual(['', 'read-only', 'ask', 'auto', 'full']);
        expect((sessionLevel.options[0].textContent || '').trim()).toEqual('Workspace default');
        sessionLevel.value = 'auto';
        sessionLevel.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        expect(this.state.sessionSecurityLevels[this.state.sessionId]).toEqual('auto');
        const cleared = this.pageElement.querySelector('[data-settings-row="sessionSecurityLevel"] select') as HTMLSelectElement;
        cleared.value = '';
        cleared.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        expect(this.state.sessionSecurityLevels[this.state.sessionId]).toBeUndefined();
        expect(this.state.settingsPageOpen).toEqual(true);

        // The runtime sandbox mode is read asynchronously into the select.
        const sandbox = this.pageElement.querySelector('[data-settings-row="sandbox"] select.settings-page-select') as HTMLSelectElement;
        expect(!!sandbox).toEqual(true);
        expect(Array.from(sandbox.options).map(option => option.value)).toEqual(['default', 'off', 'workspace', 'network-block']);
        sandbox.value = 'workspace';
        sandbox.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        const sandboxRuntime: any = (this.instance as any).runtime;
        expect(sandboxRuntime.getSessionSandboxMode(this.state.sessionId)).toEqual('workspace');
        const refreshed = this.pageElement.querySelector('[data-settings-row="sandbox"] select') as HTMLSelectElement;
        expect(refreshed.value).toEqual('workspace');
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('delegation and MCP activation render choice rows')
    async rendersDelegationAndMcpChoices() {
        await this.instance.openSettingsPage();
        await settle();
        const runtime: any = (this.instance as any).runtime;
        runtime.setSessionDelegationMode(this.state.sessionId, 'proactive');
        const agents = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Agents') as HTMLElement;
        this.click(agents);
        await settle();
        const delegation = this.pageElement.querySelector('[data-settings-row="delegation"] select.settings-page-select') as HTMLSelectElement;
        expect(!!delegation).toEqual(true);
        expect(Array.from(delegation.options).map(option => option.value)).toEqual(['default', 'disabled', 'explicit', 'proactive']);
        expect(delegation.value).toEqual('proactive');
        delegation.value = 'disabled';
        delegation.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        expect(runtime.getSessionDelegationMode(this.state.sessionId)).toEqual('disabled');
        expect(this.state.settingsPageOpen).toEqual(true);

        this.state.tools = [
            { name: 'mcp.fs.read', active: false } as any,
            { name: 'mcp.fs.write', active: true } as any
        ];
        const activated: string[] = [];
        (this.instance as any).toolRegistry = { activateTool: async (_sessionId: string, name: string) => { activated.push(name); } };
        (this.instance as any).refreshTools = async () => undefined;
        const integrations = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Integrations') as HTMLElement;
        this.click(integrations);
        await settle();
        const activate = this.pageElement.querySelector('[data-settings-row="mcpToolActivate"] select.settings-page-select') as HTMLSelectElement;
        expect(!!activate).toEqual(true);
        expect(Array.from(activate.options).map(option => option.value)).toEqual(['mcp.fs.read']);
        activate.value = 'mcp.fs.read';
        activate.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        expect(activated).toEqual(['mcp.fs.read']);
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('integrations extension tabs filter MCP, plugins, skills and hooks')
    async integrationTabs() {
        (this.instance as any).invokeTool = async (name: string) => name === 'plugins'
            ? { plugins: [{ id: 'lint', manifest: { name: 'Lint', description: 'Lints code' }, scope: 'workspace' }] }
            : { skills: [{ id: 'review', summary: 'Review helper' }] };
        await this.instance.openSettingsPage();
        await settle();
        await this.state.settingsPageSectionAction('integrations', 'plugins');
        await settle();
        expect(this.state.settingsPageIntegrationTab).toEqual('plugins');
        const tabs = Array.from(this.pageElement.querySelectorAll('.settings-integration-tab')) as HTMLElement[];
        expect(tabs.map(tab => buttonLabelText(tab))).toEqual(['All', 'MCP', 'Plugins', 'Skills', 'Hooks']);
        const hidden = (selector: string): boolean => {
            let node = this.pageElement.querySelector(selector) as HTMLElement | null;
            while (node && node !== this.pageElement) {
                if (node.style?.display === 'none' || node.hasAttribute('hidden') || node.classList.contains('is-hidden')) {
                    return true;
                }
                node = node.parentElement;
            }
            return false;
        };
        expect(hidden('[data-integration-group="mcp"]')).toEqual(true);
        expect(hidden('[data-integration-group="plugins"]')).toEqual(false);
        expect(hidden('[data-integration-group="skills"]')).toEqual(true);
        expect(hidden('[data-integration-group="hooks"]')).toEqual(true);
        const pluginsTab = tabs.find(tab => buttonLabelText(tab) === 'Plugins') as HTMLElement;
        expect(pluginsTab.getAttribute('aria-pressed')).toEqual('true');
        const allTab = tabs.find(tab => buttonLabelText(tab) === 'All') as HTMLElement;
        this.click(allTab);
        await settle();
        expect(this.state.settingsPageIntegrationTab).toEqual('all');
        expect(hidden('[data-integration-group="mcp"]')).toEqual(false);
        expect(hidden('[data-integration-group="plugins"]')).toEqual(false);
        expect(hidden('[data-integration-group="skills"]')).toEqual(false);
        expect(hidden('[data-integration-group="hooks"]')).toEqual(false);
    }

    @Test('integrations section lists MCP tools, plugins and skills')
    async rendersIntegrationsCards() {
        this.state.tools = [
            { name: 'mcp.fs.read', active: true } as any,
            { name: 'mcp.git.status', active: false } as any,
            { name: 'shell', active: true } as any
        ];
        (this.instance as any).invokeTool = async (name: string) => name === 'plugins'
            ? { plugins: [{ id: 'lint', manifest: { name: 'Lint', description: 'Lints code' }, scope: 'workspace' }] }
            : { skills: [{ id: 'review', summary: 'Review helper' }] };
        await this.instance.openSettingsPage();
        await settle();
        const integrations = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Integrations') as HTMLElement;
        this.click(integrations);
        await settle();
        const card = this.pageElement.querySelector('.settings-page-integrations') as HTMLElement;
        expect(!!card).toEqual(true);
        const text = card.textContent || '';
        expect(text).toContain('mcp.fs.read');
        expect(text).toContain('mcp.git.status');
        expect(text).not.toContain('shell');
        expect(text).toContain('active');
        expect(text).toContain('inactive');
        expect(text).toContain('Lint');
        expect(text).toContain('Lints code');
        expect(text).toContain('review');
        expect(text).toContain('Review helper');
    }

    @Test('integrations plugins card activates and removes plugins in place')
    async pluginActions() {
        let plugins = [{ id: 'lint', manifest: { name: 'Lint', description: 'Lints code' }, scope: 'workspace' }];
        const calls: Array<{ name: string; input: any }> = [];
        this.instance.invokeTool = async (name: string, input: any) => {
            calls.push({ name, input });
            if (name !== 'plugins') {
                return { skills: [] };
            }
            if (input?.action === 'list') {
                return { plugins };
            }
            if (input?.action === 'remove') {
                plugins = plugins.filter(plugin => plugin.id !== input.id);
                return { id: input.id, removed: true };
            }
            if (input?.action === 'inspect') {
                return { plugin: plugins[0], contributions: { skills: [{ id: 'review' }] } };
            }
            return { plugin: plugins[0], contributions: {} };
        };
        const notices: string[] = [];
        this.instance.notify = (message: string) => { notices.push(message); };
        await this.instance.openSettingsPage();
        await settle();
        const integrations = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Integrations') as HTMLElement;
        this.click(integrations);
        await settle();
        const card = this.pageElement.querySelector('.settings-page-integrations') as HTMLElement;
        const row = card.querySelector('.settings-integration-row.has-controls') as HTMLElement;
        expect(!!row).toEqual(true);
        expect(row.textContent || '').toContain('Lint');
        expect((row.querySelector('.settings-integration-detail')?.textContent || '')).toEqual('Lints code');

        const findButton = (label: string): HTMLElement => Array.from(
            card.querySelectorAll('.settings-integration-controls button')
        ).find(button => buttonLabelText(button) === label) as HTMLElement;

        // Details expands the manifest/contributions inline and toggles back.
        expect(card.querySelector('.settings-integration-plugin-detail')).toBeFalsy();
        this.click(findButton('Details'));
        await settle();
        const detail = card.querySelector('.settings-integration-plugin-detail') as HTMLElement;
        expect(!!detail).toEqual(true);
        expect((detail.textContent || '')).toContain('Plugin: Lint');
        expect((detail.textContent || '')).toContain('Skills: review');
        expect(calls.some(call => call.name === 'plugins' && call.input?.action === 'inspect' && call.input?.id === 'lint')).toEqual(true);
        this.click(findButton('Details'));
        await settle();
        expect(this.pageElement.querySelector('.settings-integration-plugin-detail')).toBeFalsy();

        this.click(findButton('Activate'));
        await settle();
        expect(calls.some(call => call.name === 'plugins' && call.input?.action === 'activate' && call.input?.id === 'lint')).toEqual(true);
        expect(notices.some(message => /Plugin activated: Lint/.test(message))).toEqual(true);

        // Remove needs the danger confirmation click; the first only arms it.
        this.click(findButton('Remove'));
        await settle();
        expect(calls.some(call => call.input?.action === 'remove')).toEqual(false);
        const armed = this.pageElement.querySelector('.settings-integration-controls button.is-confirming') as HTMLElement;
        expect(!!armed).toEqual(true);
        this.click(armed);
        await settle();
        expect(calls.some(call => call.name === 'plugins' && call.input?.action === 'remove' && call.input?.id === 'lint')).toEqual(true);
        expect(notices.some(message => /Plugin removed: Lint/.test(message))).toEqual(true);
        const refreshed = this.pageElement.querySelector('.settings-page-integrations') as HTMLElement;
        expect(refreshed.textContent || '').toContain('No plugins are installed.');
        expect(refreshed.querySelector('.settings-integration-row.has-controls')).toBeFalsy();
    }

    @Test('integrations skills card expands skill instructions inline')
    async skillDetails() {
        const calls: Array<{ name: string; input: any }> = [];
        this.instance.invokeTool = async (name: string, input: any) => {
            calls.push({ name, input });
            if (name === 'skill_list') return { skills: [{ id: 'review', summary: 'Review helper' }] };
            if (name === 'read_skill') {
                // Mirrors the real tool: returns the skill definition directly.
                return {
                    id: 'review', title: 'Review helper', summary: 'Review helper',
                    promptFull: 'Read the diff carefully', metadata: { source: 'workspace' }
                };
            }
            return { plugins: [] };
        };
        await this.instance.openSettingsPage();
        await settle();
        const integrations = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Integrations') as HTMLElement;
        this.click(integrations);
        await settle();
        const row = this.pageElement.querySelector('[data-integration-group="skills"] .settings-integration-row.has-controls') as HTMLElement;
        expect(!!row).toEqual(true);
        expect(row.textContent || '').toContain('review');
        expect(row.textContent || '').toContain('Review helper');
        expect(this.pageElement.querySelector('[data-integration-group="skills"] .settings-integration-plugin-detail')).toBeFalsy();

        this.click(row.querySelector('.settings-integration-controls button') as HTMLElement);
        await settle();
        expect(calls.some(call => call.name === 'read_skill' && call.input?.name === 'review')).toEqual(true);
        const detail = this.pageElement.querySelector('[data-integration-group="skills"] .settings-integration-plugin-detail') as HTMLElement;
        expect(!!detail).toEqual(true);
        expect(detail.textContent || '').toContain('Skill: review');
        expect(detail.textContent || '').toContain('Content: Read the diff carefully');
        expect(detail.textContent || '').toContain('Source: workspace');
        expect(this.state.settingsPageOpen).toEqual(true);

        this.click(this.pageElement.querySelector('[data-integration-group="skills"] .settings-integration-controls button') as HTMLElement);
        await settle();
        expect(this.pageElement.querySelector('[data-integration-group="skills"] .settings-integration-plugin-detail')).toBeFalsy();
    }

    @Test('integrations card lists lifecycle hooks with their trust state')
    async rendersHookCards() {
        await this.instance.openSettingsPage();
        await settle();
        (this.instance as any).appRpc = {
            request: async (method: string) => method === 'hooks.list'
                ? [{ stage: 'tool.after', commands: ['npm test'], functions: ['format'] }]
                : method === 'hooks.trust.list'
                    ? [
                        { stage: 'session.start', name: 'notify.sh', trusted: false },
                        { stage: 'tool.after', name: 'lint.sh', trusted: true }
                    ]
                    : undefined
        };
        const integrations = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Integrations') as HTMLElement;
        this.click(integrations);
        await settle();
        const card = this.pageElement.querySelector('.settings-page-integrations') as HTMLElement;
        const text = card.textContent || '';
        expect(text).toContain('Lifecycle hooks');
        expect(text).toContain('session.start');
        expect(text).toContain('notify.sh');
        expect(text).toContain('untrusted');
        expect(text).toContain('tool.after');
        expect(text).toContain('lint.sh');
        expect(text).toContain('trusted');
        // The runtime summary stage that already has declared hooks is merged
        // into those rows instead of appearing twice.
        expect(text).not.toContain('npm test');
    }
}
