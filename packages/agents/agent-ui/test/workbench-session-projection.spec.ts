import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { filterAgentWorkbenchSessions, groupAgentWorkbenchSessions, projectAgentWorkbenchProjects } from '../src/AgentWorkbenchSessionProjection';
import { AgentWebHomePageComponent } from '../web/pages/home.page';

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
        const page = new AgentWebHomePageComponent(router as any, catalog as any, { roots: async () => [] } as any, { workspace: '/a', locale: 'en' } as any);
        await page.onInit();
        page.selectProject(session.projectId);
        page.query = 'topic';
        expect(page.projects[0].id).toBe(session.projectId);
        expect(page.groupedSessions[0].sessions[0].id).toBe('s');
        page.open(session);
        expect(route).toBe('workspace:/a/app|s');
    }

    @Test('Home adds and removes runtime project roots through the gateway')
    async roots() {
        const added: string[] = [];
        const removed: string[] = [];
        const workspaceService = {
            roots: async () => ['/a', '/b'],
            addRoot: async (value: string) => {
                if (value === '/bad') {
                    throw new Error("Workspace '/bad' does not exist.");
                }
                added.push(value);
                return ['/a', '/b', value];
            },
            removeRoot: async (value: string) => { removed.push(value); return ['/a']; }
        };
        const page = new AgentWebHomePageComponent(
            { navigateByUrl: async () => undefined } as any,
            { list: async () => [] } as any,
            workspaceService as any,
            { workspace: '/a', locale: 'en' } as any
        );
        page.workspace = '/a';
        await page.toggleAddProject();
        expect(page.projectRoots).toEqual(['/a', '/b']);
        expect(page.canRemoveRoot('/a')).toBe(false);
        expect(page.canRemoveRoot('/b')).toBe(true);
        page.projectRootChanged({ target: { value: ' /c ' } } as any);
        await page.addProjectRoot();
        expect(added).toEqual(['/c']);
        expect(page.projectRoots).toEqual(['/a', '/b', '/c']);
        expect(page.projectRootInput).toEqual('');
        await page.removeProjectRoot('/b');
        expect(removed).toEqual(['/b']);
        expect(page.projectRoots).toEqual(['/a']);

        page.projectRootChanged({ target: { value: '/bad' } } as any);
        await page.addProjectRoot();
        expect(page.projectRootError).toContain('does not exist');
        expect(page.projectRootBusy).toEqual(false);
        expect(page.projectRootInput).toEqual('/bad');
    }
}
