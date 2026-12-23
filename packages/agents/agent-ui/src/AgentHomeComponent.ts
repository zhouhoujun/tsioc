import { Attribute, Component, NoReactive, OnInit } from '@tsdi/components';
import { isObservable, tap, type Observable } from 'rxjs';
import { AgentWorkbenchComponent, type AgentWorkbenchGroupView, type AgentWorkbenchProjectView } from './AgentWorkbenchComponent';
import { ContextMenuComponent, type ContextMenuItem } from '@tsdi/components/ui/context-menu';
import { KbdComponent } from '@tsdi/components/ui/kbd';
import { DialogComponent } from '@tsdi/components/ui/dialog';
import { AgentDirectoryPickerComponent } from './AgentDirectoryPickerComponent';
import type { AgentConsoleProjectMetadata } from './AgentConsoleProjectMetadata';
import { agentWorkbenchProjectWorkspace, agentWorkbenchProjectWorkspaces, filterAgentWorkbenchSessions, groupAgentWorkbenchSessions, projectAgentWorkbenchProjects, summarizeAgentWorkbenchSessions, type AgentWorkbenchSessionGroup } from './AgentWorkbenchSessionProjection';
import type { AgentHomeAdapter, AgentHomeApprovalSummary, AgentHomeProjectGitDetail, AgentHomeSession, AgentHomeViewData } from './AgentHomeAdapter';

type HomeSession = AgentHomeSession;

const HOME_TEXT: Record<string, string> = {
    home: 'Home', project: 'project', projects: 'Projects', lastActive: 'Last active {time}',
    gitUnavailable: 'Not a Git workspace', gitBranchUnavailable: 'Unavailable', gitBranch: 'Branch', gitChanges: 'changed files',
    session: 'session', sessionsCount: 'sessions', newSession: 'New session', approvalBadge: '{count} approvals',
    addProject: 'Add project', helpClose: 'Close', manageSessions: 'Manage sessions', hideArchived: 'Hide archived',
    showArchived: 'Show archived', archived: 'Archived', save: 'Save', rename: 'Rename', unpin: 'Unpin', pin: 'Pin',
    archive: 'Archive', unarchive: 'Unarchive', noSessions: 'No sessions yet', helpTitle: 'Keyboard shortcuts',
    helpSearch: 'Search all', helpCommands: 'Commands', helpMentions: 'Mentions', helpSend: 'Send', helpInterrupt: 'Interrupt',
    helpWorkbench: 'Home workbench', projectSettings: 'Project settings', lessThanMinute: '<1m', minutesAgo: '{count}m',
    hoursAgo: '{count}h', daysAgo: '{count}d'
};

const EMPTY_HOME_DATA: AgentHomeViewData = {
    sessions: [],
    approvals: { count: 0, sessionCounts: {} },
    metadata: {},
    details: {}
};

function projectLabel(projectId: string): string {
    const value = String(projectId || '').replace(/^workspace:/, '').replace(/[\\/]+$/, '');
    const parts = value.split(/[\\/]+/).filter(Boolean);
    return parts[parts.length - 1] || value || 'Workspace';
}

