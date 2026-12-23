import expect = require('expect');
import { readFileSync } from 'fs';
import { join } from 'path';
import { Suite, Test } from '@tsdi/unit';
import { agentWebProjectAvatar, agentWebProjectDetails, agentWebProjectLabel, agentWebProjectSummary, buildAgentWebProjectMenu, EMPTY_AGENT_WEB_PROJECT_INFO, loadAgentWebProjectInfo, loadAgentWebProjectMetadata, loadAgentWebProjectOverview } from '../src/AgentProjectMenuModel';
import { agentWebProjectSettingsUrl, resolveAgentWebProjectWorkspace } from '../web/project-menu';

@Suite('web project menu')
export class WebProjectMenuSpec {
    @Test('groups projects only from catalog records and preserves workspace evidence')
    groups(): void {
        const result = buildAgentWebProjectMenu([
            { id: 'a', title: 'A', projectId: 'workspace:/repo/alpha', workspace: '/repo/alpha', lastActiveAt: 2 },
            { id: 'b', title: 'B', projectId: 'workspace:/repo/alpha', workspace: '/repo/alpha', lastActiveAt: 1 },
            { id: 'c', title: 'C', projectId: 'project-beta', lastActiveAt: 3 }
        ]);
        expect(result.map(item => [item.label, item.sessionCount])).toEqual([['alpha', 2], ['project-beta', 1]]);
        expect(result[0].workspace).toEqual('/repo/alpha');
    }

    @Test('labels switcher rows from persisted metadata and loads each workspace once')
    async metadata(): Promise<void> {
        const sessions = [
            { id: 'a', title: 'A', projectId: 'workspace:/repo/alpha', workspace: '/repo/alpha', lastActiveAt: 2 },
            { id: 'b', title: 'B', projectId: 'workspace:/repo/alpha', workspace: '/repo/alpha', lastActiveAt: 1 },
            { id: 'c', title: 'C', projectId: 'project-beta', workspace: '/repo/shared', lastActiveAt: 3 },
            { id: 'd', title: 'D', projectId: 'project-gamma', workspace: '/repo/shared', lastActiveAt: 4 }
        ];
        const calls: string[] = [];
        const metadata = await loadAgentWebProjectMetadata(sessions, async workspace => {
            calls.push(workspace);
            if (workspace === '/repo/alpha') {
                return { name: 'Alpha Project', color: '#112233', icon: 'folder' };
            }
            if (workspace === '/repo/shared') {
                throw new Error('metadata unavailable');
            }
            return {};
        });
        expect(calls.sort()).toEqual(['/repo/alpha', '/repo/shared']);
        expect(metadata).toEqual({
            'workspace:/repo/alpha': { name: 'Alpha Project', color: '#112233', icon: 'folder' }
        });
        const menu = buildAgentWebProjectMenu(sessions, metadata);
        expect(menu.map(item => item.label)).toEqual(['Alpha Project', 'project-beta', 'project-gamma']);
        expect(menu[0]).toMatchObject({ color: '#112233', icon: 'folder', workspace: '/repo/alpha', sessionCount: 2 });
        expect(menu[0].avatar).toMatchObject({ glyph: 'F', iconUrl: '' });
        expect(menu[0].avatar.style).toContain('background:#112233');
    }

    @Test('does not invent a project when catalog data is absent')
    empty(): void {
        expect(buildAgentWebProjectMenu([])).toEqual([]);
    }

    @Test('scopes settings to the active workspace and labels details from metadata')
    async scopes(): Promise<void> {
        expect(agentWebProjectSettingsUrl('/work/alpha')).toEqual('/settings/project?workspace=%2Fwork%2Falpha');
        expect(agentWebProjectSettingsUrl()).toEqual('/settings/project');
        expect(agentWebProjectLabel('Acme', 'workspace:/work/alpha')).toEqual('Acme');
        expect(agentWebProjectLabel(undefined, 'workspace:/work/alpha')).toEqual('alpha');
        expect(await loadAgentWebProjectInfo(async () => { throw new Error('offline'); })).toEqual(EMPTY_AGENT_WEB_PROJECT_INFO);
        expect((await loadAgentWebProjectInfo(async workspace => ({ ...EMPTY_AGENT_WEB_PROJECT_INFO, workspace: workspace || 'default' }), '/work/alpha')).workspace).toEqual('/work/alpha');
    }

    @Test('resolves the project workspace from the routed session before the catalog catches up')
    routeWorkspace(): void {
        const path = `/server/${Buffer.from('workspace:/work/alpha').toString('base64url')}/session/s1`;
        expect(resolveAgentWebProjectWorkspace(undefined, path)).toEqual('/work/alpha');
        expect(resolveAgentWebProjectWorkspace('/work/beta', path)).toEqual('/work/beta');
        expect(resolveAgentWebProjectWorkspace(undefined, '/home')).toEqual('');
    }

    @Test('formats project details with the same rows the terminal prints')
    summary(): void {
        const translator = { text: (key: string) => key === 'gitBranch' ? 'Branch' : key === 'gitChanges' ? 'changed files' : key };
        const summary = agentWebProjectSummary(
            { workspace: '/work/alpha', git: { available: true, branch: 'feat/x', modified: 2 }, metadata: { name: 'Alpha' } },
            translator as any
        );
        expect(summary.title).toEqual('Alpha');
        expect(summary.branch).toEqual('Branch: feat/x');
        expect(summary.changes).toEqual('2 changed files');
        expect(summary.gitAvailable).toBe(true);
    }

