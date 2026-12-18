import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentWebShellComponent } from '../web/shell';
import { buildAgentWebExtensionItems } from '../web/shell-extensions';

@Suite('web shell extensions menu')
export class WebShellExtensionsTest {
    @Test('counts MCP, plugins and skills from live console state with fallbacks')
    counts() {
        const fromCatalog = buildAgentWebExtensionItems({
            mentionCatalog: [{ kind: 'skill' }, { kind: 'skill' }, { kind: 'plugin' }],
            tools: [{ name: 'mcp.server_a.list' }, { name: 'terminal' }],
            settingsPlugins: [{ id: 'ignored-because-catalog-wins' }, { id: 'second' }],
            settingsSkills: [{ id: 'ignored' }]
        }, (_key, fallback) => fallback);
        expect(fromCatalog.map(item => item.id)).toEqual(['mcp', 'plugins', 'skills']);
        expect(fromCatalog.map(item => item.count)).toEqual([1, 1, 2]);
        expect(fromCatalog.map(item => item.icon)).toEqual(['database', 'puzzle', 'sparkles']);

        const fromSettings = buildAgentWebExtensionItems({
            mentionCatalog: [],
            settingsPlugins: [{ id: 'p1' }, { id: 'p2' }],
            settingsSkills: [{ id: 's1' }],
            settingsMcpServers: [{ id: 'srv1' }, { id: 'srv2' }],
            tools: [{ name: 'mcp.one' }]
        }, (key, fallback) => (key === 'extensionsPlugins' ? 'Localized plugins' : fallback));
        expect(fromSettings.map(item => item.count)).toEqual([2, 2, 1]);
        expect(fromSettings[1].label).toEqual('Localized plugins');
    }

    @Test('openExtensions routes to the settings integrations section with the selected group')
    navigates() {
        const navigated: string[] = [];
        const router: any = { url: '/session/one', navigateByUrl: async (url: string) => { navigated.push(url); return true; } };
        const catalog: any = {};
        const workspace: any = {};
        const consoleHost: any = { command: async () => true, hasConsole: false };
        const shell = new AgentWebShellComponent(router, catalog, workspace, consoleHost, { baseUrl: 'http://rpc.local', workspace: 'test-workspace' } as any);
        shell.openExtensions('skills');
        expect(shell.sessionMenuOpen).toEqual(false);
        expect(navigated).toEqual(['/settings?section=integrations&extension=skills']);
    }
}
