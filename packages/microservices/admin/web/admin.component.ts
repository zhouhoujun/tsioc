import { AfterViewInit, Component, OnDestroy, OnInit, ReactiveEffect, reactive } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import {
    WorkflowDesigner,
    WorkflowDesignerModule,
    WorkflowDefinitionSummary,
    WorkflowNodeRegistry,
    VisualWorkflowDefinition
} from '@tsdi/activities/visual';
import { RouterOutlet } from '@tsdi/components/router';
import { AutoCompleteModule } from '@tsdi/components/ui/autocomplete';
import { WorkflowCodeEditorModule } from '@tsdi/activities/web';
import { createGatewayRuleWorkflow, registerGatewayRuleNodes } from '../src/rules';
import { GatewayAdminRuleStore } from './rule-store';
import { GatewayAdminHttp } from './http';
import { GatewayAdminState } from './admin.state';

const DESIGNER_HIDDEN_ACTIONS = ['run', 'resume', 'cancel', 'toggle-logs', 'save', 'open-library', 'clear', 'menu'];

/**
 * Routed admin layout shell.
 *
 * The application component owns the root outlet; this layout is the protected
 * route component and exposes its own `<router-outlet>` for child pages
 * (dashboard/routes/rules/not-found). Changing the route swaps the child
 * component rendered by that outlet.
 */