/** Shared Home workspace: project/session overview, manage/add-project dialogs and menus. */
@Component({
    selector: 'agent-home',
    imports: [AgentWorkbenchComponent, ContextMenuComponent, KbdComponent, DialogComponent, AgentDirectoryPickerComponent],
    template: `
    <div class="agent-web-home-content">
        <header class="agent-web-home-head">
            <div class="agent-web-home-heading">
                <h1>{{text('home')}}</h1>
                <p v-if="workspacePath">{{workspacePath}}</p>
            </div>
            <span class="agent-web-home-badge">{{projects.length}} {{text(projects.length === 1 ? 'project' : 'projects')}} · {{totalSessionSummaryLabel}}</span>
        </header>
        <div class="console-panel console-home-panel">
            <agent-workbench :projects="projects" :selectedProjectId="selectedProject" :totalSessions="sessions.length"
                :search="query" :summary="sessionSummaryLabel" :groups="workbenchGroups" :labels="workbenchLabels"
                :pinnedCount="signals.pinned" :blockedCount="signals.blocked" :approvalCount="approvalCount" :helpAvailable="true" :manageAvailable="true" :addProjectAvailable="true" :automationsAvailable="true"
                :loading="loading" :error="error" @projectAction="selectProject" @searchAction="searchChanged"
                @sessionAction="openById" @projectContextAction="openProjectMenu" @newSessionAction="createSession" @settingsAction="openSettings"
                @teamsAction="openTeams" @helpAction="toggleHelp" @manageAction="toggleManage" @addProjectAction="toggleAddProject" @automationsAction="openAutomations" @retryAction="retryLoad" @sessionContextAction="openSessionMenu" @approvalAction="openPendingApproval"></agent-workbench>
        </div>
        <dialog-panel v-if="addProjectOpen" className="agent-web-picker agent-web-dialog" overlayOpen="true" backdrop="false"
            :title="text('addProject')" :closeTitle="text('helpClose')" :maxHeight="'72vh'"
            @closeAction="closeAddProject">
            <agent-directory-picker :labels="pickerLabels" @selectAction="openProject"
                @closeAction="closeAddProject"></agent-directory-picker>
        </dialog-panel>
        <dialog-panel v-if="manageOpen" className="agent-web-manage agent-web-dialog" overlayOpen="true" backdrop="false"
            :title="text('manageSessions')" :closeTitle="text('helpClose')" @closeAction="toggleManage">
            <div class="agent-web-manage-tools">
                <button type="button" class="agent-web-manage-action" @click="setManageArchived(!manageShowArchived)">{{manageShowArchived ? text('hideArchived') : text('showArchived')}}</button>
            </div>
            <div class="agent-web-manage-row" v-for="session in managedSessions" trackBy="id">
                <input class="agent-web-manage-rename" v-if="manageRenameId === session.id" type="text" autocomplete="off" spellcheck="false"
                    [value]="manageRenameValue" @input="updateManageRename($event)" @keydown="onManageRenameKeydown($event, session)" />
                <span class="agent-web-manage-title" v-else>{{sessionTitle(session)}}</span>
                <span class="agent-web-manage-meta">{{session.archived ? text('archived') : projectMeta(session)}}</span>
                <button type="button" class="agent-web-manage-action" v-if="manageRenameId === session.id" @click="commitRename(session)">{{text('save')}}</button>
                <button type="button" class="agent-web-manage-action" v-else @click="startRename(session)">{{text('rename')}}</button>
                <button type="button" class="agent-web-manage-action" @click="togglePinned(session)">{{session.pinned ? text('unpin') : text('pin')}}</button>
                <button type="button" class="agent-web-manage-action is-danger" @click="archiveSession(session)">{{session.archived ? text('unarchive') : text('archive')}}</button>
            </div>
            <label class="agent-web-help-row" v-if="!managedSessions.length">{{text('noSessions')}}</label>
        </dialog-panel>
        <ui-context-menu :open="sessionMenuOpen" :x="sessionMenuX" :y="sessionMenuY"
            :items="sessionMenuItems" @selectAction="sessionMenuSelectAction"
            @closeAction="sessionMenuCloseAction" ariaLabel="Session actions"></ui-context-menu>
        <ui-context-menu :open="projectMenuOpen" :x="projectMenuX" :y="projectMenuY"
            :items="projectMenuItems" @selectAction="projectMenuSelectAction"
            @closeAction="projectMenuCloseAction" :ariaLabel="text('projects')"></ui-context-menu>
        <dialog-panel v-if="helpOpen" className="agent-web-help agent-web-dialog" overlayOpen="true" backdrop="false"
            :title="text('helpTitle')" :closeTitle="text('helpClose')" @closeAction="toggleHelp">
            <div class="agent-web-help-row"><ui-kbd :keys="['Ctrl', 'K']"></ui-kbd><span>{{text('helpSearch')}}</span></div>
            <div class="agent-web-help-row"><ui-kbd :keys="['/']"></ui-kbd><span>{{text('helpCommands')}}</span></div>
            <div class="agent-web-help-row"><ui-kbd :keys="['@']"></ui-kbd><span>{{text('helpMentions')}}</span></div>
            <div class="agent-web-help-row"><ui-kbd :keys="['Enter']"></ui-kbd><span>{{text('helpSend')}}</span></div>
            <div class="agent-web-help-row"><ui-kbd :keys="['Esc']"></ui-kbd><span>{{text('helpInterrupt')}}</span></div>
            <div class="agent-web-help-row"><ui-kbd :keys="['/home']"></ui-kbd><span>{{text('helpWorkbench')}}</span></div>
        </dialog-panel>
    </div>
    `
})
export class AgentHomeComponent implements OnInit {
    homeData: AgentHomeViewData | Observable<AgentHomeViewData> = EMPTY_HOME_DATA;
    @NoReactive() private latestHomeData: AgentHomeViewData = EMPTY_HOME_DATA;
    selectedProject = '';
    query = '';
    error = '';
    loading = false;
    helpOpen = false;
    manageOpen = false;
    addProjectOpen = false;
    manageShowArchived = false;
    managedSessions: HomeSession[] = [];
    manageRenameId = '';
    manageRenameValue = '';
    sessionMenuOpen = false;
    sessionMenuId = '';
    sessionMenuX = 0;
    sessionMenuY = 0;
    projectMenuOpen = false;
    projectMenuId = '';
    projectMenuX = 0;
    projectMenuY = 0;

