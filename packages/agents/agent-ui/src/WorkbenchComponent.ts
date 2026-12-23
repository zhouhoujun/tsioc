import { Attribute, Component, EventEmitter } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { formatUiLabel } from './agent-ui.i18n';
import { TruncatedTextComponent } from '@tsdi/components/ui/truncated-text';
import { HoverCardComponent } from '@tsdi/components/ui/hover-card';
import { IconDirective } from '@tsdi/components/ui/icon';
import type { AgentWorkbench } from './Workbench';

export interface WorkbenchProjectView { id: string; label: string; initial?: string; count?: number; color?: string; icon?: string; workspace?: string; detail?: string; activity?: string; }
export interface WorkbenchSessionView { id: string; title: string; detail?: string; projectId?: string; attention?: string; }
export interface WorkbenchGroupView { label: string; sessions: WorkbenchSessionView[]; }

/** Renderer-neutral workbench. The host owns filtering, grouping and navigation. */
@Component({
    selector: 'agent-workbench',
    imports: [TruncatedTextComponent, HoverCardComponent, IconDirective],
    template: `
    <div class="agent-workbench" data-semantic-kind="agent-workbench">
        <div class="home-layout">
            <aside class="home-projects" aria-label="{{projectsText}}">
                <label class="home-column-title">{{projectsText}}</label>
                <button type="button" class="home-project" [class]="resolvedSelectedProjectId === '' ? 'is-active' : ''" aria-pressed="{{!resolvedSelectedProjectId}}" @click="selectProject('')">
                    <span>{{resolvedFocus === 'projects' && !resolvedSelectedProjectId ? '› ' : ''}}{{allProjectsText}}</span><span class="home-project-count">{{resolvedTotalSessions}}</span>
                </button>
                <button type="button" class="home-project" v-for="project in resolvedProjects" [class]="resolvedSelectedProjectId === project.id ? 'is-active' : ''" aria-pressed="{{resolvedSelectedProjectId === project.id}}" @click="selectProject(project.id)" @contextmenu="contextProject(project, $event)">
                    <ui-hover-card class="home-project-hover" :ariaLabel="project.label" placement="bottom" style="--ui-border: var(--agent-web-border); --ui-overlay-bg: var(--agent-web-panel)">
                        <span class="home-project-icon" [style]="projectStyle(project)"><img v-if="!workbenchProjectFocused(project) && projectIconUrl(project)" class="home-project-icon-image" :src="project.icon" alt="" /><span v-else>{{workbenchProjectFocused(project) ? '›' : projectGlyph(project)}}</span></span><ui-truncated-text class="home-project-label" :text="project.label" :maxWidth="22"></ui-truncated-text>
                        <span slot="content" style="display:flex;flex-direction:column;gap:2px;min-width:18ch;max-width:44ch">
                            <strong style="font-weight:600">{{project.label}}</strong>
                            <span v-if="project.workspace" style="color:var(--agent-web-muted);font-family:var(--agent-web-mono);font-size:11px">{{project.workspace}}</span>
                            <span v-if="project.detail" style="color:var(--agent-web-muted)">{{project.detail}}</span>
                            <span v-if="project.activity" style="color:var(--agent-web-muted)">{{project.activity}}</span>
                        </span>
                    </ui-hover-card><span class="home-project-count">{{project.count}}</span>
                </button>
            </aside>
            <section class="home-sessions">
                <div class="home-head"><label class="home-column-title">{{sessionsText}}</label><button type="button" class="home-primary" @click="newSession"><icon name="plus" size="sm"></icon><span>{{newSessionText}}</span></button></div>
                <input class="home-search" type="search" [value]="resolvedSearch" placeholder="{{searchPlaceholderText}}" aria-label="{{searchText}}" @input="changeSearch($event)" />
                <div class="home-signals" v-if="resolvedPinnedCount || resolvedBlockedCount || resolvedApprovalCount" aria-label="{{signalsAria}}">
                    <button type="button" class="home-signal is-attention" v-if="resolvedApprovalCount" @click="openApprovals">{{resolvedApprovalCount}} {{approvalsText}}</button>
                    <span class="home-signal is-blocked" v-if="resolvedBlockedCount">{{resolvedBlockedCount}} {{blockedText}}</span>
                    <span class="home-signal" v-if="resolvedPinnedCount">{{resolvedPinnedCount}} {{pinnedText}}</span>
                </div>
                <label v-if="resolvedLoading">{{loadingText}}</label>
                <div class="home-error" v-if="resolvedError" role="alert"><label>{{resolvedError}}</label><button type="button" @click="retry"><icon name="refresh" size="sm"></icon><span>{{retryText}}</span></button></div>
                <div class="home-home-summary"><span>{{resolvedSummary}}</span><span class="home-summary-key">{{shortcutText}}</span></div>
                <div class="home-group" v-for="group in resolvedGroups">
                    <label class="home-section">{{group.label}}</label>
                    <button type="button" class="home-session" v-for="session in group.sessions" aria-selected="{{resolvedFocus === 'sessions' && resolvedSelectedSessionId === session.id}}" @click="openSession(session.id)" @contextmenu="contextSession(session, $event)">
                        <ui-hover-card class="home-session-hover" :ariaLabel="session.title" placement="bottom" style="flex:1;min-width:0;--ui-border: var(--agent-web-border); --ui-overlay-bg: var(--agent-web-panel)">
                            <span class="home-session-title"><span v-if="resolvedFocus === 'sessions' && resolvedSelectedSessionId === session.id">› </span><ui-truncated-text :text="session.title" :maxWidth="42"></ui-truncated-text></span>
                            <span slot="content" style="display:flex;flex-direction:column;gap:2px;min-width:16ch">
                                <strong style="font-weight:600">{{session.title}}</strong>
                                <span style="color:var(--agent-web-muted)">{{session.detail}}</span>
                                <span style="color:var(--agent-web-muted);font-family:var(--agent-web-mono);font-size:11px">{{session.projectId}}</span>
                                <span v-if="session.attention" style="color:var(--agent-web-danger, #f06a6a)">{{session.attention}}</span>
                            </span>
                        </ui-hover-card><span class="home-session-attention" v-if="session.attention">{{session.attention}}</span><span class="home-session-age">{{session.detail}}</span>
                    </button>
                </div>
                <label class="home-section" v-if="!resolvedLoading && !resolvedError && !hasSessions">{{emptyText}}</label>
            </section>
        </div>
        <div class="home-actions"><button type="button" v-if="resolvedAddProjectAvailable" @click="openAddProject"><icon name="folder-plus" size="sm"></icon><span>{{addProjectText}}</span></button><button type="button" v-if="resolvedAutomationsAvailable" @click="openAutomations"><icon name="context" size="sm"></icon><span>{{automationsText}}</span></button><button type="button" v-if="resolvedManageAvailable" @click="openManage"><icon name="sessions" size="sm"></icon><span>{{manageText}}</span></button><button type="button" v-if="resolvedHelpAvailable" @click="openHelp"><icon name="help" size="sm"></icon><span>{{helpText}}</span></button><button type="button" v-if="resolvedTeamsAvailable" @click="openTeams"><icon name="users" size="sm"></icon><span>{{teamsText}}</span></button><button type="button" @click="openSettings"><icon name="settings" size="sm"></icon><span>{{settingsText}}</span></button></div>
    </div>`
})
export class WorkbenchComponent {
    constructor(@Optional() private translator?: TranslatorService) {}

