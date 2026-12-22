import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { agentWorkbenchProjectWorkspaces, filterAgentWorkbenchSessions, groupAgentWorkbenchSessions, projectAgentWorkbenchProjects } from '../src/AgentWorkbenchSessionProjection';
import { AgentHomeComponent } from '../src/AgentHomeComponent';
import { AgentDirectoryPickerComponent } from '../src/AgentDirectoryPickerComponent';

@Suite('workbench session projection')
export class WorkbenchSessionProjectionTest {
    @Test('keeps identical project labels separate and filters by full identity')
    projects() {
        const sessions = [
            { id: '1', title: 'First', projectId: 'workspace:/one/app', lastActiveAt: 0 },
            { id: '2', title: 'Second', projectId: 'workspace:/two/app', lastActiveAt: 0 },
            { id: '3', title: 'Third', projectId: '', lastActiveAt: 0 }
        ];
        expect(projectAgentWorkbenchProjects(sessions).map(p => p.id)).toEqual(['workspace:/one/app', 'workspace:/two/app', 'workspace']);
        expect(filterAgentWorkbenchSessions(sessions, 'workspace:/two/app', ' SECOND ').map(s => s.id)).toEqual(['2']);
        expect(filterAgentWorkbenchSessions(sessions, 'workspace', '').map(s => s.id)).toEqual(['3']);
    }

    @Test('applies persisted project metadata to labels, color and icon with basename fallback')
    metadata() {
        const sessions = [
            { id: '1', title: 'First', projectId: 'workspace:/one/app', lastActiveAt: 0 },
            { id: '2', title: 'Second', projectId: 'workspace:/two/app', lastActiveAt: 0 }
        ];
        expect(agentWorkbenchProjectWorkspaces(sessions)).toEqual({
            'workspace:/one/app': '/one/app',
            'workspace:/two/app': '/two/app'
        });
        const projects = projectAgentWorkbenchProjects(sessions, {
            'workspace:/one/app': { name: 'Acme Project', color: '#123456', icon: 'https://example.test/icon.png' }
        });
        expect(projects[0]).toEqual({
            id: 'workspace:/one/app', label: 'Acme Project', initial: 'A', count: 1,
            color: '#123456', icon: 'https://example.test/icon.png'
        });
        // The unconfigured project keeps the directory basename fallback.
        expect(projects[1].label).toEqual('app');
        expect(projects[1].color).toBeUndefined();
        expect(projects[1].icon).toBeUndefined();
    }

    @Test('groups in recency order while preserving session objects and ordering')
    groups() {
        const now = new Date(2026, 11, 3, 12).getTime();
        const sessions = [
            { id: 'old', title: '', projectId: 'p', lastActiveAt: 0 },
            { id: 'today', title: '', projectId: 'p', lastActiveAt: now },
            { id: 'yesterday', title: '', projectId: 'p', lastActiveAt: now - 86400000 }
        ];
        const groups = groupAgentWorkbenchSessions(sessions, now);
        expect(groups.map(group => group.label)).toEqual(['today', 'yesterday', 'older']);
        expect(groups[0].sessions[0]).toBe(sessions[1]);
    }

    @Test('Home uses the projection and routes using the full project identity')
    async home() {
        const session = { id: 's', title: 'Topic', projectId: 'workspace:/a/app', lastActiveAt: Date.now() };
        let route = '';
        const router = { navigateByUrl: async (url: string) => { route = url; } };
        const catalog = { list: async () => [session], route: (project: string, id: string) => `${project}|${id}` };
        const page = new AgentHomeComponent();
        page.adapter = {
            listSessions: async () => [session],
            pendingApprovals: async () => ({ count: 0, sessionCounts: {} }),
            loadProjectOverview: async () => ({ metadata: {}, details: {} }),
            createSession: async () => undefined,
            setTitle: async () => undefined,
            setPinned: async () => undefined,
            setArchived: async () => undefined,
            route: (project: string, id: string) => `${project}|${id}`,
            navigate: (url: string) => { route = url; },
            openProjectSettings: () => undefined
        };
        await page.onInit();
        page.selectProject(session.projectId);
        page.query = 'topic';
        expect(page.projects[0].id).toBe(session.projectId);
        expect(page.groupedSessions[0].sessions[0].id).toBe('s');
        page.open(session);
        expect(route).toBe('workspace:/a/app|s');
    }

    @Test('Directory picker browses allowed roots and manages them through the gateway')
    async roots() {
        const added: string[] = [];
        const removed: string[] = [];
        const workspaceService = {
            roots: async () => ['/a', '/b'],
            browse: async (root: string, path: string) => path === 'apps'
                ? { root, path, entries: [{ name: 'web', path: 'apps/web' }] }
                : { root, path: path || '', entries: [{ name: 'apps', path: 'apps' }] },
            addRoot: async (value: string) => {
                if (value === '/bad') {
                    throw new Error("Workspace '/bad' does not exist.");
                }
                added.push(value);
                return ['/a', '/b', value];
            },
            removeRoot: async (value: string) => { removed.push(value); return ['/a']; }
        };
        const selected: string[] = [];
        const picker = new AgentDirectoryPickerComponent(workspaceService as any);
        picker.selectAction.subscribe(value => selected.push(value));
        await picker.onInit();
        expect(picker.roots).toEqual(['/a', '/b']);
        expect(picker.activeRoot).toEqual('/a');
        expect(picker.entries.map(entry => entry.name)).toEqual(['apps']);
        await picker.go('apps');
        expect(picker.path).toEqual('apps');
        expect(picker.filteredEntries.map(entry => entry.path)).toEqual(['apps/web']);
        expect(picker.crumbs.map(crumb => crumb.label)).toEqual(['a', 'apps']);
        picker.query = 'we';
        expect(picker.filteredEntries.map(entry => entry.name)).toEqual(['web']);
        picker.chooseCurrent();
        expect(selected).toEqual(['/a/apps']);
        picker.rootInputChanged({ target: { value: ' /c ' } } as any);
        await picker.addRoot();
        expect(added).toEqual(['/c']);
        expect(picker.roots).toEqual(['/a', '/b', '/c']);
        expect(picker.activeRoot).toEqual('/c');
        expect(picker.rootInput).toEqual('');
        await picker.selectRoot('/b');
        expect(picker.canRemoveActiveRoot).toEqual(true);
        await picker.removeActiveRoot();
        expect(removed).toEqual(['/b']);
        expect(picker.roots).toEqual(['/a']);
        expect(picker.activeRoot).toEqual('/a');
        await picker.selectRoot('/a');
        expect(picker.canRemoveActiveRoot).toEqual(false);

        picker.rootInputChanged({ target: { value: '/bad' } } as any);
        await picker.addRoot();
        expect(picker.error).toContain('does not exist');
        expect(picker.busy).toEqual(false);
        expect(picker.rootInput).toEqual('/bad');
    }
}
