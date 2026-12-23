import { Attribute, Component, EventEmitter } from '@tsdi/components';
import { IconDirective } from '@tsdi/components/ui/icon';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { formatAgentUiLabel } from './agent-ui.i18n';
import type { AgentWebProjectDetailsView, AgentWebProjectMenuItem } from './AgentProjectMenuModel';

const DEFAULT_DETAILS: AgentWebProjectDetailsView = {
    label: '',
    workspace: '',
    workspaceUnavailable: 'Workspace unavailable',
    gitAvailable: false,
    branch: 'Unavailable',
    changes: 'No changes',
    gitUnavailable: 'Not a Git workspace',
    avatar: { glyph: '?', style: '', iconUrl: '' }
};

const PROJECT_MENU_TEXT: Record<string, string> = {
    projectDetails: 'Project details',
    projectWorkspace: 'Workspace',
    projectSettings: 'Project settings',
    switchProject: 'Switch project',
    noTrustedProjects: 'No trusted projects'
};

/**
 * Shared project picker/details/switch menu for the routed web shell and
 * console/TUI hosts. All state arrives through attributes and user intent is
 * emitted as events; the component owns no browser navigation or RPC.
 */
@Component({
    selector: 'agent-project-menu',
    imports: [IconDirective],
    template: `
    <span class="agent-web-project-picker">
        <button type="button" class="agent-web-breadcrumb-link agent-web-project-trigger" [class]="open ? 'is-open' : ''"
            @click="toggle()" [attr.aria-expanded]="open" [attr.aria-label]="text('projectDetails')">
            <span class="agent-web-project-avatar" [style]="details.avatar.style">
                <img v-if="details.avatar.iconUrl" :src="details.avatar.iconUrl" alt="" />
                <span v-else>{{details.avatar.glyph}}</span>
            </span>
            <span class="agent-web-project-trigger-label">{{details.label}}</span>
            <icon class="agent-web-project-caret" name="chevron-down" size="xs" aria-hidden="true"></icon>
        </button>
        <div class="agent-web-project-menu agent-web-project-details" v-if="open" role="menu" [attr.aria-label]="text('projectDetails')">
            <div class="agent-web-project-row agent-web-project-current">
                <span class="agent-web-project-avatar" [style]="details.avatar.style">
                    <img v-if="details.avatar.iconUrl" :src="details.avatar.iconUrl" alt="" />
                    <span v-else>{{details.avatar.glyph}}</span>
                </span>
                <strong class="agent-web-project-row-label">{{details.label}}</strong>
            </div>
            <div class="agent-web-project-row">
                <icon name="monitor" size="md" aria-hidden="true"></icon>
                <span class="agent-web-project-row-value">{{text('projectWorkspace')}}</span>
            </div>
            <div class="agent-web-project-row" v-if="details.gitAvailable">
                <icon name="git-branch" size="md" aria-hidden="true"></icon>
                <span class="agent-web-project-row-value">{{details.branch}}</span>
            </div>
            <div class="agent-web-project-row" v-if="details.gitAvailable">
                <icon name="diff" size="md" aria-hidden="true"></icon>
                <span class="agent-web-project-row-value">{{details.changes}}</span>
            </div>
            <div class="agent-web-project-row" v-if="!details.gitAvailable">
                <icon name="git-branch" size="md" aria-hidden="true"></icon>
                <span class="agent-web-project-row-value">{{details.gitUnavailable}}</span>
            </div>
            <div class="agent-web-project-row">
                <icon name="folder" size="md" aria-hidden="true"></icon>
                <small class="agent-web-project-path" [attr.title]="details.workspace">{{details.workspace || details.workspaceUnavailable}}</small>
            </div>
            <div class="agent-web-project-separator" role="separator"></div>
            <button type="button" class="agent-web-project-row agent-web-project-settings" role="menuitem" @click="openSettings()">
                <icon name="settings" size="md" aria-hidden="true"></icon>
                <span class="agent-web-project-row-value">{{text('projectSettings')}}</span>
            </button>
            <div class="agent-web-project-separator" role="separator"></div>
            <div class="agent-web-project-switch" v-if="projects.length">
                <small class="agent-web-project-switch-title">{{text('switchProject')}}</small>
                <button type="button" role="menuitem" v-for="project in projects" trackBy="id" @click="choose(project)">
                    <span class="agent-web-project-avatar" [style]="project.avatar.style">
                        <img v-if="project.avatar.iconUrl" :src="project.avatar.iconUrl" alt="" />
                        <span v-else>{{project.avatar.glyph}}</span>
                    </span>
                    <span class="agent-web-project-switch-copy">
                        <strong>{{project.label}}</strong>
                        <small v-if="project.workspace">{{project.workspace}}</small>
                    </span>
                </button>
            </div>
            <div class="agent-web-project-empty" v-else>{{text('noTrustedProjects')}}</div>
        </div>
    </span>
    `
})
export class AgentProjectMenuComponent {
    @Attribute() open = false;
    @Attribute() details: AgentWebProjectDetailsView = DEFAULT_DETAILS;
    @Attribute() projects: AgentWebProjectMenuItem[] = [];
    @Attribute() labels: Record<string, string> = {};
    @Attribute() toggleAction = new EventEmitter<void>();
    @Attribute() settingsAction = new EventEmitter<void>();
    @Attribute() selectProjectAction = new EventEmitter<AgentWebProjectMenuItem>();

    constructor(@Optional() private readonly translator?: TranslatorService) {
    }

    text(key: string): string {
        return this.labels[key] || formatAgentUiLabel(this.translator, `agent.web.${key}`, PROJECT_MENU_TEXT[key] || key);
    }

    toggle(): void {
        this.toggleAction.emit();
    }

    openSettings(): void {
        this.settingsAction.emit();
    }

    choose(project: AgentWebProjectMenuItem): void {
        this.selectProjectAction.emit(project);
    }
}