    @Attribute() workbench?: AgentWorkbench;
    @Attribute() projects: WorkbenchProjectView[] = [];
    @Attribute() selectedProjectId = '';
    @Attribute() selectedSessionId = '';
    @Attribute() focus = '';
    @Attribute() teamsAvailable = true;
    @Attribute() totalSessions = 0;
    @Attribute() search = '';
    @Attribute() summary = '';
    @Attribute() groups: WorkbenchGroupView[] = [];
    @Attribute() loading = false;
    @Attribute() error = '';
    @Attribute() pinnedCount = 0;
    @Attribute() blockedCount = 0;
    @Attribute() approvalCount = 0;
    @Attribute() helpAvailable = false;
    @Attribute() manageAvailable = false;
    @Attribute() addProjectAvailable = false;
    @Attribute() automationsAvailable = false;
    /** Optional host-localized labels, for hosts with their own locale lifecycle. */
    @Attribute() labels: Record<string, string> = {};
    @Attribute() projectAction = new EventEmitter<string>();
    /** Jump to the session that holds a pending approval. */
    @Attribute() approvalAction = new EventEmitter<void>();
    /** Open a host context menu for a project row; the page owns position/actions. */
    @Attribute() projectContextAction = new EventEmitter<[string, Event]>();
    @Attribute() searchAction = new EventEmitter<string>();
    @Attribute() sessionAction = new EventEmitter<string>();
    /** Open a host context menu for a session row; the page owns position/actions. */
    @Attribute() sessionContextAction = new EventEmitter<[string, Event]>();
    @Attribute() newSessionAction = new EventEmitter<void>();
    @Attribute() settingsAction = new EventEmitter<void>();
    @Attribute() teamsAction = new EventEmitter<void>();
    @Attribute() helpAction = new EventEmitter<void>();
    @Attribute() manageAction = new EventEmitter<void>();
    @Attribute() addProjectAction = new EventEmitter<void>();
    @Attribute() automationsAction = new EventEmitter<void>();
    @Attribute() retryAction = new EventEmitter<void>();

