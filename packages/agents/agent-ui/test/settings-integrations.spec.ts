import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { activateMcpTool, managePlugins } from '../src/SettingsIntegrationActions';
import { describeWorkspaceTrust, revokeWorkspaceTrust, trustWorkspace } from '../src/SettingsWorkspaceTrust';
import { showHooksDetail, showPluginDetail, showSkillsDetail } from '../src/SettingsDetailViews';

function createHost(overrides: any = {}): any {
    const calls: any[] = [];
    const notifications: string[] = [];
    const overlays: Array<{ title: string; lines: string[]; back?: () => void }> = [];
    const queued = [...(overrides.selectQueue || [])];
    return {
        calls,
        notifications,
        overlays,
        translator: undefined,
        state: {
            sessionId: 's1',
            openTextOverlay: (title: string, lines: string[], _visible?: number, back?: () => void) => { overlays.push({ title, lines, back }); },
            tools: [
                { name: 'mcp.fs.read', active: false },
                { name: 'mcp.fs.write', active: true }
            ]
        },
        options: {},
        activeThemeName: 'dark',
        yoloMode: false,
        modelReasoningEffort: 'medium',
        select: async () => queued.shift(),
        notify: (message: string) => { notifications.push(message); },
        persistSettings: async () => undefined,
        invokeTool: async (name: string, input: any) => {
            calls.push({ name, input });
            if (input?.action === 'list') {
                return { plugins: [{ id: 'p1', scope: 'workspace', manifest: { name: 'Demo', description: 'demo plugin' } }] };
            }
            return {};
        },
        refreshTools: async () => { calls.push({ name: 'refreshTools' }); },
        appRpc: {
            request: async (method: string, params: any) => {
                calls.push({ method, params });
                return {};
            }
        },
        rpcRequestContext: () => ({ requestId: 'r1' }),
        ...overrides
    };
}

@Suite('agent console settings integrations')
export class SettingsIntegrationsTest {
    @Test('activates a plugin through the plugins tool')
    async activatesPlugin() {
        const host = createHost({ selectQueue: ['p1', 'activate'] });
        await managePlugins(host);
        expect(host.calls).toEqual([
            { name: 'plugins', input: { action: 'list' } },
            { name: 'plugins', input: { action: 'activate', id: 'p1' } }
        ]);
        expect(host.notifications[0]).toContain('Demo');
    }

    @Test('removes a plugin only after the confirmation picker')
    async removesPluginWithConfirmation() {
        const host = createHost({ selectQueue: ['p1', 'remove', 'no'] });
        await managePlugins(host);
        expect(host.calls.filter((call: any) => call.input?.action === 'remove')).toEqual([]);

        const confirmed = createHost({ selectQueue: ['p1', 'remove', 'yes'] });
        await managePlugins(confirmed);
        expect(confirmed.calls).toContainEqual({ name: 'plugins', input: { action: 'remove', id: 'p1' } });
    }

    @Test('activates an inactive MCP tool through app RPC and refreshes tools')
    async activatesMcpTool() {
        const host = createHost({ selectQueue: ['mcp.fs.read'] });
        await activateMcpTool(host);
        expect(host.calls).toContainEqual({
            method: 'tools.activate',
            params: { sessionId: 's1', name: 'mcp.fs.read' }
        });
        expect(host.calls).toContainEqual({ name: 'refreshTools' });
        expect(host.notifications[0]).toContain('mcp.fs.read');
    }

    @Test('reports when every MCP tool is already active')
    async noInactiveMcpTools() {
        const host = createHost();
        host.state.tools = [{ name: 'mcp.fs.read', active: true }];
        await activateMcpTool(host);
        expect(host.calls).toEqual([]);
        expect(host.notifications[0]).toContain('already active');
    }

