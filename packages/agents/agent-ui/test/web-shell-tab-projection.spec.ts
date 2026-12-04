import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { readWebShellTabIds, resolveWebShellTabs, webShellTabsKey, writeWebShellTabIds } from '../web/shell-tabs';

@Suite('web shell tab projection')
export class WebShellTabProjectionTest {
    @Test('reads and writes the per-workspace tab strip')
    stores(): void {
        const data = new Map<string, string>();
        const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
        expect(readWebShellTabIds('/work/a', storage)).toEqual([]);
        writeWebShellTabIds('/work/a', ['s1', 's2'], storage);
        expect(webShellTabsKey('/work/a')).toEqual('tsdi-agent-web-tabs:/work/a');
        expect(readWebShellTabIds('/work/a', storage)).toEqual(['s1', 's2']);
        expect(readWebShellTabIds('/work/b', storage)).toEqual([]);
        data.set(webShellTabsKey('/work/c'), 'not json');
        expect(readWebShellTabIds('/work/c', storage)).toEqual([]);
    }

    @Test('keeps the routed session first and drops stale ids')
    resolves(): void {
        const tabs = resolveWebShellTabs({
            ids: ['stale', 's2'],
            sessions: [{ id: 's1', title: 'One', projectId: 'p1', lastActiveAt: 2 }, { id: 's2', title: '', projectId: 'p1', lastActiveAt: 1 }],
            activeId: 's1'
        });
        expect(tabs).toEqual([
            { id: 's1', title: 'One', projectId: 'p1', active: true },
            { id: 's2', title: 's2', projectId: 'p1', active: false }
        ]);
    }

    @Test('shows the routed session while its catalog entry is still loading')
    keepsActiveWhileLoading(): void {
        const tabs = resolveWebShellTabs({ ids: [], sessions: [], activeId: 's9', activeProjectId: 'workspace:/w' });
        expect(tabs).toEqual([{ id: 's9', title: 's9', projectId: 'workspace:/w', active: true }]);
        expect(resolveWebShellTabs({ ids: [], sessions: [], activeId: '' })).toEqual([]);
    }
}