    @Attribute() labels: Record<string, string> = {};
    @Attribute() locale = 'en';
    @Attribute() workspace = '';
    @Attribute() adapter!: AgentHomeAdapter;

    private busy = false;

    private get currentHomeData(): AgentHomeViewData {
        const value: any = this.homeData;
        return value && !isObservable(value) ? value : (this.latestHomeData || EMPTY_HOME_DATA);
    }

    get sessions(): HomeSession[] { return this.currentHomeData.sessions || []; }
    get approvalCount(): number { return Number(this.currentHomeData.approvals?.count) || 0; }
    get approvalSessionCounts(): Record<string, number> { return this.currentHomeData.approvals?.sessionCounts || {}; }
    get projectMetadata(): Record<string, AgentConsoleProjectMetadata> { return this.currentHomeData.metadata || {}; }
    get projectDetails(): Record<string, AgentHomeProjectGitDetail> { return this.currentHomeData.details || {}; }

    text(key: string, params?: Record<string, unknown>): string {
        let value = this.labels[key] || HOME_TEXT[key] || key;
        for (const [name, replacement] of Object.entries(params || {})) {
            value = value.replace(new RegExp(`\\{${name}\\}`, 'g'), String(replacement));
        }
        return value;
    }

    /** Human project label (persisted metadata name, then directory basename; never `workspace:…`). */
    projectName(projectId: string): string {
        return String(this.projectMetadata[projectId]?.name || projectLabel(projectId));
    }

    /** Human project label for the manage list (never the raw `workspace:…` key). */
    projectMeta(session: HomeSession): string {
        return this.projectName(session.projectId);
    }

    get workspacePath(): string {
        return String(this.workspace || '').replace(/[\\/]+$/, '');
    }

    groupLabel(label: string): string {
        return this.text(label);
    }

    async onInit(): Promise<void> {
        if (typeof this.adapter?.observeHome === 'function') {
            this.bindObservableHome();
            return;
        }
        await this.load();
    }

    async reload(): Promise<void> {
        if (typeof this.adapter?.observeHome === 'function') {
            this.bindObservableHome();
            return;
        }
        await this.load();
    }

    private bindObservableHome(): void {
        const source = this.adapter.observeHome!();
        this.loading = true;
        this.error = '';
        this.homeData = source.pipe(tap({
            next: data => {
                this.latestHomeData = {
                    sessions: data?.sessions || [],
                    approvals: data?.approvals || { count: 0, sessionCounts: {} },
                    metadata: data?.metadata || {},
                    details: data?.details || {}
                };
                this.loading = false;
                this.error = '';
            },
            error: error => {
                this.error = error instanceof Error ? error.message : String(error);
                this.loading = false;
            }
        }));
    }