@Component({
    selector: 'gateway-admin',
    // The designer only emits a plain textarea for code fields; this module
    // upgrades them to the same CodeMirror editor the product designer uses.
    imports: [AutoCompleteModule, WorkflowDesignerModule, WorkflowCodeEditorModule, RouterOutlet],
    template: `
    <div class="ga-shell">
        <aside class="ga-sidebar">
            <div class="ga-brand">
                <div class="ga-brand-mark">TS</div>
                <div>
                    {{state.t('brand.name')}}
                    {{state.t('brand.subtitle')}}
                </div>
            </div>
            <nav class="ga-nav">
                <button class="ga-nav-item" [class]="state.dashboardNavClass" type="button" @click="state.goDashboard">
                    <icon class="ga-nav-icon" name="layout" size="sm"></icon>{{state.t('nav.overview')}}
                </button>
                <button class="ga-nav-item" [class]="state.routesNavClass" type="button" @click="state.goRoutes">
                    <icon class="ga-nav-icon" name="http-request" size="sm"></icon>{{state.t('nav.routes')}}
                </button>
                <button class="ga-nav-item" [class]="state.rulesNavClass" type="button" @click="state.goRules">
                    <icon class="ga-nav-icon" name="parallel" size="sm"></icon>{{state.t('nav.rules')}}
                </button>
                <button class="ga-nav-item" [class]="state.auditNavClass" type="button" @click="state.goAudit">
                    <icon class="ga-nav-icon" name="history" size="sm"></icon>{{state.t('nav.audit')}}
                </button>
                <button class="ga-nav-item" [class]="state.tokenNavClass" type="button" v-if="state.tokensEnabled" @click="state.goTokens">
                    <icon class="ga-nav-icon" name="login" size="sm"></icon>{{state.t('nav.tokens')}}
                </button>
                <button class="ga-nav-item" [class]="state.workspacesNavClass" type="button" @click="state.goWorkspaces">
                    <icon class="ga-nav-icon" name="map" size="sm"></icon>{{state.t('nav.workspaces')}}
                </button>
            </nav>
            <div class="ga-sidebar-foot">
                <span class="ga-env-dot"></span>
                <span>{{state.authEnabled ? state.t('sidebar.sso') : state.t('sidebar.live')}}</span>
                <a v-if="state.authEnabled" class="ga-signout" href="/admin/auth/logout">{{state.t('sidebar.signOut')}}</a>
            </div>
        </aside>

        <main class="ga-main">
            <header class="ga-topbar">
                <div class="ga-topbar-title">
                    <h1>{{state.pageTitle}}</h1>
                    <span>{{state.pageSubtitle}}</span>
                </div>
                <div class="ga-topbar-right">
                    <span class="ga-status">{{state.status}}</span>
                    <span class="ga-error" v-if="state.error">{{state.error}}</span>
                    <input class="ga-workspace" [value]="state.workspace"
                        placeholder="{{state.t('top.workspace')}}" @change="state.setWorkspace($event)" />
                    <menu-bar class="ga-global-menu" icon="menu" label="" caret="caret-down"
                        :triggerTitle="state.t('top.menu')" :groups="state.globalMenuGroups"
                        @selectAction="state.globalMenuSelect"></menu-bar>
                    <button class="ga-btn" type="button" @click="state.reload"><icon name="refresh" size="xs"></icon>{{state.t('top.refresh')}}</button>
                </div>
            </header>

            <div class="ga-content">
                <section class="ga-login" v-if="state.needsLogin">
                    <div class="ga-login-card">
                        <div class="ga-login-mark">TS</div>
                        <h2>{{state.t('login.title')}}</h2>
                        <p>{{state.t('login.desc')}}</p>
                        <a class="ga-btn ga-btn-primary" href="/admin/auth/login?redirect=/admin/"><icon name="login" size="xs"></icon>{{state.t('login.button')}}</a>
                    </div>
                </section>

                <router-outlet></router-outlet>
            </div>
        </main>

        <div class="ga-modal" v-if="state.routeEditorOpen">
            <div class="ga-modal-card">
                <header class="ga-modal-head">
                    <div>
                        <h2>{{state.editingIndex >= 0 ? state.t('editor.editTitle') : state.t('editor.addTitle')}}</h2>
                        <p>{{state.t('editor.desc')}}</p>
                    </div>
                    <button class="ga-icon-btn" type="button" title="{{state.t('common.close')}}" aria-label="{{state.t('common.close')}}" @click="state.closeRouteEditor"><icon name="close" size="xs"></icon></button>
                </header>
                <div class="ga-form-grid">
                    <label class="ga-field">
                        <span>{{state.t('editor.path')}}</span>
                        <input data-field="path" [value]="state.editingRoute.path" placeholder="/api/users"
                            @input="state.editRouteField($event)" />
                        <div class="ga-field-error" v-if="state.routeErrors.path">{{state.routeErrors.path}}</div>
                    </label>
                    <label class="ga-field">
                        <span>{{state.t('editor.service')}}</span>
                        <input data-field="service" [value]="state.editingRoute.service" placeholder="users-service"
                            @input="state.editRouteField($event)" />
                        <div class="ga-field-error" v-if="state.routeErrors.service">{{state.routeErrors.service}}</div>
                    </label>
                    <label class="ga-field">
                        <span>{{state.t('editor.targetUrl')}}</span>
                        <input data-field="targetUrl" [value]="state.editingRoute.targetUrl" placeholder="http://127.0.0.1:3001"
                            @input="state.editRouteField($event)" />
                        <div class="ga-field-error" v-if="state.routeErrors.targetUrl">{{state.routeErrors.targetUrl}}</div>
                    </label>
                    <label class="ga-field">
                        <span>{{state.t('editor.targetPath')}}</span>
                        <input data-field="targetPath" [value]="state.editingRoute.targetPath" placeholder="/users"
                            @input="state.editRouteField($event)" />
                        <div class="ga-field-error" v-if="state.routeErrors.targetPath">{{state.routeErrors.targetPath}}</div>
                    </label>
                    <div class="ga-field ga-field-methods">
                        <span>{{state.t('editor.methods')}}</span>
                        <ui-autocomplete class="ga-method-select" :multiple="true"
                            :value="state.routeMethodQuery"
                            :values="state.routeMethodValues" :options="state.routeMethodSelectOptions"
                            :placeholder="state.t('editor.methodsPlaceholder')"
                            :emptyLabel="state.t('editor.methodsEmpty')"
                            :ariaLabel="state.t('editor.methods')"
                            @changeAction="state.filterRouteMethods"
                            @selectAction="state.selectRouteMethod"
                            @removeAction="state.removeRouteMethod"></ui-autocomplete>
                        <div class="ga-muted ga-field-hint">{{state.t('editor.methodsHint')}}</div>
                        <div class="ga-field-error" v-if="state.routeErrors.methods">{{state.routeErrors.methods}}</div>
                    </div>
                    <label class="ga-field">
                        <span>{{state.t('editor.timeout')}}</span>
                        <input data-field="timeout" type="number" [value]="state.editingRoute.timeout"
                            @input="state.editRouteField($event)" />
                        <div class="ga-field-error" v-if="state.routeErrors.timeout">{{state.routeErrors.timeout}}</div>
                    </label>
                    <label class="ga-field">
                        <span>{{state.t('editor.sloErrorRate')}}</span>
                        <input data-slo="errorRateThreshold" type="number" step="0.01" min="0" max="1"
                            [value]="state.editingRoute.slo?.errorRateThreshold"
                            @input="state.editRouteSlo($event, 'errorRateThreshold')" />
                    </label>
                    <label class="ga-field">
                        <span>{{state.t('editor.sloP95')}}</span>
                        <input data-slo="p95ThresholdMs" type="number" min="1"
                            [value]="state.editingRoute.slo?.p95ThresholdMs"
                            @input="state.editRouteSlo($event, 'p95ThresholdMs')" />
                        <div class="ga-field-error" v-if="state.routeErrors.slo">{{state.routeErrors.slo}}</div>
                    </label>
                </div>
                <div class="ga-form-row">
                    <label class="ga-check">
                        <input type="checkbox" data-field="stripPrefix" [checked]="state.editingRoute.stripPrefix === true"
                            @change="state.editRouteField($event)" />
                        <span>{{state.t('editor.stripPrefix')}}</span>
                    </label>
                    <label class="ga-check">
                        <input type="checkbox" data-field="enabled" [checked]="state.editingRoute.enabled !== false"
                            @change="state.editRouteField($event)" />
                        <span>{{state.t('editor.enabled')}}</span>
                    </label>
                </div>
                <footer class="ga-modal-foot">
                    <button class="ga-btn" type="button" @click="state.closeRouteEditor"><icon name="close" size="xs"></icon>{{state.t('editor.cancel')}}</button>
                    <button class="ga-btn ga-btn-primary ga-route-save" type="button" @click="state.saveRouteEditor"><icon name="save" size="xs"></icon>{{state.t('editor.save')}}</button>
                </footer>
            </div>
        </div>

        <div class="ga-modal" v-if="state.routeDetail">
            <div class="ga-modal-card ga-detail-card">
                <header class="ga-modal-head">
                    <div>
                        <h2>{{state.routeDetail.path}}</h2>
                        <p>{{state.t('detail.desc')}}</p>
                    </div>
                    <button class="ga-icon-btn" type="button" title="{{state.t('common.close')}}" aria-label="{{state.t('common.close')}}" @click="state.closeRouteDetail"><icon name="close" size="xs"></icon></button>
                </header>
                <div v-if="state.routeJsonOpen">
                    <textarea class="ga-import-textarea" [value]="state.routeJsonText"
                        @input="state.setRouteJson($event)"></textarea>
                    <div class="ga-field-error" v-if="state.routeJsonError">{{state.routeJsonError}}</div>
                    <footer class="ga-modal-foot">
                        <button class="ga-btn" type="button" @click="state.cancelRouteDetailJson"><icon name="close" size="xs"></icon>{{state.t('editor.cancel')}}</button>
                        <button class="ga-btn ga-btn-primary ga-route-json-save" type="button" @click="state.saveRouteDetailJson"><icon name="save" size="xs"></icon>{{state.t('editor.save')}}</button>
                    </footer>
                </div>
                <div v-else>
                    <pre class="ga-json">{{state.routeDetailJson}}</pre>
                    <footer class="ga-modal-foot">
                        <button class="ga-btn" type="button" @click="state.closeRouteDetail"><icon name="close" size="xs"></icon>{{state.t('common.close')}}</button>
                        <button class="ga-btn ga-btn-primary ga-route-json-edit" type="button" @click="state.editRouteDetailJson"><icon name="rename" size="xs"></icon>{{state.t('detail.editJson')}}</button>
                    </footer>
                </div>
            </div>
        </div>

        <div class="ga-modal" v-if="state.ruleDetail">
            <div class="ga-modal-card ga-detail-card">
                <header class="ga-modal-head">
                    <div>
                        <h2>{{state.ruleDetail.name || state.ruleDetail.id}}</h2>
                        <p>{{state.t('detail.ruleDesc')}}</p>
                    </div>
                    <button class="ga-icon-btn" type="button" title="{{state.t('common.close')}}" aria-label="{{state.t('common.close')}}" @click="state.closeRuleDetail"><icon name="close" size="xs"></icon></button>
                </header>
                <pre class="ga-json">{{state.ruleDetailJson}}</pre>
                <footer class="ga-modal-foot">
                    <button class="ga-btn" type="button" @click="state.closeRuleDetail"><icon name="close" size="xs"></icon>{{state.t('common.close')}}</button>
                </footer>
            </div>
        </div>

        <div class="ga-modal" v-if="state.configDiffOpen">
            <div class="ga-modal-card ga-config-diff">
                <header class="ga-modal-head">
                    <div>
                        <h2>{{state.t('config.diffTitle', { version: state.configVersion + 1 })}}</h2>
                        <p>{{state.t('config.diffDesc')}}</p>
                    </div>
                    <button class="ga-icon-btn" type="button" title="{{state.t('common.close')}}" aria-label="{{state.t('common.close')}}" @click="state.closeConfigDiff"><icon name="close" size="xs"></icon></button>
                </header>
                <div class="ga-diff-grid">
                    <div class="ga-diff-col">
                        <h3>{{state.t('config.routes')}}</h3>
                        <code v-for="item in state.configDiff?.routes.added">{{state.t('config.addedPrefix')}}{{item}}</code>
                        <code v-for="item in state.configDiff?.routes.changed">{{state.t('config.changedPrefix')}}{{item}}<span class="ga-muted" v-if="state.diffFields(state.configDiff, 'routes', item)"> · {{state.diffFields(state.configDiff, 'routes', item)}}</span></code>
                        <code v-for="item in state.configDiff?.routes.removed">{{state.t('config.removedPrefix')}}{{item}}</code>
                        <span class="ga-muted" v-if="!state.configDiff?.routes.added.length && !state.configDiff?.routes.changed.length && !state.configDiff?.routes.removed.length">{{state.t('config.noChanges')}}</span>
                    </div>
                    <div class="ga-diff-col">
                        <h3>{{state.t('config.rules')}}</h3>
                        <code v-for="item in state.configDiff?.rules.added">{{state.t('config.addedPrefix')}}{{item}}</code>
                        <code v-for="item in state.configDiff?.rules.changed">{{state.t('config.changedPrefix')}}{{item}}<span class="ga-muted" v-if="state.diffFields(state.configDiff, 'rules', item)"> · {{state.diffFields(state.configDiff, 'rules', item)}}</span></code>
                        <code v-for="item in state.configDiff?.rules.removed">{{state.t('config.removedPrefix')}}{{item}}</code>
                        <span class="ga-muted" v-if="!state.configDiff?.rules.added.length && !state.configDiff?.rules.changed.length && !state.configDiff?.rules.removed.length">{{state.t('config.noChanges')}}</span>
                    </div>
                    <div class="ga-diff-col">
                        <h3>{{state.t('config.options')}}</h3>
                        <code v-for="item in state.configDiff?.options">{{item}}</code>
                        <span class="ga-muted" v-if="!state.configDiff?.options.length">{{state.t('config.noChanges')}}</span>
                    </div>
                </div>
                <footer class="ga-modal-foot">
                    <button class="ga-btn" type="button" @click="state.closeConfigDiff"><icon name="close" size="xs"></icon>{{state.t('common.close')}}</button>
                </footer>
            </div>
        </div>

        <div class="ga-modal" v-if="state.configHistoryOpen">
            <div class="ga-modal-card ga-config-history">
                <header class="ga-modal-head">
                    <div>
                        <h2>{{state.t('config.historyTitle')}}</h2>
                        <p>{{state.t('config.historyDesc')}}</p>
                    </div>
                    <button class="ga-icon-btn" type="button" title="{{state.t('common.close')}}" aria-label="{{state.t('common.close')}}" @click="state.closeConfigHistory"><icon name="close" size="xs"></icon></button>
                </header>
                <div class="ga-compact-list">
                    <div class="ga-compact-row ga-config-history-row" v-for="entry in state.configHistory">
                        <strong>v{{entry.version}}</strong>
                        <span class="ga-muted">{{entry.timestamp}}<template v-if="entry.source"> · {{entry.source}}</template></span>
                        <span class="ga-status-spacer"></span>
                        <span class="ga-pill">{{state.diffSummary(entry)}}</span>
                        <button class="ga-link-btn ga-rollback-config" type="button" @click="state.rollbackConfig(entry.version)"><icon name="undo" size="xs"></icon>{{state.t('config.rollback')}}</button>
                    </div>
                    <div class="ga-empty" v-if="!state.configHistory.length">{{state.t('config.noHistory')}}</div>
                </div>
                <footer class="ga-modal-foot">
                    <button class="ga-btn" type="button" @click="state.closeConfigHistory"><icon name="close" size="xs"></icon>{{state.t('common.close')}}</button>
                </footer>
            </div>
        </div>

        <div class="ga-modal" v-if="state.importOpen">
            <div class="ga-modal-card">
                <header class="ga-modal-head">
                    <div>
                        <h2>{{state.t('import.title')}}</h2>
                        <p>{{state.t('import.desc')}}</p>
                    </div>
                    <button class="ga-icon-btn" type="button" title="{{state.t('common.close')}}" aria-label="{{state.t('common.close')}}" @click="state.closeImport"><icon name="close" size="xs"></icon></button>
                </header>
                <textarea class="ga-import-textarea" [value]="state.importText"
                    placeholder='[{ "path": "/api/users", "service": "users-service" }]'
                    @input="state.setImportText($event)"></textarea>
                <div class="ga-field-error" v-if="state.importError">{{state.importError}}</div>
                <footer class="ga-modal-foot">
                    <button class="ga-btn" type="button" @click="state.closeImport"><icon name="close" size="xs"></icon>{{state.t('editor.cancel')}}</button>
                    <button class="ga-btn ga-btn-primary ga-import-apply" type="button" @click="state.importRoutes"><icon name="check" size="xs"></icon>{{state.t('import.apply')}}</button>
                </footer>
            </div>
        </div>

        <div class="ga-designer-page" v-if="state.designerOpen">
            <header class="ga-designer-head">
                <div>
                    <h2>{{state.t('designer.title')}}</h2>
                    <p>{{state.t('designer.desc')}}</p>
                </div>
                <div class="ga-actions">
                    <button class="ga-btn ga-rules-cancel" type="button" @click="closeDesigner"><icon name="close" size="xs"></icon>{{state.t('editor.cancel')}}</button>
                    <button class="ga-btn ga-btn-primary ga-rules-apply" type="button" @click="applyRules"><icon name="check" size="xs"></icon>{{state.t('designer.apply')}}</button>
                </div>
            </header>
            <div class="ga-designer-body">
                <workflow-designer-preview
                    v-if="designer"
                    :designer="designer"
                    :registry="registry"
                    :locale="state.locale"
                    :theme="state.theme"
                    :applyDocumentTheme="false"
                    :hiddenActions="designerHiddenActions"
                    :showRunHistory="false"
                    :showRunLogs="false"
                    :showStatusbar="true"></workflow-designer-preview>
            </div>
        </div>
    </div>`
})
export class GatewayAdminComponent implements OnInit, AfterViewInit, OnDestroy {
    designerHiddenActions = DESIGNER_HIDDEN_ACTIONS;
    designer?: WorkflowDesigner;

