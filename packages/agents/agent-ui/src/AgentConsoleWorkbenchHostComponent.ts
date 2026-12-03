import { Attribute, Component } from '@tsdi/components';
import { AgentConsoleWorkbench } from './AgentConsoleWorkbench';

/** Adapts console state and actions to the renderer-neutral workbench. */
@Component({
    selector: 'agent-console-workbench',
    template: `<agent-workbench :projects="workbench.projects" :selectedProjectId="workbench.selectedProject" :selectedSessionId="workbench.selectedSessionId" :focus="workbench.focus" :teamsAvailable="false" :totalSessions="workbench.sessions.length"
        :search="workbench.query" :summary="workbench.summary" :groups="workbench.groups" :loading="workbench.loading" :error="workbench.error"
        @projectAction="selectProject" @searchAction="searchChanged" @sessionAction="open" @newSessionAction="create"
        @settingsAction="settings" @retryAction="retry"></agent-workbench>`
})
export class AgentConsoleWorkbenchHostComponent {
    @Attribute() workbench!: AgentConsoleWorkbench;
    selectProject(id: string): void { this.workbench.selectProject(id); }
    searchChanged(query: string): void { this.workbench.searchChanged(query); }
    open(id: string): void { void this.workbench.open(id); }
    create(): void { void this.workbench.create(); }
    settings(): void { this.workbench.settings(); }
    retry(): void { this.workbench.retry(); }
}
