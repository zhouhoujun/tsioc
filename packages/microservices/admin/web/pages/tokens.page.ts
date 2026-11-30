import { Component } from '@tsdi/components';
import { GatewayAdminState } from '../admin.state';

/** Scoped admin token management (`/tokens`). */
@Component({
    selector: 'gateway-admin-tokens',
    template: `
    <section class="ga-page ga-page-tokens">
        <div class="ga-page-actions">
            <div>
                <h2 class="ga-section-title">{{state.t('tokens.title')}}</h2>
                <p class="ga-muted">{{state.t('tokens.desc')}}</p>
            </div>
            <div class="ga-actions">
                <span class="ga-muted" v-if="state.tokenLoading">{{state.t('status.loading')}}</span>
            </div>
        </div>

        <div v-if="state.tokensEnabled">
        <article class="ga-card">
            <div class="ga-card-head">
                <div>
                    <h2>{{state.t('tokens.create')}}</h2>
                    <p>{{state.t('tokens.scopesHint')}}</p>
                </div>
            </div>
            <div class="ga-form-grid">
                <label class="ga-field">
                    <span>{{state.t('tokens.name')}}</span>
                    <input class="ga-token-name" [value]="state.tokenName" @input="state.editTokenName($event)" placeholder="ci-deploy" />
                </label>
                <label class="ga-field">
                    <span>{{state.t('tokens.scopes')}}</span>
                    <input class="ga-token-scopes" [value]="state.tokenScopes" @input="state.editTokenScopes($event)" placeholder="routes:read,config:apply" />
                </label>
                <label class="ga-field">
                    <span>{{state.t('tokens.expires')}}</span>
                    <input class="ga-token-expires" [value]="state.tokenExpiresAt" @input="state.editTokenExpires($event)" placeholder="2027-01-01T00:00:00Z" />
                </label>
                <div class="ga-field">
                    <span>&nbsp;</span>
                    <button class="ga-btn ga-btn-primary ga-create-token" type="button" @click="state.createToken">
                        <icon name="plus" size="xs"></icon>{{state.t('tokens.create')}}
                    </button>
                </div>
            </div>
            <div class="ga-token-created" v-if="state.createdToken">
                <strong>{{state.t('tokens.createdHint')}}</strong>
                <code class="ga-created-token">{{state.createdToken}}</code>
            </div>
        </article>

        <article class="ga-card">
            <table class="ga-route-table ga-token-table">
                <thead>
                    <tr>
                        <th>{{state.t('tokens.name')}}</th>
                        <th>{{state.t('tokens.scopes')}}</th>
                        <th>{{state.t('tokens.created')}}</th>
                        <th>{{state.t('tokens.expires')}}</th>
                        <th>{{state.t('tokens.lastUsed')}}</th>
                        <th></th>
                    </tr>
                </thead>
                <tbody>
                    <tr class="ga-token-row" v-for="token in state.tokens">
                        <td>{{token.name}}</td>
                        <td><code>{{token.scopes.join(', ')}}</code></td>
                        <td class="ga-cell-muted">{{token.createdAt}}</td>
                        <td class="ga-cell-muted">{{token.expiresAt || state.t('tokens.never')}}</td>
                        <td class="ga-cell-muted">{{token.lastUsedAt || state.t('tokens.never')}}</td>
                        <td class="ga-cell-actions">
                            <button class="ga-link-btn is-danger ga-revoke-token" type="button" @click="state.revokeToken(token.id)">
                                <icon name="delete" size="xs"></icon>{{state.t('tokens.revoke')}}
                            </button>
                        </td>
                    </tr>
                    <tr v-if="!state.tokens.length">
                        <td colspan="6"><div class="ga-empty">{{state.t('tokens.empty')}}</div></td>
                    </tr>
                </tbody>
            </table>
        </article>
        </div>
        <article class="ga-card" v-else>
            <div class="ga-card-head">
                <div>
                    <h2>{{state.t('tokens.title')}}</h2>
                    <p>{{state.t('tokens.disabled')}}</p>
                </div>
            </div>
        </article>
    </section>`
})
export class GatewayAdminTokensPageComponent {
    constructor(public readonly state: GatewayAdminState) { }
}
