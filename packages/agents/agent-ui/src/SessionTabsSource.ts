import { Injectable, Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { getDisplayWidth } from '@tsdi/components/ui/display-width';
import { TabBarSource, TabItem } from '@tsdi/components/ui/tab-bar';
import { AgentSessionState, SessionItem } from './AgentSessionState';
import { resolveSessionTabs, resolveSessionTitle } from './SessionTabList';
export { resolveSessionTabs } from './SessionTabList';
import { resolveStripWindow } from './StripWindow';
import { markSessionTabSeen, rememberSessionTabVisit } from './SessionTabNavigation';
import { formatPanelLabel, formatUiLabel } from './agent-ui.i18n';
import { resolveTabMark, tabAttentionLabels } from './TabAttention';

interface TabWindow {
    visible: TabItem[];
    start: number;
    end: number;
    canBack: boolean;
    canForward: boolean;
    backStart: number;
}

/**
 * Resolve the sessions shown in the top strip: only the current project and,
 * when a previous exit recorded open tabs, only that open set. Sessions deleted
 * or archived since the last exit fall back to the project's current sessions.
 */
/**
 * Agent-ui data/actions for the shared `tab-bar`. It scopes the strip to
 * the current project/workspace, applies the console theme and forwards tab
 * actions to the console state.
 *
 * The terminal strip cannot scroll like a DOM strip, so it windows its items
 * around the active tab and switches pages left/right with the shared arrows.
 * Browsers leave `windowed` false and let the strip scroll itself.
 */
@Injectable()
export class SessionTabsSource implements TabBarSource {
    protected lastWindow?: { start: number; end: number };

    constructor(private state: AgentSessionState, @Optional() private translator?: TranslatorService) {
    }

    get visible(): boolean {
        return this.state.messageLayout === 'viewport';
    }

    /** Terminal strips window `items`; DOM hosts scroll the strip natively. */
    get windowed(): boolean {
        return this.visible && Math.floor(Number(this.state.tabStripColumns) || 0) > 0;
    }

    get items(): TabItem[] {
        if (!this.visible) {
            return [];
        }
        return this.resolveWindow(this.allItems()).visible;
    }

    /** Overflow navigation for the terminal strip (DOM arrows scroll natively). */
    get canScrollBack(): boolean {
        return this.windowed && this.resolveWindow(this.allItems()).canBack;
    }

    get canScrollForward(): boolean {
        return this.windowed && this.resolveWindow(this.allItems()).canForward;
    }

    /** Every tab for the shared overflow menu (the terminal windows `items`). */
    get overflowItems(): TabItem[] {
        return this.visible ? this.allItems() : [];
    }

    get overflowLabel(): string {
        return ' … ';
    }

    get overflowTitle(): string {
        return formatPanelLabel(this.translator, 'sessions', 'moreTabs', 'More tabs');
    }

    get scrollBackLabel(): string {
        return ' ‹ ';
    }

    get scrollForwardLabel(): string {
        return ' › ';
    }

    get scrollBackTitle(): string {
        return formatPanelLabel(this.translator, 'sessions', 'scrollBack', 'Scroll tabs left');
    }

    get scrollForwardTitle(): string {
        return formatPanelLabel(this.translator, 'sessions', 'scrollForward', 'Scroll tabs right');
    }

    scrollBack(): void {
        const window = this.resolveWindow(this.allItems());
        if (!window.canBack) {
            return;
        }
        this.state.tabWindowStart = window.backStart;
        this.state.tabWindowAnchor = String(this.state.sessionId || '');
    }

    scrollForward(): void {
        const window = this.resolveWindow(this.allItems());
        if (!window.canForward) {
            return;
        }
        this.state.tabWindowStart = window.end;
        this.state.tabWindowAnchor = String(this.state.sessionId || '');
    }

    /** All tabs in strip order, before winnowing to the visible page. */
    protected allItems(): TabItem[] {
        return resolveSessionTabs(this.state).map(session => {
            const active = session.id === this.state.sessionId || !!session.current;
            const seenAt = this.state.sessionTabSeenAt?.[session.id];
            const unread = !active && seenAt != null && (Number(session.updatedAt) || 0) > seenAt;
            const mark = resolveTabMark(active ? {
                failed: !!this.state.lastError,
                approvals: this.state.pendingApprovals?.map(item => item.id),
                running: this.state.status === 'running' || this.state.status === 'reasoning'
            } : this.state.sessionTabAttention?.[session.id]);
            const indicator = mark || (unread ? 'unread' : undefined);
            return {
                id: session.id,
                label: ` ${this.tabTitle(session)} `,
                active,
                ...(indicator ? { state: indicator, stateLabel: formatUiLabel(this.translator, `agent.web.${tabAttentionLabels[indicator]}`, indicator) } : {}),
                // Browsers reveal the close affordance on hover (like every
                // other tab strip); the terminal keeps it on the active tab.
                showClose: (active ? true : (this.state.tabCloseOnHover ? 'hover' : false)) as TabItem['showClose']
            };
        });
    }

    /**
     * Window the strip around the active tab (or around the page the user
     * scrolled to) and report whether the arrows can page further. Selecting
     * another tab re-centers because the manual page is anchored to the session
     * that was active when the arrows were used.
     */
    protected resolveWindow(items: TabItem[]): TabWindow {
        const all: TabWindow = {
            visible: items,
            start: 0,
            end: items.length,
            canBack: false,
            canForward: false,
            backStart: 0
        };
        const columns = Math.floor(Number(this.state.tabStripColumns) || 0);
        if (!items.length || columns <= 0) {
            this.lastWindow = { start: 0, end: items.length };
            return all;
        }
        const widthOf = (item: TabItem): number => getDisplayWidth(item.label) + (item.showClose ? 3 : 0) + (item.state ? 1 : 0);
        const total = items.reduce((sum, item) => sum + widthOf(item), 0);
        const plainBudget = Math.max(12, columns - getDisplayWidth(this.createLabel) - 1);
        if (total <= plainBudget) {
            this.lastWindow = { start: 0, end: items.length };
            return all;
        }
        // The single "more" control keeps one stable cell at the end of the
        // strip; the menu lists every tab instead of paging with arrows.
        const overflowBudget = getDisplayWidth(this.overflowLabel);
        const budget = Math.max(4, plainBudget - overflowBudget);
        const sessionId = String(this.state.sessionId || '');
        const activeById = sessionId ? items.findIndex(item => item.id === sessionId) : -1;
        const active = Math.max(0, activeById >= 0 ? activeById : items.findIndex(item => item.active));
        // A manual page is anchored to the session that was active when the
        // arrows were used, so selecting another tab re-centers the strip.
        const anchor = String(this.state.tabWindowAnchor || '');
        const manual = anchor && anchor === sessionId ? this.state.tabWindowStart : -1;
        const window = resolveStripWindow({
            count: items.length,
            widthOf: index => widthOf(items[index]),
            active,
            budget,
            start: manual
        });
        this.lastWindow = { start: window.start, end: window.end };
        return {
            visible: items.slice(window.start, window.end),
            start: window.start,
            end: window.end,
            canBack: window.canBack,
            canForward: window.canForward,
            backStart: window.backStart
        };
    }

    get createLabel(): string {
        return ' + ';
    }

    get renameLabel(): string {
        return formatPanelLabel(this.translator, 'sessions', 'rename', 'Rename tab');
    }

    get closeLabel(): string {
        return '✕';
    }

    select(id: string): void {
        rememberSessionTabVisit(this.state, this.state.sessionId);
        rememberSessionTabVisit(this.state, id);
        markSessionTabSeen(this.state, id);
        this.state.sessionTabsAction?.select?.(id);
    }

    create(): void {
        this.state.sessionTabsAction?.create?.();
    }

    close(id: string): void {
        this.state.sessionTabsAction?.close?.(id);
    }

    reorder(ids: string[]): void {
        const reordered = new Set(ids);
        const open = this.state.openSessionIds || [];
        let index = 0;
        // Keep open tabs belonging to other projects in their original slots.
        const next = open.map(id => reordered.has(id) ? ids[index++] : id);
        this.state.setOpenSessionIds([...next, ...ids.slice(index)]);
    }

    rename(id: string, title: string): void {
        this.state.sessionTabsAction?.rename?.(id, title);
    }

    /** Tab names use the session topic/title, never the raw session id. */
    protected tabTitle(session: SessionItem): string {
        return resolveSessionTitle(
            session,
            formatUiLabel(this.translator, 'agent.menu.panel.sessions.untitled', 'New session')
        );
    }
}