    private label(key: string, fallback: string): string { return this.labels[key] || formatUiLabel(this.translator, `agent.web.${key}`, fallback); }
    get projectsText(): string { return this.workbench?.projectsText ?? this.label('projects', 'Projects'); }
    get allProjectsText(): string { return this.workbench?.allProjectsText ?? this.label('allProjects', 'All projects'); }
    get sessionsText(): string { return this.workbench?.sessionsText ?? this.label('sessions', 'Sessions'); }
    get newSessionText(): string { return this.workbench?.newSessionText ?? this.label('newSession', 'New session'); }
    get searchText(): string { return this.workbench?.searchText ?? this.label('searchSessions', 'Search sessions'); }
    get searchPlaceholderText(): string { return this.workbench?.searchPlaceholderText ?? this.label('searchSessions', 'Search sessions'); }
    get loadingText(): string { return this.workbench?.loadingText ?? this.label('loading', 'Loading...'); }
    get retryText(): string { return this.workbench?.retryText ?? this.label('retry', 'Retry'); }
    get shortcutText(): string { return this.workbench?.shortcutText ?? this.label('shortcut', 'Ctrl K to search'); }
    get emptyText(): string { return this.workbench?.emptyText ?? this.label('empty', 'No sessions match this view.'); }
    get pinnedText(): string { return this.workbench?.pinnedText ?? this.label('pinned', 'pinned'); }
    get blockedText(): string { return this.workbench?.blockedText ?? this.label('blocked', 'needs attention'); }
    get approvalsText(): string { return this.workbench?.approvalsText ?? this.label('approvals', 'approvals'); }
    get helpText(): string { return this.workbench?.helpText ?? this.label('help', 'Help'); }
    get manageText(): string { return this.workbench?.manageText ?? this.label('manageSessions', 'Manage sessions'); }
    get addProjectText(): string { return this.workbench?.addProjectText ?? this.label('addProject', 'Add project'); }
    get settingsText(): string { return this.workbench?.settingsText ?? this.label('settings', 'Settings'); }
    get teamsText(): string { return this.workbench?.teamsText ?? this.label('teams', 'Teams'); }
    get automationsText(): string { return this.workbench?.automationsText ?? this.label('automations', 'Automations'); }
    get signalsAria(): string { return this.workbench?.signalsAria ?? this.label('sessions', 'Sessions'); }
    get hasSessions(): boolean { return (this.workbench?.groups ?? this.groups).some(group => group.sessions.length > 0); }
    get resolvedProjects(): WorkbenchProjectView[] { return this.workbench?.projects ?? this.projects; }
    get resolvedGroups(): WorkbenchGroupView[] { return this.workbench?.groups ?? this.groups; }
    get resolvedSelectedProjectId(): string { return this.workbench?.selectedProjectId ?? this.selectedProjectId; }
    get resolvedSelectedSessionId(): string { return this.workbench?.selectedSessionId ?? this.selectedSessionId; }
    get resolvedFocus(): string { return this.workbench?.focus ?? this.focus; }
    get resolvedSearch(): string { return this.workbench?.query ?? this.search; }
    get resolvedSummary(): string { return this.workbench?.summary ?? this.summary; }
    get resolvedTotalSessions(): number { return this.workbench?.totalSessions ?? this.totalSessions; }
    get resolvedPinnedCount(): number { return this.workbench?.pinnedCount ?? this.pinnedCount; }
    get resolvedBlockedCount(): number { return this.workbench?.blockedCount ?? this.blockedCount; }
    get resolvedApprovalCount(): number { return this.workbench?.approvalCount ?? this.approvalCount; }
    get resolvedTeamsAvailable(): boolean { return this.workbench?.teamsAvailable ?? this.teamsAvailable; }
    get resolvedHelpAvailable(): boolean { return this.workbench?.helpAvailable ?? this.helpAvailable; }
    get resolvedManageAvailable(): boolean { return this.workbench?.manageAvailable ?? this.manageAvailable; }
    get resolvedAddProjectAvailable(): boolean { return this.workbench?.addProjectAvailable ?? this.addProjectAvailable; }
    get resolvedAutomationsAvailable(): boolean { return this.workbench?.automationsAvailable ?? this.automationsAvailable; }
    get resolvedLoading(): boolean { return this.workbench?.loading ?? this.loading; }
    get resolvedError(): string { return this.workbench?.error ?? this.error; }

