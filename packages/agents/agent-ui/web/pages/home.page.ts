import { Component, OnDestroy, OnInit } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { AgentWebSessionCatalogService, AgentWebPendingApproval, AgentWebSessionSummary } from '../../web-console/session-catalog';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';
import { createAgentWebTranslator, setAgentWebDocumentTitle, type AgentWebTranslator } from '../web-i18n';
import { AgentWorkbenchComponent, type AgentWorkbenchGroupView, type AgentWorkbenchProjectView } from '../../src/AgentWorkbenchComponent';
import { ContextMenuComponent, type ContextMenuItem } from '@tsdi/components/ui/context-menu';
import { KbdComponent } from '@tsdi/components/ui/kbd';
import { DialogComponent } from '@tsdi/components/ui/dialog';
import { AgentDirectoryPickerComponent } from '../../src/AgentDirectoryPickerComponent';
import { AgentWebWorkspaceService } from '../../web-console/workspace-service';
import { agentWebProjectLabel, agentWebProjectSettingsUrl, loadAgentWebProjectMetadata, loadAgentWebProjectOverview, type AgentWebProjectGitDetail } from '../project-menu';
import type { AgentConsoleProjectMetadata } from '../../src/AgentConsoleProjectMetadata';
import { agentWorkbenchProjectWorkspace, agentWorkbenchProjectWorkspaces, filterAgentWorkbenchSessions, groupAgentWorkbenchSessions, projectAgentWorkbenchProjects, summarizeAgentWorkbenchSessions, type AgentWorkbenchSessionGroup } from '../../src/AgentWorkbenchSessionProjection';

type HomeSession = AgentWebSessionSummary;