    get projects(): AgentWorkbenchProjectView[] {
        const workspaces = agentWorkbenchProjectWorkspaces(this.sessions);
        return projectAgentWorkbenchProjects(this.sessions, this.projectMetadata).map(project => {
            const workspace = workspaces[project.id] || '';
            const git = this.projectDetails[project.id];
            const latest = this.sessions
                .filter(session => session.projectId === project.id)
                .reduce((max, session) => Math.max(max, Number(session.lastActiveAt) || 0), 0);
            return {
                ...project,
                ...(workspace ? { workspace } : {}),
                ...(git ? { detail: this.projectGitText(git) } : {}),
                ...(latest ? { activity: this.text('lastActive', { time: this.relativeTime(latest) }) } : {})
            };
        });
    }

    /** Same Git wording as the terminal project details, scoped to this project's workspace. */
    projectGitText(detail: AgentHomeProjectGitDetail): string {
        if (!detail.gitAvailable) return this.text('gitUnavailable');
        const branch = detail.branch || this.text('gitBranchUnavailable');
        return `${this.text('gitBranch')}: ${branch} · ${detail.modified} ${this.text('gitChanges')}`;
    }

    get filteredSessions(): HomeSession[] {
        return filterAgentWorkbenchSessions(this.sessions, this.selectedProject, this.query);
    }

    get signals() {
        return summarizeAgentWorkbenchSessions(this.filteredSessions);
    }

    get sessionSummaryLabel(): string {
        const count = this.filteredSessions.length;
        return `${count} ${this.text(count === 1 ? 'session' : 'sessionsCount')}`;
    }

    /** Header badge reflects the whole workspace, not the current filter. */
    get totalSessionSummaryLabel(): string {
        const count = this.sessions.length;
        return `${count} ${this.text(count === 1 ? 'session' : 'sessionsCount')}`;
    }

    /** Home rows follow the same human-title contract as the shell tabs. */
    sessionTitle(session: HomeSession): string {
        const title = String(session.title || '').trim();
        return title && title !== session.id ? title : this.text('newSession');
    }

    get groupedSessions(): AgentWorkbenchSessionGroup<HomeSession>[] {
        return groupAgentWorkbenchSessions(this.filteredSessions);
    }

    get workbenchGroups(): AgentWorkbenchGroupView[] {
        return this.groupedSessions.map(group => ({
            label: this.groupLabel(group.label),
            sessions: group.sessions.map(session => {
                const approvals = this.approvalSessionCounts[session.id] || 0;
                return {
                    id: session.id,
                    title: this.sessionTitle(session),
                    detail: this.relativeTime(session.lastActiveAt),
                    projectId: this.projectName(session.projectId),
                    ...(approvals ? { attention: this.text('approvalBadge', { count: approvals }) } : {})
                };
            })
        }));
    }

    get workbenchLabels(): Record<string, string> {
        const keys = ['projects', 'allProjects', 'sessions', 'newSession', 'searchPlaceholder', 'searchSessions', 'searchShortcut', 'noSessions', 'settings', 'teams', 'automations', 'loading', 'retry', 'pinned', 'blocked', 'approvals', 'help', 'manageSessions', 'addProject'];
        return Object.fromEntries(keys.map(key => [key, this.text(key)]));
    }

    get pickerLabels(): Record<string, string> {
        const keys = ['folderSearchPlaceholder', 'recentWorkspaces', 'workspacePathPlaceholder', 'addWorkspace', 'removeWorkspace', 'cancel', 'selectFolder', 'loading', 'noSubfolders', 'noWorkspaces'];
        return Object.fromEntries(keys.map(key => [key, this.text(key)]));
    }

    protected async load(): Promise<void> {
        this.loading = true;
        this.error = '';
        try {
            const [sessions, approvals] = await Promise.all([
                this.adapter.listSessions(),
                this.adapter.pendingApprovals().catch(() => ({ count: 0, sessionCounts: {} })) as Promise<AgentHomeApprovalSummary>
            ]);
            const overview = await this.adapter.loadProjectOverview(sessions).catch(() => ({ metadata: {}, details: {} }));
            this.latestHomeData = {
                sessions,
                approvals: approvals || { count: 0, sessionCounts: {} },
                metadata: overview?.metadata || {},
                details: overview?.details || {}
            };
            this.homeData = this.latestHomeData;
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.loading = false;
        }
    }

