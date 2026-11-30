import { Component } from '@tsdi/components';
import { GatewayAdminState } from '../admin.state';

/** Append-only admin audit page (`/audit`). */
@Component({
    selector: 'gateway-admin-audit',
    template: `
    <section class="ga-page ga-page-audit">
        <div class="ga-page-actions">
            <div>
                <h2 class="ga-section-title">{{state.t('audit.title')}}</h2>
                <p class="ga-muted">{{state.t('audit.desc')}}</p>
            </div>
            <div class="ga-actions">
                <span class="ga-muted" v-if="state.auditLoading">{{state.t('status.loading')}}</span>
                <button class="ga-btn ga-refresh-audit" type="button" @click="state.loadAudit">
                    <icon name="refresh" size="xs"></icon>{{state.t('audit.refresh')}}
                </button>
            </div>
        </div>

        <article class="ga-card">
            <table class="ga-route-table ga-audit-table">
                <thead>
                    <tr>
                        <th>{{state.t('audit.time')}}</th>
                        <th>{{state.t('audit.action')}}</th>
                        <th>{{state.t('audit.target')}}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr class="ga-audit-row" v-for="entry in state.auditEntries">
                        <td class="ga-cell-muted"><code>{{entry.timestamp}}</code></td>
                        <td><span class="ga-pill">{{entry.action}}</span></td>
                        <td>{{entry.target || state.t('common.none')}}</td>
                    </tr>
                    <tr v-if="!state.auditEntries.length">
                        <td colspan="3"><div class="ga-empty">{{state.t('audit.empty')}}</div></td>
                    </tr>
                </tbody>
            </table>
        </article>
    </section>`
})
export class GatewayAdminAuditPageComponent {
    constructor(public readonly state: GatewayAdminState) { }
}