    @Test('does not clip the project menu inside the header breadcrumb')
    breadcrumbOverflow(): void {
        const css = readFileSync(join(__dirname, '../web/console.css'), 'utf8');
        const html = readFileSync(join(__dirname, '../web/index.html'), 'utf8');
        const breadcrumb = css.match(/\.agent-web-breadcrumb \{[^}]*\}/)?.[0] || '';
        expect(breadcrumb).toContain('overflow: visible');
        expect(breadcrumb).not.toContain('overflow: hidden');
        expect(html).toContain('project-menu.css');
    }
    @Test('loads project metadata and workspace git details in one scoped request per workspace')
    async overview(): Promise<void> {
        const sessions = [
            { id: 'a', title: 'A', projectId: 'workspace:/repo/alpha', workspace: '/repo/alpha', lastActiveAt: 2 },
            { id: 'b', title: 'B', projectId: 'workspace:/repo/alpha', workspace: '/repo/alpha', lastActiveAt: 1 },
            { id: 'c', title: 'C', projectId: 'project-beta', workspace: '/repo/shared', lastActiveAt: 3 }
        ];
        const calls: string[] = [];
        const overview = await loadAgentWebProjectOverview(sessions, async workspace => {
            calls.push(workspace);
            if (workspace === '/repo/alpha') {
                return { workspace, git: { available: true, branch: 'feat/x', modified: 3 }, metadata: { name: 'Alpha Project', color: '#112233' } };
            }
            throw new Error('workspace unavailable');
        });
        expect(calls.sort()).toEqual(['/repo/alpha', '/repo/shared']);
        expect(overview.metadata).toEqual({ 'workspace:/repo/alpha': { name: 'Alpha Project', color: '#112233' } });
        expect(overview.details).toEqual({
            'workspace:/repo/alpha': { workspace: '/repo/alpha', gitAvailable: true, branch: 'feat/x', modified: 3 }
        });
    }

    @Test('derives project avatars from metadata color, icon or a stable key hue')
    avatars(): void {
        const colored = agentWebProjectAvatar('Alpha', 'workspace:/a', '#112233', 'folder');
        expect(colored).toMatchObject({ glyph: 'F', iconUrl: '' });
        expect(colored.style).toEqual('background:#112233;color:#ffffff');
        const light = agentWebProjectAvatar('Beta', 'workspace:/b', '#f2e8cf', 'https://example.com/icon.png');
        expect(light).toMatchObject({ glyph: 'B', iconUrl: 'https://example.com/icon.png' });
        expect(light.style).toEqual('background:#f2e8cf;color:#101010');
        const derived = agentWebProjectAvatar('alpha', 'workspace:/alpha');
        expect(derived.glyph).toEqual('A');
        expect(derived.style).toMatch(/^background:hsl\(\d+ 42% 28%\);color:hsl\(\d+ 72% 80%\)$/);
        expect(agentWebProjectAvatar('', '')).toMatchObject({ glyph: '?', iconUrl: '' });
    }

    @Test('builds the compact project details view with localized branch and change rows')
    details(): void {
        const translator = {
            text: (key: string) => ({
                gitBranch: 'Branch', gitChanges: 'changed files', projectNoChanges: 'No changes',
                workspaceUnavailable: 'Workspace unavailable', gitBranchUnavailable: 'Unavailable', gitUnavailable: 'Not a Git workspace'
            } as Record<string, string>)[key] || key
        };
        const view = agentWebProjectDetails(
            { workspace: '/work/alpha', git: { available: true, branch: 'feat/x', modified: 2 }, metadata: { name: 'Alpha', color: '#112233', icon: 'folder' } },
            'Alpha', 'workspace:/work/alpha', translator as any
        );
        expect(view).toMatchObject({
            label: 'Alpha', workspace: '/work/alpha', gitAvailable: true, branch: 'feat/x', changes: '2 changed files'
        });
        expect(view.avatar.glyph).toEqual('F');
        const clean = agentWebProjectDetails(
            { workspace: '/work/beta', git: { available: true, modified: 0 }, metadata: {} },
            'Beta', 'workspace:/work/beta', translator as any
        );
        expect(clean.branch).toEqual('Unavailable');
        expect(clean.changes).toEqual('No changes');
        const offline = agentWebProjectDetails(EMPTY_AGENT_WEB_PROJECT_INFO, 'Gamma', '', translator as any);
        expect(offline).toMatchObject({
            workspace: '', workspaceUnavailable: 'Workspace unavailable', gitAvailable: false, gitUnavailable: 'Not a Git workspace'
        });
    }

    @Test('renders the project card as a compact rounded row menu with icons and persisted switch rows')
    cardContract(): void {
        const css = readFileSync(join(__dirname, '../web/project-menu.css'), 'utf8');
        const shell = readFileSync(join(__dirname, '../web/shell.ts'), 'utf8');
        const menu = readFileSync(join(__dirname, '../src/AgentProjectMenuComponent.ts'), 'utf8');
        expect(css).toContain('.agent-web-project-menu {');
        expect(css).toContain('border-radius: 8px');
        expect(css).toContain('min-height: 28px');
        expect(css).toContain('.agent-web-project-separator');
        expect(shell).toContain('<agent-project-menu');
        expect(menu).toContain('agent-web-project-current');
        expect(menu).toContain('agent-web-project-settings');
        expect(menu).toContain('agent-web-project-switch-copy');
        expect(menu).toContain("text('projectWorkspace')");
        expect(menu).toContain('details.changes');
    }

}