/** Home route: project/session overview modelled on opencode's Home. */
@Component({
    selector: 'agent-web-home-page',
    imports: [AgentWorkbenchComponent, ContextMenuComponent, KbdComponent, DialogComponent, AgentDirectoryPickerComponent],
    template: `
    <div class="agent-web-home agent-web-route-page">
        <header class="agent-web-home-head">
            <div class="agent-web-home-heading">
                <h1>{{webText('home')}}</h1>
                <p v-if="workspacePath">{{workspacePath}}</p>
            </div>
            <span class="agent-web-home-badge">{{projects.length}} {{webText(projects.length === 1 ? 'project' : 'projects')}} · {{totalSessionSummaryLabel}}</span>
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
            :title="webText('addProject')" :closeTitle="webText('helpClose')" :maxHeight="'72vh'"
            @closeAction="closeAddProject">
            <agent-directory-picker :labels="pickerLabels" @selectAction="openProject"
                @closeAction="closeAddProject"></agent-directory-picker>
        </dialog-panel>
        <dialog-panel v-if="manageOpen" className="agent-web-manage agent-web-dialog" overlayOpen="true" backdrop="false"
            :title="webText('manageSessions')" :closeTitle="webText('helpClose')" @closeAction="toggleManage">
            <div class="agent-web-manage-tools">
                <button type="button" class="agent-web-manage-action" @click="setManageArchived(!manageShowArchived)">{{manageShowArchived ? webText('hideArchived') : webText('showArchived')}}</button>
            </div>
            <div class="agent-web-manage-row" v-for="session in managedSessions" trackBy="id">
                <input class="agent-web-manage-rename" v-if="manageRenameId === session.id" type="text" autocomplete="off" spellcheck="false"
                    [value]="manageRenameValue" @input="updateManageRename($event)" @keydown="onManageRenameKeydown($event, session)" />
                <span class="agent-web-manage-title" v-else>{{sessionTitle(session)}}</span>
                <span class="agent-web-manage-meta">{{session.archived ? webText('archived') : projectMeta(session)}}</span>
                <button type="button" class="agent-web-manage-action" v-if="manageRenameId === session.id" @click="commitRename(session)">{{webText('save')}}</button>
                <button type="button" class="agent-web-manage-action" v-else @click="startRename(session)">{{webText('rename')}}</button>
                <button type="button" class="agent-web-manage-action" @click="togglePinned(session)">{{session.pinned ? webText('unpin') : webText('pin')}}</button>
                <button type="button" class="agent-web-manage-action is-danger" @click="archiveSession(session)">{{session.archived ? webText('unarchive') : webText('archive')}}</button>
            </div>
            <label class="agent-web-help-row" v-if="!managedSessions.length">{{webText('noSessions')}}</label>
        </dialog-panel>
        <ui-context-menu :open="sessionMenuOpen" :x="sessionMenuX" :y="sessionMenuY"
            :items="sessionMenuItems" @selectAction="sessionMenuSelectAction"
            @closeAction="sessionMenuCloseAction" ariaLabel="Session actions"></ui-context-menu>
        <ui-context-menu :open="projectMenuOpen" :x="projectMenuX" :y="projectMenuY"
            :items="projectMenuItems" @selectAction="projectMenuSelectAction"
            @closeAction="projectMenuCloseAction" :ariaLabel="webText('projects')"></ui-context-menu>
        <dialog-panel v-if="helpOpen" className="agent-web-help agent-web-dialog" overlayOpen="true" backdrop="false"
            :title="webText('helpTitle')" :closeTitle="webText('helpClose')" @closeAction="toggleHelp">
            <div class="agent-web-help-row"><ui-kbd :keys="['Ctrl', 'K']"></ui-kbd><span>{{webText('helpSearch')}}</span></div>
            <div class="agent-web-help-row"><ui-kbd :keys="['/']"></ui-kbd><span>{{webText('helpCommands')}}</span></div>
            <div class="agent-web-help-row"><ui-kbd :keys="['@']"></ui-kbd><span>{{webText('helpMentions')}}</span></div>
            <div class="agent-web-help-row"><ui-kbd :keys="['Enter']"></ui-kbd><span>{{webText('helpSend')}}</span></div>
            <div class="agent-web-help-row"><ui-kbd :keys="['Esc']"></ui-kbd><span>{{webText('helpInterrupt')}}</span></div>
            <div class="agent-web-help-row"><ui-kbd :keys="['/home']"></ui-kbd><span>{{webText('helpWorkbench')}}</span></div>
        </dialog-panel>
    </div>
    `
})
export class AgentWebHomePageComponent implements OnInit, OnDestroy {
    sessions: HomeSession[] = [];
    selectedProject = '';
    query = '';
    error = '';
    loading = false;
    approvalCount = 0;
    approvalSessionCounts: Record<string, number> = {};
    projectMetadata: Record<string, AgentConsoleProjectMetadata> = {};
    projectDetails: Record<string, AgentWebProjectGitDetail> = {};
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
    readonly webTranslator: AgentWebTranslator;

    private busy = false;
    private disposeFocusRefresh?: () => void;

    webText(key: string, params?: Record<string, unknown>): string {
        return this.webTranslator.text(key, params);
    }

    /** Human project label (persisted metadata name, then directory basename; never `workspace:…`). */
    projectName(projectId: string): string {
        return agentWebProjectLabel(this.projectMetadata[projectId]?.name, projectId);
    }

    /** Human project label for the manage list (never the raw `workspace:…` key). */
    projectMeta(session: HomeSession): string {
        return this.projectName(session.projectId);
    }

    get workspacePath(): string {
        return String(this.config.workspace || '').replace(/[\\/]+$/, '');
    }

    groupLabel(label: string): string {
        return this.webText(label);
    }

