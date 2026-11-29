import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { handleReferences } from '../src/AgentConsoleRuntimeCommandHandlers';

@Suite('/references command')
export class ReferencesCommandTest {
    @Test('opens a titled overlay with alias, path, repo and availability')
    async lists() {
        let overlay: any = null;
        const state: any = {
            referenceItems: [
                { alias: 'docs', path: '/repo/docs', description: 'Product docs' },
                { alias: 'sdk', path: '/repos/sdk', repository: 'gitlab.com/team/sdk', branch: 'main', error: 'clone failed' }
            ],
            openTextOverlay(title: string, lines: string[]) { overlay = { title, lines }; }
        };
        const notices: string[] = [];
        await handleReferences({ state, translator: undefined, notify: (message: string) => notices.push(message) } as any, '', { command: '/references', matches: [] });
        expect(overlay.title).toEqual('References');
        expect(overlay.lines[0]).toContain('docs → /repo/docs');
        expect(overlay.lines[0]).toContain('Product docs');
        expect(overlay.lines[1]).toContain('gitlab.com/team/sdk@main');
        expect(overlay.lines[1]).toContain('[unavailable]');
        expect(notices).toEqual([]);
    }

    @Test('notifies when no references are configured')
    async empty() {
        const notices: string[] = [];
        await handleReferences({ state: { referenceItems: [] }, translator: undefined, notify: (message: string) => notices.push(message) } as any, '', { command: '/references', matches: [] });
        expect(notices[0]).toContain('No named references');
    }
}
