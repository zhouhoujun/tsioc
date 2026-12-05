import { Component, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { AgentWebSessionCatalogService, AgentWebSessionSummary } from '../../web-console/session-catalog';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';
import { AgentWebWorkspaceService } from '../../web-console/workspace-service';
import { createAgentWebTranslator, type AgentWebTranslator } from '../web-i18n';
import { AgentWorkbenchComponent, type AgentWorkbenchGroupView } from '../../src/AgentWorkbenchComponent';
import { ContextMenuComponent, type ContextMenuItem } from '@tsdi/components/common/context-menu';
import { KbdComponent } from '@tsdi/components/common/kbd';
import { filterAgentWorkbenchSessions, groupAgentWorkbenchSessions, projectAgentWorkbenchProjects, summarizeAgentWorkbenchSessions, type AgentWorkbenchProject, type AgentWorkbenchSessionGroup } from '../../src/AgentWorkbenchSessionProjection';

type HomeSession = AgentWebSessionSummary;

/** Home route: project/session overview modelled on opencode's Home. */
@Component({
    selector: 'agent-web-home-page',
    imports: [AgentWorkbenchComponent, ContextMenuComponent, KbdComponent],
    template: `
    <div class="agent-web-home agent-web-route-page">
        <div class="console-panel console-home-panel">
            <agent-workbench :projects="projects" :selectedProjectId="selectedProject" :totalSessions="sessions.length"
                :search="query" :summary="sessionSummaryLabel" :groups="workbenchGroups" :labels="workbenchLabels"
                :pinnedCount="signals.pinned" :blockedCount="signals.blocked" :approvalCount="approvalCount" :helpAvailable="true" :manageAvailable="true" :addProjectAvailable="true"
                :loading="loading" :error="error" @projectAction="selectProject" @searchAction="searchChanged"
                @sessionAction="openById" @newSessionAction="createSession" @settingsAction="openSettings"
                @teamsAction="openTeams" @helpAction="toggleHelp" @manageAction="toggleManage" @addProjectAction="toggleAddProject" @retryAction="retryLoad" @sessionContextAction="openSessionMenu"></agent-workbench>
        </div>
        <div class="agent-web-manage-overlay" v-if="addProjectOpen" @click="addProjectBackdrop($event)">
            <div class="agent-web-manage" role="dialog" aria-modal="true" [attr.aria-label]="webText('addProject')">
                <div class="agent-web-help-head">
                    <label>{{webText('addProject')}}</label>
                    <button type="button" class="agent-web-help-close" [attr.aria-label]="webText('helpClose')" @click="toggleAddProject">✕</button>
                </div>
                <div class="agent-web-manage-row" v-for="root in projectRoots" trackBy="root">
                    <span class="agent-web-manage-title">{{root}}</span>
                    <span class="agent-web-manage-tools">
                        <button type="button" class="agent-web-manage-action" @click="openProject(root)">{{webText('openWorkspace')}}</button>
                        <button type="button" class="agent-web-manage-action" v-if="canRemoveRoot(root)" [disabled]="projectRootBusy" @click="removeProjectRoot(root)">{{webText('removeWorkspace')}}</button>
                    </span>
                </div>
                <label class="agent-web-help-row" v-if="!projectRoots.length">{{webText('noWorkspaces')}}</label>
                <div class="agent-web-manage-row">
                    <input class="agent-web-manage-input" type="text" [value]="projectRootInput" [placeholder]="webText('workspacePathPlaceholder')" @input="projectRootChanged($event)" @keydown="projectRootKeydown($event)" />
                    <button type="button" class="agent-web-manage-action" [disabled]="projectRootBusy" @click="addProjectRoot">{{webText('addWorkspace')}}</button>
                </div>
                <label class="agent-web-error" v-if="projectRootError">{{projectRootError}}</label>
            </div>
        </div>
        <div class="agent-web-manage-overlay" v-if="manageOpen" @click="manageBackdrop($event)">
            <div class="agent-web-manage" role="dialog" aria-modal="true" [attr.aria-label]="webText('manageSessions')">
                <div class="agent-web-help-head">
                    <label>{{webText('manageSessions')}}</label>
                    <span class="agent-web-manage-tools">
                        <button type="button" class="agent-web-manage-action" @click="setManageArchived(!manageShowArchived)">{{manageShowArchived ? webText('hideArchived') : webText('showArchived')}}</button>
                        <button type="button" class="agent-web-help-close" [attr.aria-label]="webText('helpClose')" @click="toggleManage">✕</button>
                    </span>
                </div>
                <div class="agent-web-manage-row" v-for="session in managedSessions" trackBy="id">
                    <input class="agent-web-manage-rename" v-if="manageRenameId === session.id" type="text" autocomplete="off" spellcheck="false"
                        [value]="manageRenameValue" @input="updateManageRename($event)" @keydown="onManageRenameKeydown($event, session)" />
                    <span class="agent-web-manage-title" v-else>{{session.title || session.id}}</span>
                    <span class="agent-web-manage-meta">{{session.archived ? webText('archived') : session.projectId}}</span>
                    <button type="button" class="agent-web-manage-action" v-if="manageRenameId === session.id" @click="commitRename(session)">{{webText('save')}}</button>
                    <button type="button" class="agent-web-manage-action" v-else @click="startRename(session)">{{webText('rename')}}</button>
                    <button type="button" class="agent-web-manage-action" @click="togglePinned(session)">{{session.pinned ? webText('unpin') : webText('pin')}}</button>
                    <button type="button" class="agent-web-manage-action is-danger" @click="archiveSession(session)">{{session.archived ? webText('unarchive') : webText('archive')}}</button>
                </div>
                <label class="agent-web-help-row" v-if="!managedSessions.length">{{webText('noSessions')}}</label>
            </div>
        </div>
        <ui-context-menu :open="sessionMenuOpen" :x="sessionMenuX" :y="sessionMenuY"
            :items="sessionMenuItems" :selectAction="sessionMenuSelectAction"
            :closeAction="sessionMenuCloseAction" ariaLabel="Session actions"></ui-context-menu>
        <div class="agent-web-help-overlay" v-if="helpOpen" @click="helpBackdrop($event)">
            <div class="agent-web-help" role="dialog" aria-modal="true" [attr.aria-label]="webText('helpTitle')">
                <div class="agent-web-help-head">
                    <label>{{webText('helpTitle')}}</label>
                    <button type="button" class="agent-web-help-close" [attr.aria-label]="webText('helpClose')" @click="toggleHelp">✕</button>
                </div>
                <div class="agent-web-help-row"><ui-kbd :keys="['Ctrl', 'K']"></ui-kbd><span>{{webText('helpSearch')}}</span></div>
                <div class="agent-web-help-row"><ui-kbd :keys="['/']"></ui-kbd><span>{{webText('helpCommands')}}</span></div>
                <div class="agent-web-help-row"><ui-kbd :keys="['@']"></ui-kbd><span>{{webText('helpMentions')}}</span></div>
                <div class="agent-web-help-row"><ui-kbd :keys="['Enter']"></ui-kbd><span>{{webText('helpSend')}}</span></div>
                <div class="agent-web-help-row"><ui-kbd :keys="['Esc']"></ui-kbd><span>{{webText('helpInterrupt')}}</span></div>
                <div class="agent-web-help-row"><ui-kbd :keys="['/home']"></ui-kbd><span>{{webText('helpWorkbench')}}</span></div>
            </div>
        </div>
    </div>
    `
})
export class AgentWebHomePageComponent implements OnInit {
    sessions: HomeSession[] = [];
    selectedProject = '';
    query = '';
    error = '';
    loading = false;
    approvalCount = 0;
    helpOpen = false;
    manageOpen = false;
    addProjectOpen = false;
    projectRoots: string[] = [];
    projectRootInput = '';
    projectRootError = '';
    projectRootBusy = false;
    manageShowArchived = false;
    managedSessions: HomeSession[] = [];
    manageRenameId = '';
    manageRenameValue = '';
    workspace = '';
    sessionMenuOpen = false;
    sessionMenuId = '';
    sessionMenuX = 0;
    sessionMenuY = 0;
    readonly webTranslator: AgentWebTranslator;

    private busy = false;

    webText(key: string): string {
        return this.webTranslator.text(key);
    }

    groupLabel(label: string): string {
        return this.webText(label);
    }

    constructor(
        private router: Router,
        private catalog: AgentWebSessionCatalogService,
        private workspaceService: AgentWebWorkspaceService,
        @Inject(AGENT_WEB_CONFIG) private config: AgentWebConfig
    ) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
    }

    async onInit(): Promise<void> {
        this.workspace = this.config.workspace || '';
        await this.load();
    }

    get projects(): AgentWorkbenchProject[] {
        return projectAgentWorkbenchProjects(this.sessions);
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

    get groupedSessions(): AgentWorkbenchSessionGroup<HomeSession>[] {
        return groupAgentWorkbenchSessions(this.filteredSessions);
    }

    get workbenchGroups(): AgentWorkbenchGroupView[] {
        return this.groupedSessions.map(group => ({
            label: this.groupLabel(group.label),
            sessions: group.sessions.map(session => ({ id: session.id, title: session.title || session.id, detail: this.webTranslator.relativeTime(session.lastActiveAt), projectId: session.projectId }))
        }));
    }

    get workbenchLabels(): Record<string, string> {
        const keys = ['projects', 'allProjects', 'sessions', 'newSession', 'searchPlaceholder', 'searchSessions', 'searchShortcut', 'noSessions', 'settings', 'teams', 'loading', 'retry', 'pinned', 'blocked', 'approvals', 'help', 'manageSessions'];
        return Object.fromEntries(keys.map(key => [key, this.webText(key)]));
    }

    protected async load(): Promise<void> {
        this.loading = true;
        this.error = '';
        try {
            const approvals = typeof this.catalog.pendingApprovalCount === 'function'
                ? this.catalog.pendingApprovalCount().catch(() => 0)
                : Promise.resolve(0);
            const [sessions, approvalCount] = await Promise.all([this.catalog.list(), approvals]);
            this.sessions = sessions;
            this.approvalCount = approvalCount;
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.loading = false;
        }
    }

    retryLoad(): void { void this.load(); }
    toggleHelp(): void { this.helpOpen = !this.helpOpen; }
    async toggleAddProject(): Promise<void> {
        this.addProjectOpen = !this.addProjectOpen;
        if (this.addProjectOpen) {
            this.projectRootInput = '';
            this.projectRootError = '';
            this.projectRoots = await this.workspaceService.roots().catch(() => []);
        }
    }
    canRemoveRoot(root: string): boolean {
        // The gateway lists the launch workspace first and refuses to remove it.
        const fallback = this.projectRoots[0] || this.workspace;
        return this.normalizeRootPath(root) !== this.normalizeRootPath(fallback);
    }
    projectRootChanged(event: Event): void {
        this.projectRootInput = (event.target as HTMLInputElement)?.value || '';
        this.projectRootError = '';
    }
    projectRootKeydown(event: KeyboardEvent): void {
        if (event?.key === 'Enter') {
            event.preventDefault();
            void this.addProjectRoot();
        }
    }
    async addProjectRoot(): Promise<void> {
        const value = this.projectRootInput.trim();
        if (!value || this.projectRootBusy) {
            return;
        }
        this.projectRootBusy = true;
        this.projectRootError = '';
        try {
            this.projectRoots = await this.workspaceService.addRoot(value);
            this.projectRootInput = '';
        } catch (error) {
            this.projectRootError = error instanceof Error ? error.message : String(error);
        } finally {
            this.projectRootBusy = false;
        }
    }
    async removeProjectRoot(root: string): Promise<void> {
        if (this.projectRootBusy) {
            return;
        }
        this.projectRootBusy = true;
        this.projectRootError = '';
        try {
            this.projectRoots = await this.workspaceService.removeRoot(root);
        } catch (error) {
            this.projectRootError = error instanceof Error ? error.message : String(error);
        } finally {
            this.projectRootBusy = false;
        }
    }
    private normalizeRootPath(value: string): string {
        return String(value || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    }
    addProjectBackdrop(event: Event): void {
        if (event?.target === event?.currentTarget) {
            this.addProjectOpen = false;
        }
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
        this.manageRenameValue = session.title || session.id;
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

    open(session: AgentWebSessionSummary): void {
        void this.router.navigateByUrl(this.catalog.route(session.projectId, session.id));
    }

    async createSession(): Promise<void> {
        if (this.busy) return;
        this.busy = true;
        try {
            const created = await this.catalog.create();
            if (created) {
                await this.router.navigateByUrl(this.catalog.route(created.projectId, created.id));
            }
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.busy = false;
        }
    }

    openSessionMenu(id: string, event: Event): void {
        if (!this.sessions.some(session => session.id === id)) {
            return;
        }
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
        } else if (item.id === 'archive') {
            void this.archiveSession(session);
        }
    }

    closeSessionMenu(): void {
        this.sessionMenuOpen = false;
        this.sessionMenuId = '';
    }

    openSettings(): void {
        void this.router.navigateByUrl('/settings');
    }

    openTeams(): void {
        void this.router.navigateByUrl('/teams');
    }

}
