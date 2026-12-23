import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    beginProjectSettingsEdit,
    closeProjectSettingsDialog,
    handleProjectSettingsKey,
    openProjectSettingsDialog,
    saveProjectSettingsDialog,
    selectProjectSettingsRow
} from '../src/ProjectSettingsDialog';
import { handleProjectSettingsBrowserKey, handleProjectSettingsTerminalInput } from '../src/ProjectSettingsKeys';

/** Minimal reactive-shaped state for the dialog controller. */
function createState(): any {
    return {
        projectSettingsOpen: false,
        projectSettingsWorkspace: '',
        projectSettingsRows: [],
        projectSettingsIndex: 0,
        projectSettingsEditing: false,
        projectSettingsDraft: '',
        projectSettingsCursor: 0,
        projectSettingsBusy: false,
        projectSettingsStatus: '',
        projectSettingsError: '',
        projectSettingsHint: '',
        projectSettingsSaveAction: undefined,
        syncDerivedInputFocus(): void { }
    };
}

function createRpc(metadata: Record<string, any> = { name: 'Alpha' }, workspace = '/work/alpha') {
    const calls: Array<{ method: string; params: any }> = [];
    return {
        calls,
        async request(method: string, params: any): Promise<any> {
            calls.push({ method, params });
            if (method === 'workspace.info') {
                return { workspace, git: { available: true, branch: 'main', modified: 1 }, metadata };
            }
            if (method === 'workspace.project.set') {
                return params.metadata;
            }
            throw new Error(`unexpected ${method}`);
        }
    };
}

function createHost(state: any, rpc = createRpc()) {
    const notices: string[] = [];
    return {
        state,
        appRpc: rpc,
        workspace: '/work/alpha',
        notify: (message: string) => notices.push(message),
        notices
    };
}

@Suite('project settings dialog')
export class ProjectSettingsDialogTest {
    @Test('opens the shared schema with the loaded workspace metadata')
    async opens(): Promise<void> {
        const state = createState();
        const host = createHost(state, createRpc({ name: 'Alpha', icon: 'folder' }));
        await openProjectSettingsDialog(host as any);
        expect(state.projectSettingsOpen).toBe(true);
        expect(state.projectSettingsWorkspace).toEqual('/work/alpha');
        expect(state.projectSettingsRows.map((row: any) => [row.id, row.value])).toEqual([
            ['name', 'Alpha'], ['color', ''], ['icon', 'folder'], ['startup', '']
        ]);
        expect(state.projectSettingsHint).toContain('ctrl+s');
        expect(typeof state.projectSettingsSaveAction).toEqual('function');
    }

    @Test('moves, edits and commits one field without dropping the others')
    async edits(): Promise<void> {
        const state = createState();
        const host = createHost(state);
        await openProjectSettingsDialog(host as any);
        await handleProjectSettingsKey(host as any, 'down');
        await handleProjectSettingsKey(host as any, 'return');
        expect(state.projectSettingsEditing).toBe(true);
        expect(state.projectSettingsDraft).toEqual('');
        await handleProjectSettingsKey(host as any, 'g', 'g');
        await handleProjectSettingsKey(host as any, 'backspace');
        await handleProjectSettingsKey(host as any, 'h', 'h');
        await handleProjectSettingsKey(host as any, 'return');
        expect(state.projectSettingsEditing).toBe(false);
        expect(state.projectSettingsRows[1].value).toEqual('h');

        selectProjectSettingsRow({ state }, 0);
        expect(state.projectSettingsIndex).toEqual(0);
        beginProjectSettingsEdit({ state });
        await handleProjectSettingsKey(host as any, 'escape');
        expect(state.projectSettingsEditing).toBe(false);
        expect(state.projectSettingsRows[0].value).toEqual('Alpha');

        // Typing without Enter starts an inline edit with the current value.
        await handleProjectSettingsKey(host as any, 'x', 'x');
        expect(state.projectSettingsEditing).toBe(true);
        expect(state.projectSettingsDraft).toEqual('Alphax');
        await handleProjectSettingsKey(host as any, 'escape');
        expect(state.projectSettingsRows[0].value).toEqual('Alpha');
    }

    @Test('alt+enter inserts newlines only in the multiline startup field')
    async newlines(): Promise<void> {
        const state = createState();
        const host = createHost(state);
        await openProjectSettingsDialog(host as any);
        selectProjectSettingsRow({ state }, 3);
        beginProjectSettingsEdit({ state }, 'npm run build');
        await handleProjectSettingsKey(host as any, 'newline');
        expect(state.projectSettingsDraft).toEqual('npm run build\n');
        await handleProjectSettingsKey(host as any, 'return');
        expect(state.projectSettingsRows[3].value).toEqual('npm run build\n');

        selectProjectSettingsRow({ state }, 0);
        beginProjectSettingsEdit({ state }, 'Alpha');
        await handleProjectSettingsKey(host as any, 'newline');
        expect(state.projectSettingsEditing).toBe(false);
        expect(state.projectSettingsRows[0].value).toEqual('Alpha');
    }

    @Test('ctrl+s saves every field through the shared RPC')
    async saves(): Promise<void> {
        const state = createState();
        const rpc = createRpc();
        const host = createHost(state, rpc);
        await openProjectSettingsDialog(host as any);
        beginProjectSettingsEdit({ state }, '');
        await handleProjectSettingsKey(host as any, 'z', 'z');
        await handleProjectSettingsKey(host as any, 'return');
        await handleProjectSettingsKey(host as any, 'ctrl+s');
        expect(state.projectSettingsStatus).toEqual('Saved');
        const set = rpc.calls.find(call => call.method === 'workspace.project.set');
        expect(set?.params).toEqual({
            metadata: { name: 'z' },
            workspace: '/work/alpha'
        });
    }

    @Test('escape closes the dialog and reports gateway failures inline')
    async failures(): Promise<void> {
        const state = createState();
        const rpc = createRpc();
        rpc.request = async (method: string) => {
            if (method === 'workspace.info') throw new Error('denied');
            return {};
        };
        const host = createHost(state, rpc);
        await openProjectSettingsDialog(host as any);
        expect(state.projectSettingsError).toEqual('denied');
        await handleProjectSettingsKey(host as any, 'escape');
        expect(state.projectSettingsOpen).toBe(false);
        closeProjectSettingsDialog({ state });
        expect(state.projectSettingsOpen).toBe(false);
    }

    @Test('routes browser and terminal keys to the same editor')
    async keys(): Promise<void> {
        const state = createState();
        const host = createHost(state);
        await openProjectSettingsDialog(host as any);
        expect(await handleProjectSettingsBrowserKey(host as any, 'ArrowDown', {})).toBe(true);
        expect(state.projectSettingsIndex).toEqual(1);
        expect(await handleProjectSettingsBrowserKey(host as any, 'Enter', {})).toBe(true);
        expect(state.projectSettingsEditing).toBe(true);
        expect(await handleProjectSettingsTerminalInput(host as any, { controlKey: 'ctrl+s' } as any, '')).toBe(true);
        expect(state.projectSettingsEditing).toBe(false);

        // alt+enter is delivered as ESC+CR without a controlKey.
        selectProjectSettingsRow({ state }, 3);
        beginProjectSettingsEdit({ state }, 'line');
        expect(await handleProjectSettingsTerminalInput(host as any, { text: '\u001b\r' } as any, '\u001b\r')).toBe(true);
        expect(state.projectSettingsDraft).toEqual('line\n');
    }
}