    retryLoad(): void { void this.reload(); }
    toggleHelp(): void { this.helpOpen = !this.helpOpen; }
    toggleAddProject(): void {
        this.addProjectOpen = !this.addProjectOpen;
    }
    closeAddProject(): void {
        this.addProjectOpen = false;
    }
    async openProject(root: string): Promise<void> {
        const created = await this.adapter.createSession(root);
        if (!created) return;
        this.addProjectOpen = false;
        this.adapter.navigate(this.adapter.route(created.projectId, created.id));
    }
    toggleManage(): void {
        this.manageOpen = !this.manageOpen;
        if (this.manageOpen) {
            void this.loadManaged();
        }
    }
    startRename(session: HomeSession): void {
        this.manageRenameId = session.id;
        this.manageRenameValue = String(session.title || '').trim();
    }
    updateManageRename(event: Event): void {
        this.manageRenameValue = String((event.target as HTMLInputElement | null)?.value ?? '');
    }
    onManageRenameKeydown(event: KeyboardEvent, session: HomeSession): void {
        if (event.key === 'Enter') {
            event.preventDefault();
            void this.commitRename(session);
        } else if (event.key === 'Escape') {
            event.preventDefault();
            this.manageRenameId = '';
        }
    }
    async commitRename(session: HomeSession): Promise<void> {
        const title = this.manageRenameValue.trim();
        if (title && title !== session.title) {
            await this.adapter.setTitle(session.id, title);
        }
        this.manageRenameId = '';
        await Promise.all([this.reload(), this.loadManaged()]);
    }
    async loadManaged(): Promise<void> {
        this.managedSessions = await this.adapter.listSessions({ includeArchived: this.manageShowArchived });
    }
    setManageArchived(show: boolean): void {
        this.manageShowArchived = show;
        void this.loadManaged();
    }
    manageBackdrop(event: Event): void {
        if (event?.target === event?.currentTarget) {
            this.manageOpen = false;
        }
    }
    async togglePinned(session: HomeSession): Promise<void> {
        await this.adapter.setPinned(session.id, !session.pinned);
        await Promise.all([this.reload(), this.loadManaged()]);
    }
    async archiveSession(session: HomeSession): Promise<void> {
        await this.adapter.setArchived(session.id, !session.archived);
        await Promise.all([this.reload(), this.loadManaged()]);
    }
    helpBackdrop(event: Event): void {
        if (event?.target === event?.currentTarget) {
            this.helpOpen = false;
        }
    }
    searchChanged(query: string): void { this.query = query; }
    openById(id: string): void {
        const session = this.filteredSessions.find(item => item.id === id);
        if (session) this.open(session);
    }

    onSearch(event: Event): void {
        this.query = String((event.target as HTMLInputElement | null)?.value || '');
    }

    selectProject(projectId: string): void {
        this.selectedProject = projectId;
    }

    /** Attention strip action: jump to the first visible session with a pending approval. */
    openPendingApproval(): void {
        const hasApproval = (session: HomeSession) => (this.approvalSessionCounts[session.id] || 0) > 0;
        const session = this.filteredSessions.find(hasApproval) || this.sessions.find(hasApproval);
        if (session) this.open(session);
    }

    open(session: AgentHomeSession): void {
        this.adapter.navigate(this.adapter.route(session.projectId, session.id));
    }

    async createSession(): Promise<void> {
        await this.createSessionIn();
    }

    protected async createSessionIn(workspace?: string): Promise<void> {
        if (this.busy) return;
        this.busy = true;
        try {
            const created = await this.adapter.createSession(workspace);
            if (created) {
                this.adapter.navigate(this.adapter.route(created.projectId, created.id));
            }
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.busy = false;
        }
    }

