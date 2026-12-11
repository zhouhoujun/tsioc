import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { normalizeAgentWebOpenSessionIds } from '../web-console/ui-prefs';
import { resolveWebShellTabs, dropWebShellTab, endWebShellTabDrag, overWebShellTabDrag, startWebShellTabDrag, renameWebShellTab, openWebShellTabContext, runWebShellTabContext, closeWebShellTabs, closeWebShellTab, reopenClosedWebShellTab, cycleWebShellTab, selectWebShellTabIndex, handleWebShellTabShortcut } from '../web/shell-tabs';

@Suite('web shell tab projection')
export class WebShellTabProjectionTest {
    @Test('normalizes the workspace open-tab list')
    normalizesStoredIds(): void {
        expect(normalizeAgentWebOpenSessionIds(null)).toEqual([]);
        expect(normalizeAgentWebOpenSessionIds('not a list')).toEqual([]);
        expect(normalizeAgentWebOpenSessionIds([' s1 ', '', 's2', 's1', 7])).toEqual(['s1', 's2']);
        expect(normalizeAgentWebOpenSessionIds(Array.from({ length: 60 }, (_, index) => `s${index}`))).toHaveLength(50);
    }

    @Test('keeps the routed session first and drops stale ids')
    resolves(): void {
        const tabs = resolveWebShellTabs({
            ids: ['stale', 's2'],
            sessions: [{ id: 's1', title: 'One', projectId: 'p1', lastActiveAt: 2 }, { id: 's2', title: '', projectId: 'p1', lastActiveAt: 1 }],
            activeId: 's1',
            untitledTitle: 'New session'
        });
        expect(tabs).toEqual([
            { id: 's1', title: 'One', projectId: 'p1', active: true },
            { id: 's2', title: 'New session', projectId: 'p1', active: false }
        ]);
    }

    @Test('shows the routed session while its catalog entry is still loading')
    keepsActiveWhileLoading(): void {
        const tabs = resolveWebShellTabs({ ids: [], sessions: [], activeId: 's9', activeProjectId: 'workspace:/w', untitledTitle: 'New session' });
        expect(tabs).toEqual([{ id: 's9', title: 'New session', projectId: 'workspace:/w', active: true }]);
        expect(resolveWebShellTabs({ ids: [], sessions: [], activeId: '' })).toEqual([]);
    }

    @Test('never falls back to the raw session id when the title mirrors it')
    ignoresIdLikeTitles(): void {
        const tabs = resolveWebShellTabs({
            ids: ['chat1234567890'],
            sessions: [{ id: 'chat1234567890', title: 'chat1234567890', projectId: 'p1', lastActiveAt: 1 }],
            activeId: 'chat1234567890',
            untitledTitle: '新建会话'
        });
        expect(tabs[0].title).toEqual('新建会话');
    }

    @Test('dragging a tab onto another reorders the strip and persists it')
    reordersByDrag(): void {
        const tabs = [
            { id: 's1', title: 'One', projectId: 'p', active: true },
            { id: 's2', title: 'Two', projectId: 'p', active: false },
            { id: 's3', title: 'Three', projectId: 'p', active: false }
        ];
        let persisted = 0;
        const host: any = { sessionTabs: tabs, draggingTabId: '', dragOverTabId: '', persistTabs: () => { persisted += 1; } };

        startWebShellTabDrag(host, 's2');
        expect(host.draggingTabId).toBe('s2');
        overWebShellTabDrag(host, 's1');
        expect(host.dragOverTabId).toBe('s1');
        dropWebShellTab(host, 's1');

        expect(host.sessionTabs.map((tab: any) => tab.id)).toEqual(['s2', 's1', 's3']);
        expect(host.draggingTabId).toBe('');
        expect(host.dragOverTabId).toBe('');
        expect(persisted).toBe(1);
    }

    @Test('dropping a tab on itself and starting from the close button are no-ops')
    ignoresInvalidDrags(): void {
        const tabs = [
            { id: 's1', title: 'One', projectId: 'p', active: true },
            { id: 's2', title: 'Two', projectId: 'p', active: false }
        ];
        let persisted = 0;
        const host: any = { sessionTabs: tabs, draggingTabId: '', dragOverTabId: '', persistTabs: () => { persisted += 1; } };

        startWebShellTabDrag(host, 's1', { target: { closest: () => ({}) } } as any);
        expect(host.draggingTabId).toBe('');
        startWebShellTabDrag(host, 's1');
        dropWebShellTab(host, 's1');
        expect(host.sessionTabs).toBe(tabs);
        expect(persisted).toBe(0);
        endWebShellTabDrag(host);
        expect(host.draggingTabId).toBe('');
    }

