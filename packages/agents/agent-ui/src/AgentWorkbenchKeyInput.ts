import { decodeGlobalKey } from './AgentConsoleStreamHelpers';

/** Adapter for the shared workbench; the host owns its reactive state and actions. */
export interface AgentWorkbenchKeyInputHost {
    visible: boolean;
    /** Modal input, especially pending approvals, must be routed before the workbench. */
    inputBlocked: boolean;
    focus: 'projects' | 'sessions';
    projectIds: readonly string[];
    selectedProjectId: string;
    sessionIds: readonly string[];
    selectedSessionId: string;
    search: string;
    selectProject(id: string): void;
    selectSession(id: string): void;
    setSearch(value: string): void;
    openSession(id: string): void | Promise<void>;
    dismiss(): void | Promise<void>;
}

function move(ids: readonly string[], selected: string, delta: number): string | undefined {
    if (!ids.length) return undefined;
    const current = ids.indexOf(selected);
    return ids[Math.max(0, Math.min(ids.length - 1, current < 0 ? (delta > 0 ? 0 : ids.length - 1) : current + delta))];
}

/**
 * Consume raw terminal input before composer/global Escape handling, but only
 * after giving modal prompts priority. projectIds includes the all-projects
 * entry (empty id), and sessionIds follows the displayed grouped order.
 */
export async function handleAgentWorkbenchKeyInput(host: AgentWorkbenchKeyInputHost, raw: string): Promise<boolean> {
    if (!host.visible || host.inputBlocked || !raw) return false;
    const key = decodeGlobalKey(raw);
    if (key === 'escape') {
        if (host.search) host.setSearch('');
        else await host.dismiss();
        return true;
    }
    if (key === 'tab' || key === 'shift+tab' || key === 'left' || key === 'right') {
        host.focus = key === 'left' ? 'projects' : key === 'right' ? 'sessions' : host.focus === 'projects' ? 'sessions' : 'projects';
        return true;
    }
    if (key === 'up' || key === 'down' || key === 'home' || key === 'end') {
        const projects = host.focus === 'projects';
        const ids = projects ? host.projectIds : host.sessionIds;
        const selected = projects ? host.selectedProjectId : host.selectedSessionId;
        const next = key === 'home' ? ids[0] : key === 'end' ? ids[ids.length - 1] : move(ids, selected, key === 'down' ? 1 : -1);
        if (next !== undefined) {
            if (projects) host.selectProject(next);
            else host.selectSession(next);
        }
        return true;
    }
    if (key === 'enter') {
        if (host.focus === 'projects') host.focus = 'sessions';
        else if (host.sessionIds.includes(host.selectedSessionId)) await host.openSession(host.selectedSessionId);
        return true;
    }
    if (/^[\u007f\b]+$/.test(raw)) {
        host.setSearch(Array.from(host.search).slice(0, -raw.length).join(''));
        host.focus = 'sessions';
        return true;
    }
    // Raw text preserves case and pasted chunks, unlike keymap normalization.
    if (!/[\x00-\x1f\x7f]/.test(raw)) {
        host.setSearch(host.search + raw);
        host.focus = 'sessions';
        return true;
    }
    return false;
}