    openSessionMenu([id, event]: [string, Event]): void {
        if (!this.sessions.some(session => session.id === id)) {
            return;
        }
        this.closeProjectMenu();
        event?.preventDefault?.();
        const pointer = event as MouseEvent;
        this.sessionMenuId = id;
        this.sessionMenuX = Number(pointer?.clientX) || 8;
        this.sessionMenuY = Number(pointer?.clientY) || 8;
        this.sessionMenuOpen = true;
    }

    get sessionMenuTarget(): HomeSession | undefined {
        return this.sessions.find(session => session.id === this.sessionMenuId);
    }

    get sessionMenuSelectAction(): (item: ContextMenuItem) => void {
        return item => this.sessionMenuSelect(item);
    }

    get sessionMenuCloseAction(): () => void {
        return () => this.closeSessionMenu();
    }

    get sessionMenuItems(): ContextMenuItem[] {
        const session = this.sessionMenuTarget;
        return [
            { id: 'pin', label: this.text(session?.pinned ? 'unpin' : 'pin') },
            { id: 'rename', label: this.text('rename') },
            { id: 'archive', label: this.text(session?.archived ? 'unarchive' : 'archive'), danger: true }
        ];
    }

    sessionMenuSelect(item: ContextMenuItem): void {
        const session = this.sessionMenuTarget;
        this.closeSessionMenu();
        if (!session) {
            return;
        }
        if (item.id === 'pin') {
            void this.togglePinned(session);
        } else if (item.id === 'rename') {
            this.manageOpen = true;
            this.startRename(session);
            // Open the manage list with the rename input already active; without
            // loading it the dialog showed "No sessions" when opened via the menu.
            void this.loadManaged();
        } else if (item.id === 'archive') {
            void this.archiveSession(session);
        }
    }

    closeSessionMenu(): void {
        this.sessionMenuOpen = false;
        this.sessionMenuId = '';
    }

    openProjectMenu([id, event]: [string, Event]): void {
        if (!this.projects.some(project => project.id === id)) {
            return;
        }
        this.closeSessionMenu();
        event?.preventDefault?.();
        const pointer = event as MouseEvent;
        this.projectMenuId = id;
        this.projectMenuX = Number(pointer?.clientX) || 8;
        this.projectMenuY = Number(pointer?.clientY) || 8;
        this.projectMenuOpen = true;
    }

    get projectMenuWorkspace(): string {
        const projectId = this.projectMenuId;
        if (!projectId) return '';
        const session = this.sessions.find(item => item.projectId === projectId);
        return agentWorkbenchProjectWorkspace(session || { projectId });
    }

    get projectMenuSelectAction(): (item: ContextMenuItem) => void {
        return item => this.selectProjectMenu(item);
    }

    get projectMenuCloseAction(): () => void {
        return () => this.closeProjectMenu();
    }

    get projectMenuItems(): ContextMenuItem[] {
        return [
            { id: 'new-session', label: this.text('newSession') },
            { id: 'settings', label: this.text('projectSettings') }
        ];
    }

    selectProjectMenu(item: ContextMenuItem): void {
        const workspace = this.projectMenuWorkspace;
        this.closeProjectMenu();
        if (item.id === 'settings') {
            this.adapter.openProjectSettings(workspace || undefined);
        } else if (item.id === 'new-session') {
            void this.createSessionIn(workspace || undefined);
        }
    }

    closeProjectMenu(): void {
        this.projectMenuOpen = false;
        this.projectMenuId = '';
    }

    relativeTime(timestamp: number): string {
        const minutes = Math.floor(Math.max(0, Date.now() - Number(timestamp || 0)) / 60000);
        if (minutes < 1) return this.text('lessThanMinute');
        if (minutes < 60) return this.text('minutesAgo', { count: minutes });
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return this.text('hoursAgo', { count: hours });
        return this.text('daysAgo', { count: Math.floor(hours / 24) });
    }

    openSettings(): void {
        this.adapter.navigate('/settings');
    }

    openTeams(): void {
        this.adapter.navigate('/teams');
    }

    openAutomations(): void {
        this.adapter.navigate('/automations');
    }

}