    @Test('workspace trust is reported and granted only after confirmation')
    async workspaceTrust() {
        const trusted = new Set<string>();
        const resolver = {
            isTrusted: (workspace: string) => trusted.has(workspace),
            trust: (workspace: string) => { trusted.add(workspace); },
            untrust: (workspace: string) => trusted.delete(workspace)
        };
        const host = createHost({ selectQueue: ['no'] });
        host.app = { get: () => resolver };
        host.state.workspace = '/w';
        expect(describeWorkspaceTrust(host)).toEqual('untrusted');
        await trustWorkspace(host);
        expect(trusted.size).toEqual(0);

        host.select = async () => 'yes';
        await trustWorkspace(host);
        expect(trusted.has('/w')).toEqual(true);
        expect(describeWorkspaceTrust(host)).toEqual('trusted');
        expect(host.notifications[host.notifications.length - 1]).toContain('/w');

        host.select = async () => 'yes';
        await revokeWorkspaceTrust(host);
        expect(trusted.has('/w')).toEqual(false);
        expect(describeWorkspaceTrust(host)).toEqual('untrusted');
        expect(host.notifications[host.notifications.length - 1]).toContain('/w');
    }

    @Test('skills open a scrollable detail overlay with a back link')
    async skillsDetail() {
        const host = createHost({ selectQueue: ['code-review'] });
        host.invokeTool = async (name: string, input: any) => {
            host.calls.push({ name, input });
            if (name === 'skill_list') {
                return { skills: [{ id: 'code-review', title: 'Code review', summary: 'review diffs', category: 'code' }] };
            }
            if (name === 'read_skill') {
                // `read_skill` takes `name` (the skill id); an `id` payload is
                // rejected by the real tool and used to fall back to a summary.
                return input?.name === 'code-review'
                    ? { id: 'code-review', title: 'Code review', summary: 'review diffs', promptFull: 'Review the diff carefully', metadata: { source: 'workspace' } }
                    : {};
            }
            return {};
        };
        await showSkillsDetail(host);
        expect(host.overlays.length).toEqual(1);
        expect(host.overlays[0].title).toContain('code-review');
        expect(host.calls.find((call: any) => call.name === 'read_skill')?.input).toEqual({ name: 'code-review' });
        expect(host.overlays[0].lines.join('\n')).toContain('Code review');
        expect(host.overlays[0].lines.join('\n')).toContain('Content: Review the diff carefully');
        expect(host.overlays[0].lines.join('\n')).toContain('Source: workspace');
        // Skills keep a back link to the picker so Esc returns to the list.
        expect(typeof host.overlays[0].back).toEqual('function');
    }

    @Test('hooks render their registered stages in the detail overlay')
    async hooksDetail() {
        const host = createHost();
        host.appRpc = {
            request: async (method: string) => {
                host.calls.push({ method });
                if (method === 'hooks.trust.list') {
                    return [
                        { stage: 'beforeTurn', name: 'npm test', trusted: true },
                        { stage: 'beforeTurn', name: 'npm run lint', trusted: false }
                    ];
                }
                return [{ stage: 'beforeTurn', commands: ['npm test'], functions: [] }];
            }
        };
        await showHooksDetail(host);
        expect(host.overlays.length).toEqual(1);
        const text = host.overlays[0].lines.join('\n');
        expect(text).toContain('beforeTurn');
        expect(text).toContain('npm test');
        expect(text).toContain('trusted 1/2');
        expect(text).toContain('[trusted] beforeTurn · npm test');
        expect(text).toContain('[untrusted] beforeTurn · npm run lint');
        // No back link: Esc closes the overlay instead of reopening it.
        expect(host.overlays[0].back).toEqual(undefined);
    }

    @Test('hooks detail reports when nothing is registered')
    async hooksEmpty() {
        const host = createHost();
        host.runtime = { getHookSummary: () => [] };
        await showHooksDetail(host);
        expect(host.overlays).toEqual([]);
        expect(host.notifications[0]).toBeTruthy();
    }

    @Test('plugin detail inspects contributions before opening the overlay')
    async pluginDetail() {
        const host = createHost();
        host.invokeTool = async (name: string, input: any) => {
            host.calls.push({ name, input });
            return { plugin: { id: 'p1', manifest: { name: 'Demo', description: 'demo plugin' } }, contributions: { skills: 1 } };
        };
        await showPluginDetail(host, { id: 'p1', manifest: { name: 'Demo' } });
        expect(host.calls[0]).toEqual({ name: 'plugins', input: { action: 'inspect', id: 'p1' } });
        expect(host.overlays[0].title).toEqual('Demo');
        expect(host.overlays[0].lines.join('\n')).toContain('Demo');
    }
}