    private registry?: WorkflowNodeRegistry;
    private store: GatewayAdminRuleStore;
    private handledDesignerRequest = 0;
    private designerWatch?: { dispose(): void };

    constructor(
        public readonly state: GatewayAdminState,
        @Optional() private effect?: ReactiveEffect,
        @Optional() private http?: GatewayAdminHttp
    ) {
        this.store = new GatewayAdminRuleStore(http as GatewayAdminHttp);
    }

    /**
     * Build the designer only when the rules surface is opened. The admin
     * dashboard/routes pages never pay for the node registry or a default
     * workflow definition on startup.
     */
    private ensureDesigner(): WorkflowDesigner {
        if (this.designer) {
            return this.designer;
        }
        this.registry = registerGatewayRuleNodes(new WorkflowNodeRegistry());
        const rawDesigner = new WorkflowDesigner({
            registry: this.registry,
            definition: createGatewayRuleWorkflow('zh-CN')
        });
        const created = this.effect
            ? reactive(rawDesigner, this.effect) as WorkflowDesigner
            : rawDesigner;
        this.designer = created;
        return created;
    }

    onInit(): void {
        this.state.init();
    }

    async onAfterViewInit(): Promise<void> {
        await this.state.start();
        // `designerRequest` is the event: the rules controller only writes it,
        // and this binding loads the requested rule document once.
        const watch = this.effect?.createScope();
        this.designerWatch = watch;
        const openRequested = () => {
            const request = this.state.designerRequest;
            if (request === this.handledDesignerRequest) {
                return;
            }
            this.handledDesignerRequest = request;
            this.state.error = '';
            // Load first so the designer page never flashes an empty canvas;
            // `designerOpen` is the result state the template observes.
            void this.loadRuleDocument().then(() => {
                this.state.designerOpen = true;
            });
        };
        if (watch && this.effect) {
            this.effect.run(openRequested, watch);
        } else {
            openRequested();
        }
    }