    workbenchProjectFocused(project: WorkbenchProjectView): boolean {
        return this.resolvedFocus === 'projects' && this.resolvedSelectedProjectId === project.id;
    }

    /** True for persisted icon URLs (images); plain names/emoji render as a glyph. */
    projectIconUrl(project: WorkbenchProjectView): boolean {
        return /^(?:https?:\/\/|\/|data:image\/|\.{1,2}\/)/i.test(String(project.icon || '').trim());
    }

    projectGlyph(project: WorkbenchProjectView): string {
        const icon = String(project.icon || '').trim();
        if (icon) {
            return Array.from(icon)[0].toUpperCase();
        }
        return project.initial || String(project.label || '').slice(0, 1).toUpperCase();
    }

    projectStyle(project: WorkbenchProjectView | string): string {
        const id = typeof project === 'string' ? project : project.id;
        const color = typeof project === 'string' ? '' : String(project.color || '').trim();
        const match = /^#([0-9a-f]{6})$/i.exec(color);
        if (match) {
            const value = parseInt(match[1], 16);
            const red = (value >> 16) & 255;
            const green = (value >> 8) & 255;
            const blue = value & 255;
            const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
            return `background:${match[0]};color:${luminance > 0.6 ? '#101010' : '#ffffff'}`;
        }
        let hue: number;
        if (this.workbench && typeof this.workbench.projectHue === 'function') {
            hue = this.workbench.projectHue(id);
        } else {
            hue = this.projectHue(id);
        }
        return `background:hsl(${hue} 42% 28%);color:hsl(${hue} 72% 80%)`;
    }

    projectHue(id: string): number {
        // FNV-1a spreads sibling keys (`ws1`, `ws2`, …) across the hue wheel;
        // a per-character modulo keeps them one degree apart.
        let hash = 2166136261;
        for (const char of String(id || '')) {
            hash ^= char.charCodeAt(0);
            hash = Math.imul(hash, 16777619);
        }
        return Math.abs(hash) % 360;
    }

    selectProject(id: string): void { this.projectAction.emit(id); }
    openApprovals(): void { this.approvalAction.emit(); }
    contextProject(project: WorkbenchProjectView, event: Event): void { this.projectContextAction.emit([project.id, event]); }
    openSession(id: string): void { this.sessionAction.emit(id); }
    contextSession(session: WorkbenchSessionView, event?: Event): void {
        event?.preventDefault?.();
        this.sessionContextAction.emit([session.id, event as Event]);
    }
    newSession(): void { this.newSessionAction.emit(); }
    openSettings(): void { this.settingsAction.emit(); }
    openTeams(): void { this.teamsAction.emit(); }
    openAutomations(): void { this.automationsAction.emit(); }
    openHelp(): void { this.helpAction.emit(); }
    openManage(): void { this.manageAction.emit(); }
    openAddProject(): void { this.addProjectAction.emit(); }
    retry(): void { this.retryAction.emit(); }
    changeSearch(event: { target?: { value?: unknown } }): void { this.searchAction.emit(String(event?.target?.value ?? '')); }
}
