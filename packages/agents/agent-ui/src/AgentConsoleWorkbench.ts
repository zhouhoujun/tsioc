import { handleAgentWorkbenchKeyInput } from './AgentWorkbenchKeyInput';
import type { TerminalInputSequenceResult } from './console-ports';
import { formatSessionAge } from './AgentConsoleFormatters';
import { formatAgentUiLabel, type AgentUiTranslator } from './agent-ui.i18n';
import type { AgentConsoleSessionService } from './AgentConsoleSessionService';
import { filterAgentWorkbenchSessions, groupAgentWorkbenchSessions, projectAgentWorkbenchProjects, summarizeAgentWorkbenchSessions, type AgentWorkbenchSession } from './AgentWorkbenchSessionProjection';

/** State and actions for the console host of the shared workbench. */
export class AgentConsoleWorkbench {
    visible = false;
    private unsafeRevision?: number;
    private unsafeSurface?: object;
    private awaitingSafeFrame = false;
    loading = false;
    error = '';
    selectedProject = '';
    selectedSessionId = '';
    focus: 'projects' | 'sessions' = 'sessions';
    query = '';
    sessions: AgentWorkbenchSession[] = [];
    private loadVersion = 0;
    private transitionVersion = 0;
    private readonly tabs = new Map<string, { visible: boolean; query: string; selectedProject: string; selectedSessionId: string; focus: 'projects' | 'sessions' }>();

    leaveSession(id: string): number {
        const transition = ++this.transitionVersion;
        if (id) this.tabs.set(id, { visible: this.visible, query: this.query, selectedProject: this.selectedProject, selectedSessionId: this.selectedSessionId, focus: this.focus });
        ++this.loadVersion;
        if (this.visible) this.markFrameUnsafe();
        this.visible = false;
        this.loading = false;
        this.error = '';
        this.sessions = [];
        this.query = '';
        this.selectedProject = '';
        this.selectedSessionId = '';
        this.focus = 'sessions';
        return transition;
    }
    enterSession(id: string, transition: number): void {
        if (transition !== this.transitionVersion) return;
        const saved = this.tabs.get(id);
        if (!saved) return;
        this.query = saved.query;
        this.selectedProject = saved.selectedProject;
        this.selectedSessionId = saved.selectedSessionId;
        this.focus = saved.focus;
        if (saved.visible) void this.show();
    }
    forgetSession(id: string): void { this.tabs.delete(id); }

    constructor(private host: AgentConsoleWorkbenchHost) {}

    bindHost(host: AgentConsoleWorkbenchHost): void { this.host = host; }

    get projects() { return projectAgentWorkbenchProjects(this.sessions); }
    get filtered() { return filterAgentWorkbenchSessions(this.sessions, this.selectedProject, this.query); }
    get signals() { return summarizeAgentWorkbenchSessions(this.filtered); }
    get groups() {
        return groupAgentWorkbenchSessions(this.filtered).map(group => ({
            label: this.label(group.label, group.label),
            sessions: group.sessions.map(session => ({ id: session.id, title: session.title, detail: formatSessionAge(session.lastActiveAt) }))
        }));
    }
    get summary() {
        const count = this.filtered.length;
        return `${count} ${this.label(count === 1 ? 'session' : 'sessionsCount', count === 1 ? 'session' : 'sessions')}`;
    }
    private label(key: string, fallback: string): string { return formatAgentUiLabel(this.host.translator(), `agent.web.${key}`, fallback); }