    onDestroy(): void {
        this.designerWatch?.dispose();
        this.designerWatch = undefined;
        this.state.destroy();
    }

    private async loadRuleDocument(): Promise<void> {
        const designer = this.ensureDesigner();
        if (this.state.creatingRuleWorkflow) {
            this.state.creatingRuleWorkflow = false;
            const definition = createGatewayRuleWorkflow('zh-CN');
            definition.id = `gateway_rules_${Date.now().toString(36)}`;
            this.state.ruleWorkflowId = definition.id;
            designer.load(definition);
            return;
        }
        const summaries = await this.store.list().catch(() => [] as WorkflowDefinitionSummary[]);
        const active = typeof this.state.ruleWorkflowId === 'string' ? this.state.ruleWorkflowId : '';
        const id = active || summaries[0]?.id || '';
        let definition: VisualWorkflowDefinition | undefined;
        if (id) {
            definition = await this.store.get(id);
        }
        this.state.ruleWorkflowId = id;
        designer.load(definition ?? createGatewayRuleWorkflow('zh-CN'));
    }

    closeDesigner(): void {
        this.state.designerOpen = false;
    }

    async applyRules(): Promise<void> {
        this.state.error = '';
        try {
            const designer = this.ensureDesigner();
            const summary = await this.store.save(designer.definition);
            this.state.designerOpen = false;
            this.state.ruleWorkflowId = designer.definition.id;
            await this.state.loadRuleWorkflows();
            this.state.status = this.state.t('status.rulesApplied', { count: summary.nodeCount });
            const state = await this.state.fetchState();
            this.state.rules = state.rules ?? [];
            this.state.services = state.services ?? [];
        } catch (error) {
            this.state.error = (error as Error).message;
        }
    }
}
