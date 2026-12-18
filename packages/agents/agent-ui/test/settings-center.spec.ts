import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { ComponentFactory, ComponentsModule } from '@tsdi/components';
import { TuiRenderer, TuiTerminalSurface, TuiTemplateModule } from '@tsdi/components/console';
import { AgentModule } from '@tsdi/agent';
import { AgentConsoleComponent, AgentUiModule } from '../src';
import { createConsole, RuntimeStub, SchedulerStub } from './_helpers';
import { handleSettingsCenterKey, selectSettingsCenterSection } from '../src/AgentConsoleSettingsCenter';
import { AGENT_CONSOLE_SETTINGS_SECTIONS } from '../src/AgentConsoleSettingsSchema';
import { AgentConsoleSettingsCenterPanelComponent } from '../src/AgentConsoleSettingsCenterPanel';

async function settle(times = 64): Promise<void> {
    for (let index = 0; index < times; index++) {
        await Promise.resolve();
    }
}

@Suite('agent console settings center')
export class AgentConsoleSettingsCenterTest {
    private async createConsoleWithPersist(): Promise<{ component: any; state: any; persisted: any[] }> {
        const component: any = createConsole(new RuntimeStub(), new SchedulerStub());
        const persisted: any[] = [];
        component.persistSettings = async (patch: any) => { persisted.push(patch); };
        await component.onInit();
        return { component, state: component.sessionState, persisted };
    }