    constructor(
        private router: Router,
        private catalog: AgentWebSessionCatalogService,
        @Inject(AGENT_WEB_CONFIG) private config: AgentWebConfig,
        @Optional() private workspaceService?: AgentWebWorkspaceService
    ) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
    }

    async onInit(): Promise<void> {
        setAgentWebDocumentTitle(this.webTranslator, 'home');
        // Sessions can change in the terminal or another tab: refresh when the
        // window regains focus/visibility (event-driven, never a poll timer).
        // DOM objects stay in the closure because the component instance is a
        // reactive proxy and a proxied `document` loses its method receiver.
        const doc = (globalThis as any)?.document;
        const win = doc?.defaultView ?? (globalThis as any)?.window;
        const onFocus = (): void => { void this.load(); };
        const onVisibility = (): void => {
            if (doc?.visibilityState === 'visible') {
                void this.load();
            }
        };
        win?.addEventListener?.('focus', onFocus);
        doc?.addEventListener?.('visibilitychange', onVisibility);
        this.disposeFocusRefresh = () => {
            win?.removeEventListener?.('focus', onFocus);
            doc?.removeEventListener?.('visibilitychange', onVisibility);
        };
        await this.load();
    }

    onDestroy(): void {
        this.disposeFocusRefresh?.();
        this.disposeFocusRefresh = undefined;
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
                ...(latest ? { activity: this.webText('lastActive', { time: this.webTranslator.relativeTime(latest) }) } : {})
            };
        });
    }

    /** Same Git wording as the terminal project details, scoped to this project's workspace. */
    projectGitText(detail: AgentWebProjectGitDetail): string {
        if (!detail.gitAvailable) return this.webText('gitUnavailable');
        const branch = detail.branch || this.webText('gitBranchUnavailable');
        return `${this.webText('gitBranch')}: ${branch} · ${detail.modified} ${this.webText('gitChanges')}`;
    }

    get filteredSessions(): HomeSession[] {
        return filterAgentWorkbenchSessions(this.sessions, this.selectedProject, this.query);
    }

    get signals() {
        return summarizeAgentWorkbenchSessions(this.filteredSessions);
    }

    get sessionSummaryLabel(): string {
        const count = this.filteredSessions.length;
        return `${count} ${this.webText(count === 1 ? 'session' : 'sessionsCount')}`;
    }

    /** Header badge reflects the whole workspace, not the current filter. */
    get totalSessionSummaryLabel(): string {
        const count = this.sessions.length;
        return `${count} ${this.webText(count === 1 ? 'session' : 'sessionsCount')}`;
    }

    /** Home rows follow the same human-title contract as the shell tabs. */
    sessionTitle(session: HomeSession): string {
        const title = String(session.title || '').trim();
        return title && title !== session.id ? title : this.webText('newSession');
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
                    detail: this.webTranslator.relativeTime(session.lastActiveAt),
                    projectId: this.projectName(session.projectId),
                    ...(approvals ? { attention: this.webText('approvalBadge', { count: approvals }) } : {})
                };
            })
        }));
    }

    get workbenchLabels(): Record<string, string> {
        const keys = ['projects', 'allProjects', 'sessions', 'newSession', 'searchPlaceholder', 'searchSessions', 'searchShortcut', 'noSessions', 'settings', 'teams', 'automations', 'loading', 'retry', 'pinned', 'blocked', 'approvals', 'help', 'manageSessions', 'addProject'];
        return Object.fromEntries(keys.map(key => [key, this.webText(key)]));
    }

    get pickerLabels(): Record<string, string> {
        const keys = ['folderSearchPlaceholder', 'recentWorkspaces', 'workspacePathPlaceholder', 'addWorkspace', 'removeWorkspace', 'cancel', 'selectFolder', 'loading', 'noSubfolders', 'noWorkspaces'];
        return Object.fromEntries(keys.map(key => [key, this.webText(key)]));
    }

    protected async load(): Promise<void> {
        this.loading = true;
        this.error = '';
        try {
            const approvals = typeof this.catalog.pendingApprovals === 'function'
                ? this.catalog.pendingApprovals().catch(() => [] as AgentWebPendingApproval[])
                : typeof this.catalog.pendingApprovalCount === 'function'
                    ? this.catalog.pendingApprovalCount().catch(() => 0)
                    : Promise.resolve(0);
            const [sessions, approvalResult] = await Promise.all([this.catalog.list(), approvals]);
            await this.loadProjectMetadata(sessions);
            this.sessions = sessions;
            const pending = Array.isArray(approvalResult) ? approvalResult as AgentWebPendingApproval[] : [];
            const counts: Record<string, number> = {};
            for (const approval of pending) {
                if (approval.sessionId) counts[approval.sessionId] = (counts[approval.sessionId] || 0) + 1;
            }
            this.approvalSessionCounts = counts;
            this.approvalCount = Array.isArray(approvalResult) ? pending.length : Number(approvalResult) || 0;
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.loading = false;
        }
    }

    protected async loadProjectMetadata(sessions: readonly HomeSession[]): Promise<void> {
        const service = this.workspaceService;
        if (!service) {
            this.projectMetadata = {};
            this.projectDetails = {};
            return;
        }
        if (typeof service.info === 'function') {
            const overview = await loadAgentWebProjectOverview(sessions, workspace => service.info(workspace));
            this.projectMetadata = overview.metadata;
            this.projectDetails = overview.details;
            return;
        }
        this.projectDetails = {};
        if (typeof service.projectMetadata !== 'function') {
            this.projectMetadata = {};
            return;
        }
        this.projectMetadata = await loadAgentWebProjectMetadata(sessions, workspace => service.projectMetadata(workspace));
    }

    retryLoad(): void { void this.load(); }
    toggleHelp(): void { this.helpOpen = !this.helpOpen; }
    toggleAddProject(): void {
        this.addProjectOpen = !this.addProjectOpen;
    }
    closeAddProject(): void {
        this.addProjectOpen = false;
    }
    async openProject(root: string): Promise<void> {
        const created = await this.catalog.create(root);
        if (!created) return;
        this.addProjectOpen = false;
        await this.router.navigateByUrl(this.catalog.route(created.projectId, created.id));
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
            await this.catalog.setTitle(session.id, title);
        }
        this.manageRenameId = '';
        await Promise.all([this.load(), this.loadManaged()]);
    }
    async loadManaged(): Promise<void> {
        this.managedSessions = await this.catalog.list({ includeArchived: this.manageShowArchived });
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
        await this.catalog.setPinned(session.id, !session.pinned);
        await Promise.all([this.load(), this.loadManaged()]);
    }
    async archiveSession(session: HomeSession): Promise<void> {
        await this.catalog.setArchived(session.id, !session.archived);
        await Promise.all([this.load(), this.loadManaged()]);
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

    open(session: AgentWebSessionSummary): void {
        void this.router.navigateByUrl(this.catalog.route(session.projectId, session.id));
    }

    async createSession(): Promise<void> {
        await this.createSessionIn();
    }

    protected async createSessionIn(workspace?: string): Promise<void> {
        if (this.busy) return;
        this.busy = true;
        try {
            const created = await this.catalog.create(workspace);
            if (created) {
                await this.router.navigateByUrl(this.catalog.route(created.projectId, created.id));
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
            { id: 'pin', label: this.webText(session?.pinned ? 'unpin' : 'pin') },
            { id: 'rename', label: this.webText('rename') },
            { id: 'archive', label: this.webText(session?.archived ? 'unarchive' : 'archive'), danger: true }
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
            { id: 'new-session', label: this.webText('newSession') },
            { id: 'settings', label: this.webText('projectSettings') }
        ];
    }

    selectProjectMenu(item: ContextMenuItem): void {
        const workspace = this.projectMenuWorkspace;
        this.closeProjectMenu();
        if (item.id === 'settings') {
            void this.router.navigateByUrl(agentWebProjectSettingsUrl(workspace || undefined));
        } else if (item.id === 'new-session') {
            void this.createSessionIn(workspace || undefined);
        }
    }

    closeProjectMenu(): void {
        this.projectMenuOpen = false;
        this.projectMenuId = '';
    }

    openSettings(): void {
        void this.router.navigateByUrl('/settings');
    }

    openTeams(): void {
        void this.router.navigateByUrl('/teams');
    }

    openAutomations(): void {
        void this.router.navigateByUrl('/automations');
    }

}
