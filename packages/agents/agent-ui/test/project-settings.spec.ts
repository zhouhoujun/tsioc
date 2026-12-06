import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    AGENT_CONSOLE_PROJECT_SETTINGS_FIELDS,
    buildAgentConsoleProjectMetadata,
    describeAgentConsoleProjectSettings,
    describeAgentConsoleProjectSummary,
    formatAgentConsoleProjectSettingsRows,
    loadAgentConsoleProjectSettings,
    readAgentConsoleProjectSettingsValues,
    saveAgentConsoleProjectSettings,
    setAgentConsoleProjectField
} from '../src/AgentConsoleProjectSettings';

/** Fake AppRpc that records methods/params and answers from a workspace table. */
function createRpc(workspaces: Record<string, any>) {
    const calls: Array<{ method: string; params: any }> = [];
    return {
        calls,
        async request(method: string, params: any): Promise<any> {
            calls.push({ method, params });
            const workspace = String(params?.workspace || '/work/default');
            if (method === 'workspace.info') {
                return workspaces[workspace]?.info;
            }
            if (method === 'workspace.project.get') {
                return workspaces[workspace]?.metadata || {};
            }
            if (method === 'workspace.project.set') {
                workspaces[workspace] = { ...workspaces[workspace], metadata: params.metadata };
                return params.metadata;
            }
            throw new Error(`unexpected ${method}`);
        }
    };
}

@Suite('project settings schema')
export class ProjectSettingsSchemaTest {
    @Test('declares the same fields the gateway persists')
    fields(): void {
        expect(AGENT_CONSOLE_PROJECT_SETTINGS_FIELDS.map(field => field.id)).toEqual(['name', 'color', 'icon', 'startup']);
        expect(AGENT_CONSOLE_PROJECT_SETTINGS_FIELDS.find(field => field.id === 'startup')?.multiline).toBe(true);
    }

    @Test('describes rows with translated labels and current values')
    rows(): void {
        const rows = describeAgentConsoleProjectSettings(
            { name: 'Acme', color: '#101010', icon: '', startup: '' },
            (key, fallback) => `${fallback}!`
        );
        expect(rows.map(row => row.label)).toEqual(['Project name!', 'Project color!', 'Project icon!', 'Worktree startup script!']);
        expect(rows.find(row => row.id === 'name')?.value).toEqual('Acme');
        expect(rows.find(row => row.id === 'color')?.value).toEqual('#101010');
    }

    @Test('formats terminal rows without inventing missing values')
    rowsText(): void {
        const rows = describeAgentConsoleProjectSettings(
            readAgentConsoleProjectSettingsValues({ name: 'Acme' }),
            (_key, fallback) => fallback
        );
        const text = formatAgentConsoleProjectSettingsRows(rows);
        expect(text).toContain('Project name: Acme');
        expect(text).toContain('Project icon: (empty)');
    }

    @Test('drops invalid metadata before saving')
    metadata(): void {
        expect(buildAgentConsoleProjectMetadata({ name: '  Acme  ', color: 'red', icon: ' icon ', startup: 'npm run dev' }))
            .toEqual({ name: 'Acme', icon: 'icon', startup: 'npm run dev' });
    }

    @Test('formats the same project summary for Web and /project info')
    summary(): void {
        const git = describeAgentConsoleProjectSummary(
            { workspace: '/work/alpha', git: { available: true, branch: 'feat/x', modified: 3 }, metadata: { name: 'Alpha' } },
            (_key, fallback) => fallback
        );
        expect(git).toEqual({
            title: 'Alpha',
            workspace: '/work/alpha',
            gitAvailable: true,
            branch: 'Git branch: feat/x',
            changes: '3 changed files',
            unavailable: 'Not a Git workspace'
        });
        const plain = describeAgentConsoleProjectSummary(
            { workspace: '/work/plain', git: { available: false, modified: 0 }, metadata: {} },
            (_key, fallback) => fallback
        );
        expect(plain.title).toEqual('/work/plain');
        expect(plain.gitAvailable).toBe(false);
    }

    @Test('loads workspace details and saves full metadata plus single-field updates')
    async scoped(): Promise<void> {
        const rpc = createRpc({
            '/work/alpha': {
                info: { workspace: '/work/alpha', git: { available: true, branch: 'feat/x', modified: 2 }, metadata: { name: 'Alpha', icon: 'folder' } },
                metadata: { name: 'Alpha', icon: 'folder' }
            }
        });
        const snapshot = await loadAgentConsoleProjectSettings(rpc, '/work/alpha');
        expect(snapshot.workspace).toEqual('/work/alpha');
        expect(snapshot.git).toEqual({ available: true, branch: 'feat/x', modified: 2 });
        expect(snapshot.metadata).toEqual({ name: 'Alpha', icon: 'folder' });

        const saved = await saveAgentConsoleProjectSettings(rpc, { name: 'Beta' }, '/work/alpha');
        expect(saved).toEqual({ name: 'Beta' });
        expect(rpc.calls.filter(call => call.method === 'workspace.project.set')).toEqual([
            { method: 'workspace.project.set', params: { metadata: { name: 'Beta' }, workspace: '/work/alpha' } }
        ]);

        const field = await setAgentConsoleProjectField(rpc, 'startup', 'npm run dev', '/work/alpha');
        expect(field).toEqual({ name: 'Beta', startup: 'npm run dev' });

        const cleared = await saveAgentConsoleProjectSettings(rpc, { name: '', color: '', icon: '', startup: '' }, '/work/alpha');
        expect(cleared).toEqual({});
    }

    @Test('resolves the gateway default workspace when no scope is supplied')
    async defaults(): Promise<void> {
        const rpc = createRpc({
            '/work/default': {
                info: { workspace: '/work/default', git: { available: false, modified: 0 }, metadata: {} }
            }
        });
        const snapshot = await loadAgentConsoleProjectSettings(rpc);
        expect(snapshot.workspace).toEqual('/work/default');
        expect(rpc.calls[0]).toEqual({ method: 'workspace.info', params: {} });
    }
}
