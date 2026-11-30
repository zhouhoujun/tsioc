import { Component } from '@tsdi/components';
import { ProgressModule } from '@tsdi/components/common/progress';
import { GatewayAdminState } from '../admin.state';

/** Workspace ownership and quota (`/workspaces`). */
@Component({
    selector: 'gateway-admin-workspaces',
    imports: [ProgressModule],
    template: `
    <section class="ga-page ga-page-workspaces">
        <div class="ga-page-actions">
            <div>
                <h2 class="ga-section-title">{{state.t('workspaces.title')}}</h2>
                <p class="ga-muted">{{state.t('workspaces.desc')}}</p>
            </div>
            <div class="ga-actions">
                <span class="ga-muted" v-if="state.workspaceLoading">{{state.t('status.loading')}}</span>
            </div>
        </div>

        <article class="ga-card">
            <table class="ga-route-table ga-workspace-table">
                <thead>
                    <tr>
                        <th>{{state.t('workspaces.workspace')}}</th>
                        <th>{{state.t('workspaces.routes')}}</th>
                        <th>{{state.t('workspaces.usage')}}</th>
                        <th>{{state.t('workspaces.rules')}}</th>
                        <th>{{state.t('workspaces.maxRoutes')}}</th>
                        <th>{{state.t('workspaces.rateLimit')}}</th>
                        <th></th>
                    </tr>
                </thead>
                <tbody>
                    <tr class="ga-workspace-row" v-for="workspace in state.workspaces">
                        <td><strong>{{workspace.workspace}}</strong></td>
                        <td>{{workspace.routes}}</td>
                        <td class="ga-cell-muted">
                            <ui-progress [value]="workspace.routes"
                                [max]="workspace.quota?.maxRoutes || workspace.routes || 1"
                                [tone]="workspace.quota?.maxRoutes && workspace.routes >= workspace.quota.maxRoutes ? 'danger' : 'accent'"
                                [showValue]="false" width="10"></ui-progress>
                            {{state.quotaUsage(workspace)}}
                        </td>
                        <td>{{workspace.rules}}</td>
                        <td>
                            <input class="ga-workspace-max-routes" [value]="state.workspaceDrafts[workspace.workspace] || ''"
                                placeholder="—" @input="state.editWorkspaceMaxRoutes(workspace.workspace, $event)" />
                        </td>
                        <td class="ga-cell-muted">
                            <span v-if="workspace.quota?.rateLimit">{{workspace.quota.rateLimit.limit}} / {{workspace.quota.rateLimit.windowMs}}ms</span>
                            <span v-else>—</span>
                        </td>
                        <td class="ga-cell-actions">
                            <button class="ga-link-btn ga-save-workspace" type="button" @click="state.saveWorkspaceQuota(workspace.workspace)">
                                <icon name="check" size="xs"></icon>{{state.t('workspaces.save')}}
                            </button>
                        </td>
                    </tr>
                    <tr v-if="!state.workspaces.length">
                        <td colspan="7"><div class="ga-empty">{{state.t('workspaces.empty')}}</div></td>
                    </tr>
                </tbody>
            </table>
        </article>
    </section>`
})
export class GatewayAdminWorkspacesPageComponent {
    constructor(public readonly state: GatewayAdminState) { }
}