    @Test('renaming a tab persists the title and updates the strip')
    async renames(): Promise<void> {
        const saved: Array<[string, string]> = [];
        const host: any = {
            sessionTabs: [
                { id: 's1', title: 'One', projectId: 'p', active: true },
                { id: 's2', title: 'Two', projectId: 'p', active: false }
            ],
            titles: new Map<string, string>(),
            catalog: { setTitle: async (id: string, title: string) => { saved.push([id, title]); } }
        };

        expect(await renameWebShellTab(host, 's2', '  Renamed  ')).toBe(true);
        expect(saved).toEqual([['s2', 'Renamed']]);
        expect(host.titles.get('s2')).toBe('Renamed');
        expect(host.sessionTabs[1].title).toBe('Renamed');

        expect(await renameWebShellTab(host, 's2', '   ')).toBe(false);
        host.catalog.setTitle = async () => { throw new Error('offline'); };
        expect(await renameWebShellTab(host, 's1', 'Nope')).toBe(false);
        expect(host.sessionTabs[0].title).toBe('One');
    }

    @Test('tab context menu opens at the pointer and closes the selected range')
    async contextMenu(): Promise<void> {
        const tabs = [
            { id: 's1', title: 'One', projectId: 'p', active: true },
            { id: 's2', title: 'Two', projectId: 'p', active: false },
            { id: 's3', title: 'Three', projectId: 'p', active: false }
        ];
        const closed: string[] = [];
        const host: any = {
            sessionTabs: tabs,
            tabContextId: '',
            tabContextOpen: false,
            tabContextX: 0,
            tabContextY: 0,
            beginTabRename: () => undefined,
            closeTab: (id: string) => { closed.push(id); }
        };

        openWebShellTabContext(host, 's2', { clientX: 40, clientY: 80 } as MouseEvent);
        expect(host.tabContextOpen).toBe(true);
        expect(host.tabContextId).toBe('s2');

        await closeWebShellTabs(host, 's2', 'closeOthers');
        expect(closed.sort()).toEqual(['s1', 's3']);
        closed.length = 0;
        await closeWebShellTabs(host, 's2', 'closeRight');
        expect(closed).toEqual(['s3']);
        closed.length = 0;
        await closeWebShellTabs(host, 's2', 'close');
        expect(closed).toEqual(['s2']);
        runWebShellTabContext(host, 'close');
        expect(host.tabContextOpen).toBe(false);
    }

    @Test('closing a tab remembers it and the shortcuts can reopen it')
    async reopensClosedTab(): Promise<void> {
        const catalogSessions = [
            { id: 's1', title: 'One', projectId: 'p', lastActiveAt: 2 },
            { id: 's2', title: 'Two', projectId: 'p', lastActiveAt: 1 }
        ];
        const opened: string[] = [];
        const host: any = {
            sessionTabs: [
                { id: 's1', title: 'One', projectId: 'p', active: true },
                { id: 's2', title: 'Two', projectId: 'p', active: false }
            ],
            recentlyClosedTabs: [],
            catalogSessions,
            catalog: { route: (_projectId: string, id: string) => `/session/${id}` },
            router: { navigateByUrl: async () => undefined },
            persistTabs: () => undefined,
            openTab: (tab: any) => { opened.push(tab.id); }
        };

        await closeWebShellTab(host, 's2');
        expect(host.recentlyClosedTabs.map((tab: any) => tab.id)).toEqual(['s2']);

        expect(reopenClosedWebShellTab(host)).toBe(true);
        expect(opened).toEqual(['s2']);
        expect(host.sessionTabs.map((tab: any) => tab.id)).toEqual(['s1', 's2']);
        expect(host.recentlyClosedTabs).toEqual([]);

        await closeWebShellTab(host, 's2');
        host.catalogSessions = [];
        expect(reopenClosedWebShellTab(host)).toBe(false);
        expect(host.sessionTabs.map((tab: any) => tab.id)).toEqual(['s1']);
    }

    @Test('Alt+] / Alt+[ cycle tabs and Alt+digit selects by position')
    cyclesWithShortcuts(): void {
        const opened: string[] = [];
        const host: any = {
            sessionTabs: [
                { id: 's1', title: 'One', projectId: 'p', active: true },
                { id: 's2', title: 'Two', projectId: 'p', active: false },
                { id: 's3', title: 'Three', projectId: 'p', active: false }
            ],
            openTab: (tab: any) => {
                opened.push(tab.id);
                host.sessionTabs = host.sessionTabs.map((item: any) => ({ ...item, active: item.id === tab.id }));
            }
        };

        expect(cycleWebShellTab(host, 1)).toBe(true);
        expect(cycleWebShellTab(host, -1)).toBe(true);
        expect(selectWebShellTabIndex(host, 2)).toBe(true);
        expect(opened).toEqual(['s2', 's1', 's3']);
        expect(selectWebShellTabIndex(host, 9)).toBe(false);

        const event: any = { key: ']', altKey: true, preventDefault: () => undefined, stopImmediatePropagation: () => undefined };
        expect(handleWebShellTabShortcut(host, event)).toBe(true);
        expect(opened[3]).toBe('s1');
        expect(handleWebShellTabShortcut(host, { key: ']', altKey: true, ctrlKey: true } as any)).toBe(false);
    }
}