    @Test('/settings opens the center with the general section rows')
    async opensCenter() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        expect(state.settingsCenterOpen).toEqual(true);
        expect(state.settingsCenterSection).toEqual('general');
        expect(state.settingsCenterTitle).toEqual('Settings · General');
        const ids = state.settingsCenterRows.map((row: any) => row.id);
        expect(ids).toContain('theme');
        expect(ids).toContain('steer');
        expect(ids).toContain('touch');
        expect(state.settingsCenterRows[0].selected).toEqual(true);
    }

    @Test('settings row labels never expose raw value placeholders or separators')
    async rowLabelsAreStatic() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        for (const section of AGENT_CONSOLE_SETTINGS_SECTIONS) {
            selectSettingsCenterSection(component as any, section.id);
            await settle();
            expect(state.settingsCenterRows.length).toBeGreaterThan(0);
            for (const row of state.settingsCenterRows) {
                expect(row.label).not.toMatch(/[{}:：]/);
            }
        }
    }

    @Test('a query searches every section and shows the matching row')
    async searchQuery() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings model');
        expect(state.settingsCenterOpen).toEqual(true);
        const ids = state.settingsCenterRows.map((row: any) => row.id);
        expect(ids).toContain('model');
        expect(ids).not.toContain('theme');
        expect(state.settingsCenterTitle).toContain('search');
    }

    @Test('typing filters, escape clears the query then closes')
    async typingAndEscape() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        await handleSettingsCenterKey(component, 't', 't');
        await handleSettingsCenterKey(component, 'h', 'h');
        expect(state.settingsCenterQuery).toEqual('th');
        const ids = state.settingsCenterRows.map((row: any) => row.id);
        expect(ids).toEqual(expect.arrayContaining(['theme', 'thinking']));
        await handleSettingsCenterKey(component, 'escape');
        expect(state.settingsCenterOpen).toEqual(true);
        expect(state.settingsCenterQuery).toEqual('');
        await handleSettingsCenterKey(component, 'escape');
        expect(state.settingsCenterOpen).toEqual(false);
    }

    @Test('enter applies the selected toggle and persists it')
    async appliesToggle() {
        const { component, state, persisted } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'steer');
        expect(index).toBeGreaterThanOrEqual(0);
        state.settingsCenterIndex = index;
        await handleSettingsCenterKey(component, 'return');
        expect(state.steerMode).toEqual(true);
        expect(persisted[persisted.length - 1]).toEqual({ steerMode: true });
        // The page stays open for further edits and refreshes the value text.
        expect(state.settingsCenterOpen).toEqual(true);
        expect(state.settingsCenterRows.find((row: any) => row.id === 'steer').value).toEqual('on');
    }

    @Test('choice rows expose their options and keep the terminal picker path')
    async choiceRows() {
        const { component, state, persisted } = await this.createConsoleWithPersist();
        state.setConsoleOptions({ activityVerbosity: 'medium' });
        await component.handleCommand('/settings');
        const rows = state.settingsCenterRows;
        const activity = rows.find((row: any) => row.id === 'activity');
        // The browser renders these rows as a `<select>`; the terminal row
        // still runs `apply`, which cycles/picks through its existing path.
        expect(activity.kind).toEqual('select');
        expect((activity.options || []).map((option: any) => option.value)).toEqual(['low', 'medium', 'high']);
        state.settingsCenterIndex = rows.findIndex((row: any) => row.id === 'activity');
        await handleSettingsCenterKey(component, 'return');
        expect(state.activityVerbosity).toEqual('low');
        expect(persisted[persisted.length - 1]).toEqual({ activityVerbosity: 'low' });
        expect(state.settingsCenterOpen).toEqual(true);
        expect(state.settingsCenterRows.find((row: any) => row.id === 'activity').currentValue).toEqual('low');
    }

    @Test('the language row still applies the picked locale from the terminal')
    async languageRow() {
        const { component, state, persisted } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'language');
        expect(index).toBeGreaterThanOrEqual(0);
        state.settingsCenterIndex = index;
        component.select = async () => 'zh-CN';
        await handleSettingsCenterKey(component, 'return');
        expect(persisted[persisted.length - 1]).toEqual({ language: 'zh-CN' });
    }

    @Test('boolean rows render as switches but keep the terminal apply path')
    async booleanRows() {
        const { component, state, persisted } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        let rows = state.settingsCenterRows;
        for (const id of ['raw', 'timestamps', 'steer']) {
            const row = rows.find((item: any) => item.id === id);
            expect(row.kind).toEqual('toggle');
        }
        state.setShowTimestamps(false);
        state.settingsCenterIndex = rows.findIndex((row: any) => row.id === 'timestamps');
        await handleSettingsCenterKey(component, 'return');
        expect(state.showTimestamps).toEqual(true);
        expect(persisted[persisted.length - 1]).toEqual({ showTimestamps: true });
        state.settingsCenterIndex = rows.findIndex((row: any) => row.id === 'steer');
        await handleSettingsCenterKey(component, 'return');
        expect(state.steerMode).toEqual(true);
        expect(persisted[persisted.length - 1]).toEqual({ steerMode: true });
        // `raw` persists through its own workspace store, so only the live
        // toggle is asserted here.
        state.settingsCenterIndex = rows.findIndex((row: any) => row.id === 'raw');
        await handleSettingsCenterKey(component, 'return');
        expect(state.rawMode).toEqual(true);

        // Plan/memories live in the Agents section but are plain switches too.
        await selectSettingsCenterSection(component, 'agents');
        rows = state.settingsCenterRows;
        for (const id of ['plan', 'memories']) {
            const row = rows.find((item: any) => item.id === id);
            expect(row.kind).toEqual('toggle');
        }
        // Plan mode round-trips through the runtime and keeps the tab scope.
        state.settingsCenterIndex = rows.findIndex((row: any) => row.id === 'plan');
        await handleSettingsCenterKey(component, 'return');
        expect(state.planMode).toEqual(true);
        // Project memories default to on; the switch persists the opt-out.
        state.settingsCenterIndex = rows.findIndex((row: any) => row.id === 'memories');
        await handleSettingsCenterKey(component, 'return');
        expect(persisted[persisted.length - 1]).toEqual({ memoryInjection: false });
    }

    @Test('ctrl+r restores the declared default of a toggle')
    async resetsToggle() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'vim');
        state.settingsCenterIndex = index;
        await handleSettingsCenterKey(component, 'return');
        expect(state.vimMode).toEqual(true);
        await handleSettingsCenterKey(component, 'ctrl+r');
        expect(state.vimMode).toEqual(false);
    }

    @Test('left/right switches sections and keeps the page open')
    async switchesSections() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        await handleSettingsCenterKey(component, 'right');
        expect(state.settingsCenterSection).toEqual('model');
        expect(state.settingsCenterTitle).toContain('Model');
        expect(state.settingsCenterRows.map((row: any) => row.id)).toContain('thinkingLevel');
        await handleSettingsCenterKey(component, 'left');
        expect(state.settingsCenterSection).toEqual('general');
    }

    @Test('action rows close the page before opening their dialog')
    async actionRowClosesPage() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'theme');
        state.settingsCenterIndex = index;
        state.settingsCenterRows[index].selected = true;
        // Selecting a row that opens a picker must not stack two overlays.
        const pending = handleSettingsCenterKey(component, 'return');
        await Promise.resolve();
        await Promise.resolve();
        expect(state.settingsCenterOpen).toEqual(false);
        await state.cancelSelectMenu();
        await pending;
    }

    @Test('terminal keys reach the center before the composer')
    async terminalKeys() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        await (component as any).handleTerminalInput({ text: '', partial: false }, '\u001b[B');
        await (component as any).handleTerminalInput({ text: '', partial: false }, '\u001b[B');
        expect(state.settingsCenterRows[state.settingsCenterIndex].id).toEqual('vim');
        await (component as any).handleTerminalInput({ text: '', controlKey: 'return', partial: false }, '\r');
        expect(state.vimMode).toEqual(true);
        expect(state.settingsCenterOpen).toEqual(true);
        // reopen and check typing appends to the query instead of the composer
        await component.handleCommand('/settings');
        await (component as any).handleTerminalInput({ text: 'st', partial: false }, 'st');
        expect(state.settingsCenterQuery).toEqual('st');
        expect(state.input).toEqual('');
        expect(state.settingsCenterRows.some((row: any) => row.id === 'steer')).toEqual(true);
    }

    @Test('queue mode and transcript window rows persist their values')
    async newDisplayFields() {
        const { component, state, persisted } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        const queueIndex = state.settingsCenterRows.findIndex((row: any) => row.id === 'queueMode');
        expect(queueIndex).toBeGreaterThanOrEqual(0);
        state.settingsCenterIndex = queueIndex;
        await handleSettingsCenterKey(component, 'return');
        expect(component.options.ui.queueMode).toEqual(false);
        expect(persisted[persisted.length - 1]).toEqual({ queueMode: false });

        await component.handleCommand('/settings');
        const windowIndex = state.settingsCenterRows.findIndex((row: any) => row.id === 'transcriptWindow');
        state.settingsCenterIndex = windowIndex;
        component.select = async () => '80';
        await handleSettingsCenterKey(component, 'return');
        expect(state.consoleOptions.transcriptWindowMessages).toEqual(80);
        expect(persisted[persisted.length - 1]).toEqual({ transcriptWindowMessages: 80 });
    }

    @Test('sandbox is an async select that reflects the current tab mode')
    async sandboxRow() {
        const { component, state } = await this.createConsoleWithPersist();
        await (component as any).runtime.setSessionSandboxMode(state.sessionId, 'workspace');
        await component.handleCommand('/settings permissions');
        await settle();
        const row = state.settingsCenterRows.find((item: any) => item.id === 'sandbox');
        expect(row.kind).toEqual('select');
        expect((row.options || []).map((option: any) => option.value)).toEqual(['default', 'off', 'workspace', 'network-block']);
        expect(row.currentValue).toEqual('workspace');
    }

    @Test('delegation is an async choice row with the three modes')
    async delegationRow() {
        const { component, state } = await this.createConsoleWithPersist();
        await (component as any).runtime.setSessionDelegationMode(state.sessionId, 'proactive');
        await component.handleCommand('/settings agents');
        await settle();
        const row = state.settingsCenterRows.find((item: any) => item.id === 'delegation');
        expect(row.kind).toEqual('select');
        expect((row.options || []).map((option: any) => option.value)).toEqual(['default', 'disabled', 'explicit', 'proactive']);
        expect(row.currentValue).toEqual('proactive');
    }

    @Test('MCP activation lists the inactive tools as choices')
    async mcpActivationRow() {
        const { component, state } = await this.createConsoleWithPersist();
        state.tools = [
            { name: 'mcp.fs.read', active: false } as any,
            { name: 'mcp.fs.write', active: true } as any
        ];
        await component.handleCommand('/settings mcp');
        const row = state.settingsCenterRows.find((item: any) => item.id === 'mcpToolActivate');
        expect(row.kind).toEqual('select');
        expect((row.options || []).map((option: any) => option.value)).toEqual(['mcp.fs.read']);
        expect(row.value).toEqual('1 active');
    }

    @Test('integrations section lists MCP tools, plugins and skills')
    async integrationsCards() {
        const { component, state } = await this.createConsoleWithPersist();
        state.tools = [
            { name: 'mcp.fs.read', active: true } as any,
            { name: 'mcp.git.status', active: false } as any,
            { name: 'shell', active: true } as any
        ];
        (component as any).invokeTool = async (name: string) => name === 'plugins'
            ? { plugins: [{ id: 'lint', manifest: { name: 'Lint', description: 'Lints code' }, scope: 'workspace' }] }
            : { skills: [{ id: 'review', summary: 'Review helper' }] };
        await component.handleCommand('/settings');
        await selectSettingsCenterSection(component, 'plugins');
        await settle();
        expect(state.settingsPlugins.map((plugin: any) => plugin.name)).toEqual(['Lint']);
        expect(state.settingsPlugins[0].description).toEqual('Lints code');
        expect(state.settingsSkills.map((skill: any) => skill.id)).toEqual(['review']);
        expect(state.settingsSkills[0].summary).toEqual('Review helper');
    }

    @Test('settings page plugin action calls the plugins tool, notifies and refreshes the card')
    async pluginPageAction() {
        const { component, state } = await this.createConsoleWithPersist();
        let plugins = [{ id: 'lint', manifest: { name: 'Lint', description: 'Lints code' }, scope: 'workspace' }];
        const calls: Array<{ name: string; input: any }> = [];
        component.invokeTool = async (name: string, input: any) => {
            calls.push({ name, input });
            if (name === 'plugins' && input?.action === 'list') return { plugins };
            if (name === 'plugins' && input?.action === 'remove') {
                plugins = plugins.filter((plugin: any) => plugin.id !== input.id);
                return { id: input.id, removed: true };
            }
            if (name === 'plugins' && input?.action === 'inspect') {
                return { plugin: plugins[0], contributions: { skills: [{ id: 'review' }] } };
            }
            return { skills: [], plugin: plugins[0], contributions: {} };
        };
        const notices: string[] = [];
        component.notify = (message: string) => { notices.push(message); };
        await component.openSettingsPage();
        await settle();
        await selectSettingsCenterSection(component, 'plugins');
        await settle();
        expect(state.settingsPlugins.map((plugin: any) => plugin.name)).toEqual(['Lint']);

        const inspected = await state.settingsPagePluginAction(state.settingsPlugins[0], 'inspect');
        await settle();
        expect(inspected?.id).toEqual('lint');
        expect(inspected?.lines).toContain('Plugin: Lint');
        expect(inspected?.lines).toContain('Skills: review');
        expect(calls.some((call: any) => call.name === 'plugins' && call.input?.action === 'inspect' && call.input?.id === 'lint')).toEqual(true);

        await state.settingsPagePluginAction(state.settingsPlugins[0], 'activate');
        await settle();
        expect(calls.some((call: any) => call.name === 'plugins' && call.input?.action === 'activate' && call.input?.id === 'lint')).toEqual(true);
        expect(notices.some((message: string) => /Plugin activated: Lint/.test(message))).toEqual(true);

        await state.settingsPagePluginAction(state.settingsPlugins[0], 'remove');
        await settle();
        expect(calls.some((call: any) => call.name === 'plugins' && call.input?.action === 'remove' && call.input?.id === 'lint')).toEqual(true);
        expect(notices.some((message: string) => /Plugin removed: Lint/.test(message))).toEqual(true);
        expect(state.settingsPlugins).toEqual([]);
        expect(state.settingsPageOpen).toEqual(true);

        // A failing tool call reports an actionable notice and keeps the card.
        component.invokeTool = async () => { throw new Error('plugins root is read-only'); };
        await state.settingsPagePluginAction({ id: 'lint', name: 'Lint' }, 'activate');
        await settle();
        expect(notices.some((message: string) => /Plugin action failed: plugins root is read-only/.test(message))).toEqual(true);
    }

    @Test('settings page skill inspect reads read_skill with the skill name')
    async skillPageInspect() {
        const { component, state } = await this.createConsoleWithPersist();
        const calls: Array<{ name: string; input: any }> = [];
        component.invokeTool = async (name: string, input: any) => {
            calls.push({ name, input });
            if (name === 'skill_list') return { skills: [{ id: 'review', summary: 'Review helper' }] };
            if (name === 'read_skill') {
                // Mirrors the real tool: returns the skill definition directly.
                return {
                    id: 'review', title: 'Review helper', summary: 'Review helper',
                    promptFull: 'Read the diff carefully', metadata: { source: 'workspace' }
                };
            }
            return {};
        };
        const notices: string[] = [];
        component.notify = (message: string) => { notices.push(message); };
        await component.openSettingsPage();
        await settle();
        await selectSettingsCenterSection(component, 'skills');
        await settle();
        expect(state.settingsSkills.map((skill: any) => skill.id)).toEqual(['review']);

        const detail = await state.settingsPageSkillInspectAction(state.settingsSkills[0]);
        expect(calls.find((call: any) => call.name === 'read_skill')?.input).toEqual({ name: 'review' });
        expect(detail?.id).toEqual('review');
        expect(detail?.lines).toContain('Skill: review');
        expect(detail?.lines).toContain('Content: Read the diff carefully');
        expect(detail?.lines).toContain('Source: workspace');

        component.invokeTool = async () => { throw new Error('skill registry unavailable'); };
        const failed = await state.settingsPageSkillInspectAction(state.settingsSkills[0]);
        expect(failed).toEqual(null);
        expect(notices.some((message: string) => /Could not read skill: skill registry unavailable/.test(message))).toEqual(true);
    }

    @Test('integrations section merges declared hook trust with the runtime summary')
    async integrationHooks() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        (component as any).appRpc = {
            request: async (method: string) => method === 'hooks.list'
                ? [{ stage: 'tool.after', commands: ['npm test'], functions: [] }]
                : method === 'hooks.trust.list'
                    ? [
                        { stage: 'session.start', name: 'notify.sh', trusted: false },
                        { stage: 'tool.after', name: 'lint.sh', trusted: true }
                    ]
                    : undefined
        };
        await selectSettingsCenterSection(component, 'hooks');
        await settle();
        expect(state.settingsHooks.map((hook: any) => `${hook.stage}:${hook.detail}:${hook.trusted}`)).toEqual([
            'session.start:notify.sh:false',
            'tool.after:lint.sh:true'
        ]);
    }

    @Test('settings page hooks trust action calls hooks.trust.write and refreshes the card')
    async hooksTrustPageAction() {
        const { component, state } = await this.createConsoleWithPersist();
        let trusted = false;
        const calls: Array<{ method: string; params: any }> = [];
        component.appRpc = {
            request: async (method: string, params: any) => {
                calls.push({ method, params });
                if (method === 'hooks.list') return [];
                if (method === 'hooks.trust.list') return [{ stage: 'beforeTurn', name: 'notify', trusted }];
                if (method === 'hooks.trust.write') {
                    trusted = params?.untrust !== true;
                    return { hooks: [{ stage: 'beforeTurn', name: 'notify', trusted }], count: trusted ? 1 : 0 };
                }
                return undefined;
            }
        };
        const notices: string[] = [];
        component.notify = (message: string) => { notices.push(message); };
        await component.openSettingsPage();
        await settle();
        await selectSettingsCenterSection(component, 'hooks');
        await settle();
        expect(state.settingsHooks.map((hook: any) => hook.trusted)).toEqual([false]);

        await state.settingsPageHooksTrustAction();
        await settle();
        expect(calls.some((call: any) => call.method === 'hooks.trust.write' && call.params && Object.keys(call.params).length === 0)).toEqual(true);
        expect(notices.some((message: string) => /Trusted 1\/1 hooks\./.test(message))).toEqual(true);
        expect(state.settingsHooks.map((hook: any) => hook.trusted)).toEqual([true]);
        expect(state.settingsPageOpen).toEqual(true);

        await state.settingsPageHooksUntrustAction();
        await settle();
        expect(calls.some((call: any) => call.method === 'hooks.trust.write' && call.params?.untrust === true)).toEqual(true);
        expect(notices.some((message: string) => /Revoked trust for 1 hooks\./.test(message))).toEqual(true);
        expect(state.settingsHooks.map((hook: any) => hook.trusted)).toEqual([false]);

        component.appRpc = { request: async () => { throw new Error('hooks root is read-only'); } };
        await state.settingsPageHooksTrustAction();
        await settle();
        expect(notices.some((message: string) => /Could not trust hooks: hooks root is read-only/.test(message))).toEqual(true);
        await state.settingsPageHooksUntrustAction();
        await settle();
        expect(notices.some((message: string) => /Could not revoke hook trust: hooks root is read-only/.test(message))).toEqual(true);
    }

    @Test('keybinds section exposes the effective bindings to the web page')
    async keybindsList() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        await selectSettingsCenterSection(component, 'keybinds');
        await settle();
        expect(state.settingsCenterSection).toEqual('keybinds');
        expect(Array.isArray(state.settingsKeybinds)).toEqual(true);
        expect(state.settingsKeybinds.length).toBeGreaterThan(0);
        expect(state.settingsKeybinds.every((binding: any) => !!binding.id && !!binding.key && !!binding.action)).toEqual(true);
        expect(state.settingsKeybinds.some((binding: any) => binding.context === 'global')).toEqual(true);
    }

    @Test('theme is a choice row with every theme name')
    async themeRow() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        const row = state.settingsCenterRows.find((item: any) => item.id === 'theme');
        expect(row.kind).toEqual('select');
        const values = (row.options || []).map((option: any) => option.value);
        expect(values).toContain('dark');
        expect(values).toContain('system');
        expect(values).toContain(row.currentValue);
        state.settingsCenterIndex = state.settingsCenterRows.findIndex((item: any) => item.id === 'theme');
        component.select = async () => 'light';
        await handleSettingsCenterKey(component, 'return');
        expect(component.activeThemeName).toEqual('light');
    }

    @Test('async choice rows fill their options once the promise settles')
    async asyncChoiceRows() {
        const { component, state } = await this.createConsoleWithPersist();
        (component.runtime as any).listAgentProfiles = () => [
            { name: 'build', mode: 'primary' },
            { name: 'review', mode: 'primary', description: 'Reviewer profile' }
        ];
        await component.handleCommand('/settings');
        await selectSettingsCenterSection(component, 'agents');
        await settle();
        const archetype = state.settingsCenterRows.find((row: any) => row.id === 'archetype');
        expect(archetype.kind).toEqual('select');
        expect((archetype.options || []).map((option: any) => option.value)).toEqual(['build', 'review']);
        expect(archetype.options[1].label).toContain('Reviewer profile');
        expect(archetype.currentValue).toEqual('build');
        // The terminal path still runs the profile picker.
        state.selectAsync = async () => 'review';
        state.settingsCenterIndex = state.settingsCenterRows.findIndex((row: any) => row.id === 'archetype');
        await handleSettingsCenterKey(component, 'return');
        expect(state.activeArchetype).toEqual('review');
    }

    @Test('session security level offers workspace default and clears the override')
    async sessionSecurityLevelSelect() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings permissions');
        const row = state.settingsCenterRows.find((item: any) => item.id === 'sessionSecurityLevel');
        expect(row.kind).toEqual('select');
        expect((row.options || []).map((option: any) => option.value)).toEqual(['', 'read-only', 'ask', 'auto', 'full']);
        expect(row.options[0].label).toEqual('Workspace default');
        // Terminal Enter keeps the existing picker and stores the tab override.
        state.settingsCenterIndex = state.settingsCenterRows.findIndex((item: any) => item.id === 'sessionSecurityLevel');
        component.select = async () => 'auto';
        await handleSettingsCenterKey(component, 'return');
        expect(state.sessionSecurityLevels[state.sessionId]).toEqual('auto');
        // Clearing returns the tab to the workspace default.
        await component.handleCommand('/permissions session default');
        expect(state.sessionSecurityLevels[state.sessionId]).toBeUndefined();
        expect(state.notice).toContain('workspace default');
    }

    @Test('model is a choice row listing profiles and live catalog models')
    async modelRow() {
        const { component, state } = await this.createConsoleWithPersist();
        const calls: Array<{ method: string; params: any }> = [];
        component.appRpc = {
            request: async (method: string, params: any) => {
                calls.push({ method, params });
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
                    const model = String(params.name || '').split('/').pop();
                    return { provider: 'deepseek', model, modelProfile: params.name };
                }
                return undefined;
            }
        };
        component.options.model = {
            provider: 'deepseek',
            model: 'deepseek-chat',
            defaultProfile: 'fast',
            profiles: {
                fast: { provider: 'deepseek', model: 'deepseek-chat' },
                strong: { provider: 'deepseek', model: 'deepseek-reasoner' }
            }
        };
        state.modelProfile = 'fast';
        await component.openSettingsPage();
        await selectSettingsCenterSection(component, 'model');
        await settle();
        let row = state.settingsCenterRows.find((item: any) => item.id === 'model');
        expect(row.kind).toEqual('select');
        expect(row.currentValue).toEqual('profile:fast');
        expect((row.options || []).map((option: any) => option.value)).toEqual(expect.arrayContaining([
            'profile:fast',
            'model:deepseek/deepseek-chat',
            'model:deepseek/deepseek-reasoner'
        ]));
        const fastRow = state.settingsCenterRows.find((item: any) => item.id === 'fast');
        expect(fastRow.kind).toEqual('select');
        expect(fastRow.currentValue).toEqual('profile:fast');
        expect((fastRow.options || []).map((option: any) => option.value)).toEqual(['profile:fast', 'profile:strong']);
        await state.settingsPageValueAction('fast', 'profile:strong');
        await settle();
        expect(calls.some((call: any) => call.method === 'model.activate' && call.params?.name === 'strong')).toEqual(true);
        expect(state.modelProfile).toEqual('strong');
        await state.settingsPageValueAction('model', 'model:deepseek/deepseek-reasoner');
        await settle();
        expect(calls.some((call: any) => call.method === 'model.activate' && call.params?.name === 'deepseek/deepseek-reasoner')).toEqual(true);
        expect(state.model).toEqual('deepseek-reasoner');
        expect(state.settingsPageOpen).toEqual(true);
    }

    @Test('thinking level is a choice row that keeps the terminal picker')
    async thinkingLevelRow() {
        const { component, state, persisted } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings model');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'thinkingLevel');
        expect(index).toBeGreaterThanOrEqual(0);
        const row = state.settingsCenterRows[index];
        expect(row.kind).toEqual('select');
        expect((row.options || []).map((option: any) => option.value)).toEqual(['low', 'medium', 'high', 'max']);
        expect((row.options || []).map((option: any) => option.label)).toEqual(['Low', 'Medium', 'High', 'Max']);
        state.settingsCenterIndex = index;
        component.select = async () => 'high';
        await handleSettingsCenterKey(component, 'return');
        expect((component as any).modelReasoningEffort).toEqual('high');
        expect(persisted[persisted.length - 1]).toEqual({ thinkingLevel: 'high' });
    }

    @Test('security level is a choice row that keeps the terminal picker')
    async securityLevelRow() {
        const { component, state, persisted } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings permissions');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'securityLevel');
        expect(index).toBeGreaterThanOrEqual(0);
        const row = state.settingsCenterRows[index];
        expect(row.kind).toEqual('select');
        expect((row.options || []).map((option: any) => option.value)).toEqual(['read-only', 'ask', 'auto', 'full']);
        expect((row.options || []).every((option: any) => !!option.label)).toEqual(true);
        state.settingsCenterIndex = index;
        component.select = async () => 'auto';
        await handleSettingsCenterKey(component, 'return');
        expect(state.securityLevel).toEqual('auto');
        expect(persisted[persisted.length - 1]).toEqual({ securityLevel: 'auto' });
        // The terminal still closes the page before its picker opens.
        expect(state.settingsCenterOpen).toEqual(false);
    }

    @Test('approval timeout applies to the policy and persists milliseconds')
    async approvalTimeoutRow() {
        const { component, state, persisted } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings permissions');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'approvalTimeout');
        expect(index).toBeGreaterThanOrEqual(0);
        state.settingsCenterIndex = index;
        component.select = async () => '60';
        await handleSettingsCenterKey(component, 'return');
        expect(component.options.policy.limits.approvalTimeoutMs).toEqual(60000);
        expect(persisted[persisted.length - 1]).toEqual({ approvalTimeoutMs: 60000 });
        // The picker opened from a closed page: never stack two dialogs.
        expect(state.settingsCenterOpen).toEqual(false);
        await component.handleCommand('/settings permissions');
        const row = state.settingsCenterRows.find((item: any) => item.id === 'approvalTimeout');
        expect(row.value).toEqual('60s');
    }

    @Test('read-only shell scanner toggle applies live and persists')
    async readOnlyShellRow() {
        const { component, state, persisted } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings permissions');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'readOnlyShell');
        expect(index).toBeGreaterThanOrEqual(0);
        expect(state.settingsCenterRows[index].value).toEqual('off');
        state.settingsCenterIndex = index;
        await handleSettingsCenterKey(component, 'return');
        expect(component.options.policy.approval.readOnlyShell).toEqual(true);
        expect(persisted[persisted.length - 1]).toEqual({ readOnlyShell: true });
        expect(state.settingsCenterRows.find((row: any) => row.id === 'readOnlyShell').value).toEqual('on');
        await handleSettingsCenterKey(component, 'return');
        expect(component.options.policy.approval.readOnlyShell).toEqual(false);
        expect(persisted[persisted.length - 1]).toEqual({ readOnlyShell: false });
    }

    @Test('release highlights toggle persists the opt-out')
    async highlightsToggle() {
        const { component, state, persisted } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'highlights');
        expect(index).toBeGreaterThanOrEqual(0);
        expect(state.settingsCenterRows[index].value).toEqual('on');
        state.settingsCenterIndex = index;
        await handleSettingsCenterKey(component, 'return');
        expect(component.options.ui.highlights).toEqual(false);
        expect(persisted[persisted.length - 1]).toEqual({ highlights: false });
        expect(state.settingsCenterRows.find((row: any) => row.id === 'highlights').value).toEqual('off');
    }

    @Test('permissions section opens the approval rules panel')
    async approvalRulesRow() {        const { component, state, persisted } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings permissions');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'approvalRules');
        expect(index).toBeGreaterThanOrEqual(0);
        expect(state.settingsCenterRows[index].value).toEqual('6');
        state.settingsCenterIndex = index;
        component.select = async () => '__reset__';
        await handleSettingsCenterKey(component, 'return');
        expect(persisted[persisted.length - 1].approvalRequireApproval).toContain('shell.exec');
    }

    @Test('session security level row applies a tab override without persisting it')
    async sessionSecurityLevelRow() {
        const { component, state, persisted } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings permissions');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'sessionSecurityLevel');
        expect(index).toBeGreaterThanOrEqual(0);
        state.settingsCenterIndex = index;
        component.select = async () => 'full';
        await handleSettingsCenterKey(component, 'return');
        expect(state.securityLevel).toEqual('full');
        expect(state.sessionSecurityLevels[state.sessionId]).toEqual('full');
        expect(persisted.some((patch: any) => patch?.securityLevel)).toEqual(false);
        await component.handleCommand('/settings permissions');
        expect(state.settingsCenterRows.find((row: any) => row.id === 'sessionSecurityLevel').value).toEqual('full');
    }

    @Test('cross-session messaging is opt-in and persists from the agents section')
    async crossSessionMessagesToggle() {
        const { component, state, persisted } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings agents');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'crossSessionMessages');
        expect(index).toBeGreaterThanOrEqual(0);
        expect(state.settingsCenterRows[index].value).toEqual('off');
        state.settingsCenterIndex = index;
        await handleSettingsCenterKey(component, 'return');
        expect(state.crossSessionMessages).toEqual(true);
        expect(persisted[persisted.length - 1]).toEqual({ crossSessionMessages: true });
    }

    @Test('the workspace trust confirmation closes the page before the picker')
    async trustPickerClosesPage() {
        const { component, state } = await this.createConsoleWithPersist();
        const trusted = new Set<string>();
        (component as any).app = {
            get: () => ({ isTrusted: (workspace: string) => trusted.has(workspace), trust: (workspace: string) => trusted.add(workspace) })
        };
        state.workspace = '/w';
        await component.handleCommand('/settings trust');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'workspaceTrust');
        expect(index).toBeGreaterThanOrEqual(0);
        state.settingsCenterIndex = index;
        const opened: string[] = [];
        component.select = async (title: string) => { opened.push(title); return 'no'; };
        await handleSettingsCenterKey(component, 'return');
        expect(opened.length).toEqual(1);
        expect(state.settingsCenterOpen).toEqual(false);
        expect(trusted.size).toEqual(0);
    }

    @Test('a missing workspace trust token stays unknown instead of using the not-found sentinel')
    async missingTrustResolver() {
        const { component, state } = await this.createConsoleWithPersist();
        // Mirror `Injector.get(token, notFoundValue)`: the sentinel object is
        // returned verbatim when the token is not registered.
        (component as any).app = {
            get: (_token: any, notFound: any) => notFound
        };
        state.workspace = '/w';
        await component.handleCommand('/settings permissions');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'workspaceTrust');
        expect(index).toBeGreaterThanOrEqual(0);
        expect(state.settingsCenterRows[index].value).toEqual('unknown');
        state.settingsCenterIndex = index;
        const notices: string[] = [];
        component.notify = (message: string) => { notices.push(message); };
        await handleSettingsCenterKey(component, 'return');
        expect(notices.some(message => /trust is not available/i.test(message))).toEqual(true);
    }

    @Test('gateway-hosted settings page reads and grants workspace trust through the RPC')
    async trustPageGrant() {
        const { component, state } = await this.createConsoleWithPersist();
        let trusted = false;
        let grants = 0;
        // Browser/attach hosts talk to the gateway; a local TUI has no RPC.
        component.appRpc = { request: async () => ({ trusted }) };
        component.readSettingsWorkspaceTrust = async () => trusted;
        component.trustSettingsWorkspace = async () => { grants += 1; trusted = true; return true; };
        component.untrustSettingsWorkspace = async () => { trusted = false; return true; };
        state.workspace = '/w';
        await component.openSettingsPage();
        await settle();
        expect(state.settingsWorkspaceTrusted).toEqual(false);
        await selectSettingsCenterSection(component, 'permissions');
        await settle();
        const row = () => state.settingsCenterRows.find((item: any) => item.id === 'workspaceTrust');
        expect(row().value).toEqual('untrusted');
        component.select = async () => 'yes';
        const notices: string[] = [];
        component.notify = (message: string) => { notices.push(message); };
        await state.settingsPageTrustAction();
        await settle();
        expect(grants).toEqual(1);
        expect(state.settingsWorkspaceTrusted).toEqual(true);
        expect(row().value).toEqual('trusted');
        expect(notices.some((message: string) => /trusted/i.test(message))).toEqual(true);
        expect(state.settingsPageOpen).toEqual(true);
        await state.settingsPageTrustAction(true);
        await settle();
        expect(state.settingsWorkspaceTrusted).toEqual(false);
        expect(row().value).toEqual('untrusted');
        expect(notices.some((message: string) => /Revoked workspace trust/i.test(message))).toEqual(true);
    }

    @Test('browser workspace trust uses the project.trust_status and project.trust RPC methods')
    async trustRpcContract() {
        const { component, state } = await this.createConsoleWithPersist();
        const calls: Array<{ method: string; params: any }> = [];
        let storePath: string | undefined = '/store/trusted-projects.json';
        component.appRpc = {
            request: async (method: string, params: any) => {
                calls.push({ method, params });
                return method === 'project.trust'
                    ? { trusted: params?.untrust !== true, storePath }
                    : { trusted: false, storePath };
            }
        };
        state.workspace = '/work/project';
        expect(await component.readSettingsWorkspaceTrust()).toEqual(false);
        expect(calls[0]).toEqual({ method: 'project.trust_status', params: { workspace: '/work/project' } });
        expect(await component.trustSettingsWorkspace()).toEqual(true);
        expect(calls[1]).toEqual({ method: 'project.trust', params: { workspace: '/work/project' } });
        expect(await component.untrustSettingsWorkspace()).toEqual(true);
        expect(calls[2]).toEqual({ method: 'project.trust', params: { workspace: '/work/project', untrust: true } });
        // A gateway without a trusted-projects store answers `trusted: false`
        // with no store path; that stays unknown instead of offering a grant
        // that would fail.
        storePath = undefined;
        expect(await component.readSettingsWorkspaceTrust()).toEqual(null);
    }

    @Test('the MCP activation picker closes the page before stacking a dialog')
    async mcpPickerClosesPage() {
        const { component, state } = await this.createConsoleWithPersist();
        state.tools = [{ name: 'mcp.fs.read', active: false, activeActivation: true } as any];
        await component.handleCommand('/settings mcp');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'mcpToolActivate');
        expect(index).toBeGreaterThanOrEqual(0);
        state.settingsCenterIndex = index;
        const opened: string[] = [];
        component.select = async (title: string) => { opened.push(title); return undefined; };
        await handleSettingsCenterKey(component, 'return');
        expect(opened.length).toEqual(1);
        expect(state.settingsCenterOpen).toEqual(false);
    }

    @Test('the section strip switches sections and delegates clicks')
    async sectionStrip() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        expect(typeof state.settingsCenterSectionPickAction).toEqual('function');
        selectSettingsCenterSection(component, 'permissions');
        expect(state.settingsCenterSection).toEqual('permissions');
        expect(state.settingsCenterRows.some((row: any) => row.id === 'workspaceTrust')).toEqual(true);

        const panel = new AgentConsoleSettingsCenterPanelComponent(state, undefined);
        const picked: string[] = [];
        state.settingsCenterSectionPickAction = (id: string) => { picked.push(id); };
        panel.pickSection('data');
        expect(picked).toEqual(['data']);
        expect(panel.sectionEntries.find(entry => entry.active)?.id).toEqual('permissions');
    }

    @Test('message page size applies to the console options and persists')
    async pagerSizeRow() {
        const { component, state, persisted } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        const index = state.settingsCenterRows.findIndex((row: any) => row.id === 'pagerSize');
        expect(index).toBeGreaterThanOrEqual(0);
        state.settingsCenterIndex = index;
        component.select = async () => '10';
        await handleSettingsCenterKey(component, 'return');
        expect(state.consoleOptions.messageSelectionPageSize).toEqual(10);
        expect(persisted[persisted.length - 1]).toEqual({ messageSelectionPageSize: 10 });
    }

    @Test('search results name the section each row belongs to')
    async searchResultsCarrySection() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings trust');
        const row = state.settingsCenterRows.find((item: any) => item.id === 'workspaceTrust');
        expect(row).toBeTruthy();
        expect(row.description).toContain('Permissions');
    }

    @Test('/settings menu still opens the classic tab menu')
    async classicMenuFallback() {
        const { component, state } = await this.createConsoleWithPersist();
        const pending = component.handleCommand('/settings menu');
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(state.selectMenu?.title).toEqual('Settings');
        expect(state.settingsCenterOpen).toEqual(false);
        if (state.selectMenu) {
            await state.cancelSelectMenu();
        }
        await pending.catch(() => undefined);
    }

    @Test('the browser settings surface opens the routed page instead of the overlay')
    async pageSurface() {
        const { component, state } = await this.createConsoleWithPersist();
        state.setConsoleOptions({ settingsSurface: 'page' });
        await component.handleCommand('/settings thinking');
        expect(state.settingsPageOpen).toEqual(true);
        expect(state.settingsCenterOpen).toEqual(false);
        expect(state.settingsCenterRows.some((row: any) => row.id === 'thinking')).toEqual(true);
    }

    @Test('the routed settings page keeps its document title while the console updates title')
    async pageSettingsTitleGuard() {
        const { component, state } = await this.createConsoleWithPersist();
        state.setConsoleOptions({ settingsSurface: 'page' });
        const previousDocument = (globalThis as any).document;
        const fakeDocument = { title: 'Settings · TSDI Agent' };
        (globalThis as any).document = fakeDocument;
        try {
            state.workspace = '/w';
            state.settingsPageOpen = true;
            (component as any).lastTerminalTitle = '';
            (component as any).updateTerminalTitle();
            expect(fakeDocument.title).toEqual('Settings · TSDI Agent');
            state.settingsPageOpen = false;
            (component as any).lastTerminalTitle = '';
            (component as any).updateTerminalTitle();
            expect(fakeDocument.title).not.toEqual('Settings · TSDI Agent');
            expect(fakeDocument.title.length).toBeGreaterThan(0);
        } finally {
            (globalThis as any).document = previousDocument;
        }
    }

    @Test('a narrow dialog pages its section strip with arrows')
    async sectionStripPages() {
        const { component, state } = await this.createConsoleWithPersist();
        await component.handleCommand('/settings');
        state.tabStripColumns = 80;
        const panel = new AgentConsoleSettingsCenterPanelComponent(state, undefined);
        const ids = () => panel.sectionEntries.map(entry => entry.id);
        const allIds = AGENT_CONSOLE_SETTINGS_SECTIONS.map(section => section.id);

        expect(panel.sectionArrowsVisible).toEqual(true);
        expect(panel.sectionScrollBackDisabled).toEqual(true);
        expect(panel.sectionScrollForwardDisabled).toEqual(false);
        expect(ids()).not.toContain('data');

        panel.scrollSectionsForward();
        expect(ids()).toContain('data');
        expect(panel.sectionScrollBackDisabled).toEqual(false);
        expect(panel.sectionScrollForwardDisabled).toEqual(true);

        // A short last page still pages back to a full page.
        panel.scrollSectionsBack();
        expect(ids()[0]).toEqual('general');
        expect(ids().length).toBeGreaterThan(1);
        expect(panel.sectionScrollBackDisabled).toEqual(true);

        // The dialog frame is capped at 96 columns; with the split
        // integration sections the strip keeps paging on wide terminals.
        state.tabStripColumns = 120;
        expect(panel.sectionArrowsVisible).toEqual(true);
        expect(ids()).toContain('general');
        expect(ids()).not.toContain('data');

        // Selecting a section abandons the manual page and follows it.
        state.tabStripColumns = 80;
        panel.scrollSectionsForward();
        expect(ids()).not.toContain('general');
        selectSettingsCenterSection(component, 'data');
        expect(ids()).toContain('data');
        expect(panel.sectionEntries.find(entry => entry.active)?.id).toEqual('data');
        expect(panel.sectionScrollForwardDisabled).toEqual(true);
    }

    @Test('terminal clicks page the dialog section strip')
    async sectionStripTerminalClick() {
        const ctx = await Application.run(AgentModule, { deps: [AgentUiModule, TuiTemplateModule, ComponentsModule] });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.get(ComponentFactory).create(AgentConsoleComponent, { injector: ctx });
            await ref.render();
            const component: any = ref.instance;
            const state: any = component.sessionState;
            state.tabStripColumns = 80;
            await component.handleCommand('/settings');
            for (let index = 0; index < 32; index += 1) {
                await Promise.resolve();
            }
            surface = new TuiTerminalSurface({
                renderer: ctx.get(TuiRenderer),
                root: ref.elementRef.nativeElement,
                width: 80,
                height: 30,
                nativeScrollback: false,
                scrollViewport: true,
                scrollRegionId: 'transcript',
                footerRegionId: 'footer',
                output: { write() { /* noop */ } }
            });
            surface.render();
            const stripRowIndex = () => (surface!.lastRenderedLines || []).findIndex(line =>
                String(line).replace(/\x1b\[[0-9;]*m/g, '').includes('‹'));
            const stripRow = () => String((surface!.lastRenderedLines || [])[stripRowIndex()] || '').replace(/\x1b\[[0-9;]*m/g, '');
            expect(stripRow()).toContain('‹');
            expect(stripRow()).toContain('General');
            expect(stripRow()).not.toContain('Data & tooling');

            const target = (className: string) => surface!.clickTargets.find(entry =>
                String((entry.node as any)?.getAttribute?.('class') || '').includes(className) && entry.y === stripRowIndex());
            const forward = target('settings-section-scroll-forward');
            expect(!!forward).toEqual(true);
            surface.dispatchMouse({ button: 0, x: forward!.x + 1, y: forward!.y + 1, release: false });
            surface.dispatchMouse({ button: 0, x: forward!.x + 1, y: forward!.y + 1, release: true });
            for (let index = 0; index < 16; index += 1) {
                await Promise.resolve();
            }
            surface.render();
            expect(stripRow()).toContain('Data & tooling');

            const back = target('settings-section-scroll-back');
            expect(!!back).toEqual(true);
            surface.dispatchMouse({ button: 0, x: back!.x + 1, y: back!.y + 1, release: false });
            surface.dispatchMouse({ button: 0, x: back!.x + 1, y: back!.y + 1, release: true });
            for (let index = 0; index < 16; index += 1) {
                await Promise.resolve();
            }
            surface.render();
            expect(stripRow()).toContain('General');
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }
}