    async show(): Promise<void> { this.visible = true; this.awaitingSafeFrame = true; await this.load(); }
    hide(): void {
        if (this.visible) this.markFrameUnsafe();
        this.visible = false;
        ++this.loadVersion;
    }
    private markFrameUnsafe(): void {
        const surface = this.host.surface?.();
        this.unsafeSurface = surface?.getRenderedFrameSurface ? surface.getRenderedFrameSurface() : surface || undefined;
        this.unsafeRevision = surface?.getRenderedFrameRevision?.();
        this.awaitingSafeFrame = true;
    }
    /** Frames are safe again only after the hidden workbench has actually been rendered away. */
    canCaptureFrame(): boolean {
        if (this.visible) return false;
        if (!this.awaitingSafeFrame) return true;
        const surface = this.host.surface?.();
        const revision = surface?.getRenderedFrameRevision?.();
        const identity = surface?.getRenderedFrameSurface ? surface.getRenderedFrameSurface() : surface;
        if (identity && revision !== undefined && (this.unsafeSurface === identity ? this.unsafeRevision !== undefined && revision > this.unsafeRevision : revision > 0)) {
            this.awaitingSafeFrame = false;
            return true;
        }
        return false;
    }
    async load(): Promise<void> {
        const version = ++this.loadVersion;
        this.loading = true;
        this.error = '';
        try {
            const choices = await this.host.service()?.listSessions(this.host.currentSession()) || [];
            if (version !== this.loadVersion) return;
            this.sessions = choices.map(item => ({
                id: item.id, title: item.title || item.summary || item.id,
                projectId: item.projectId || item.projectKey || item.workspace || '',
                lastActiveAt: item.lastActiveAt || item.createdAt || 0,
                status: item.threadStatus || '',
                pinned: item.pinned === true
            }));
            this.ensureSelection();
        } catch (error) {
            if (version === this.loadVersion) this.error = error instanceof Error ? error.message : String(error);
        } finally {
            if (version === this.loadVersion) this.loading = false;
        }
    }
    private ensureSelection(): void {
        const ids = this.filtered.map(session => session.id);
        if (!ids.includes(this.selectedSessionId)) this.selectedSessionId = ids[0] || '';
    }
    selectProject(id: string): void { this.selectedProject = id; this.ensureSelection(); }
    searchChanged(query: string): void { this.query = query; this.ensureSelection(); }
    async handleKey(decoded: TerminalInputSequenceResult, rawChunk: string, inputBlocked: boolean): Promise<boolean> {
        if (!this.visible || inputBlocked) return false;
        // Preserve global cancellation/interrupt shortcuts while insulating the composer.
        if (!decoded.paste && (decoded.text === '\x03' || decoded.text === '\x04')) return false;
        if (decoded.paste) {
            this.searchChanged(this.query + decoded.text.replace(/[\r\n\t]+/g, ' '));
            this.focus = 'sessions';
            return true;
        }
        const keys: Record<string, string> = { up: '\x1b[A', down: '\x1b[B', left: '\x1b[D', right: '\x1b[C', home: '\x1b[H', end: '\x1b[F', return: '\r', newline: '\n', escape: '\x1b', tab: '\t' };
        const raw = decoded.text === '\x1b[Z' ? decoded.text : decoded.controlKey ? keys[decoded.controlKey] || '' : decoded.text || rawChunk;
        const self = this;
        await handleAgentWorkbenchKeyInput({
            get visible() { return self.visible; }, inputBlocked,
            get focus() { return self.focus; }, set focus(value) { self.focus = value; },
            get projectIds() { return ['', ...self.projects.map(project => project.id)]; },
            get selectedProjectId() { return self.selectedProject; },
            get sessionIds() { return self.groups.flatMap(group => group.sessions.map(session => session.id)); },
            get selectedSessionId() { return self.selectedSessionId; }, get search() { return self.query; },
            selectProject: id => self.selectProject(id), selectSession: id => { self.selectedSessionId = id; },
            setSearch: value => self.searchChanged(value), openSession: id => self.open(id), dismiss: () => self.hide()
        }, raw);
        return true;
    }
    async open(id: string): Promise<void> { this.hide(); await this.host.openSession(id); }
    async create(): Promise<void> { this.hide(); await this.host.command('/new'); }
    settings(): void { this.hide(); void this.host.command('/settings'); }
    help(): void { this.hide(); void this.host.command('/help'); }
    retry(): void { void this.load(); }
}

export function bindConsoleWorkbench(self: any): AgentConsoleWorkbench {
    const workbench: AgentConsoleWorkbench = self.workbench;
    workbench.bindHost({
        service: () => self.sessionService,
        currentSession: () => self.state.sessionId,
        openSession: id => self.openSession(id, id ? undefined : { fresh: true }),
        command: value => self.handleCommand(value),
        translator: () => self.translator,
        surface: () => self.surfaceAccessor
    });
    return workbench;
}

export interface AgentConsoleWorkbenchHost {
    service: () => AgentConsoleSessionService | null | undefined;
    currentSession: () => string;
    openSession: (id?: string) => Promise<void>;
    command: (command: string) => Promise<unknown>;
    translator: () => AgentUiTranslator | undefined;
    surface?: () => { getRenderedFrameSurface?(): object | undefined; getRenderedFrameRevision?(): number } | null | undefined;
}
