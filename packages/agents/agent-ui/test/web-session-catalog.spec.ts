import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentWebSessionCatalogService } from '../web-console/session-catalog';

/** Session catalog mapping shared by Home, tabs and the command palette. */
@Suite('web session catalog project identity')
export class AgentWebSessionCatalogProjectTest {
    private previousFetch: any;
    private catalog(result: any): AgentWebSessionCatalogService {
        this.previousFetch = (globalThis as any).fetch;
        (globalThis as any).fetch = async () => new Response(JSON.stringify({
            jsonrpc: '2.0', id: 1, result
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        return new AgentWebSessionCatalogService({ baseUrl: 'http://localhost:3100', token: 'test' } as any);
    }
    private restore(): void {
        (globalThis as any).fetch = this.previousFetch;
    }

    @Test('branch sessions group under their workspace project instead of thread:<id>')
    async listGroupsBranchesUnderWorkspace() {
        const sessions = await this.catalog([
            { id: 'root', title: 'Root', projectKey: 'workspace:/tmp/ws', workspace: '/tmp/ws' },
            { id: 'fork', title: 'Fork', projectKey: 'thread:root', workspace: '/tmp/ws', sessionRole: 'branch', originThreadId: 'root' }
        ]).list();
        const byId = new Map(sessions.map(session => [session.id, session]));
        expect(byId.get('root')?.projectId).toEqual('workspace:/tmp/ws');
        expect(byId.get('fork')?.projectId).toEqual('workspace:/tmp/ws');
        this.restore();
    }

    @Test('explicit project ids win and search matches carry the workspace project')
    async explicitProjectAndSearch() {
        const sessions = await this.catalog([
            { id: 'p1', title: 'Project session', projectId: 'project-a', projectKey: 'thread:root', workspace: '/tmp/ws' }
        ]).list();
        expect(sessions[0].projectId).toEqual('project-a');
        const matches = await this.catalog([
            { sessionId: 'fork', projectKey: 'thread:root', workspace: '/tmp/ws', snippet: 'hi', title: 'Fork' }
        ]).search('hi');
        expect(matches[0].projectId).toEqual('workspace:/tmp/ws');
        this.restore();
    }
}
