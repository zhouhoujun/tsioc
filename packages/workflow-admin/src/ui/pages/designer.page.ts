import { Component, ViewChild, AfterViewInit, OnDestroy } from '@tsdi/components';
import { HttpClient } from '@tsdi/common/http';
import { Router } from '@tsdi/components/router';
import { TabBarModule, TabBarSource } from '@tsdi/components/ui/tab-bar';
import { WorkflowDesignerComponent } from '@tsdi/activities/src/visual/components/workflow-designer.component';
import { WorkflowDesignerModule } from '@tsdi/activities/src/workflow-designer.module';
import { WorkflowCodeEditorModule } from '@tsdi/activities/web';
import { createDefaultWorkflowDefinition } from '@tsdi/activities/src/visual/workflow-designer';
import { HttpWorkflowDefinitionStore } from '@tsdi/activities/src/visual/workflow-store';
import { firstValue } from '../http';
import { WORKFLOW_ADMIN_WORKFLOW_PATH, WORKFLOW_ADMIN_WORKFLOWS_PATH } from '../routes';

@Component({
    selector: 'workflow-admin-designer',
    imports: [WorkflowDesignerModule, WorkflowCodeEditorModule, TabBarModule],
    template: `
    <div class="wa-designer-shell">
        <header class="designer-header wa-designer-header">
            <h1>TSDI Workflow Admin</h1>
            <tab-bar v-if="designer" class="workflow-tabs wa-header-tabs" :source="tabsSource"></tab-bar>
            <div class="designer-lang">
                <span class="designer-auth" id="auth-user" hidden>
                    <span id="auth-name"></span>
                    <button id="logout" type="button">Sign out</button>
                </span>
            </div>
        </header>
        <div class="wa-designer-body">
            <workflow-designer #designer :showTabs="false"></workflow-designer>
        </div>
    </div>`
})
export class WorkflowAdminDesignerPageComponent implements AfterViewInit, OnDestroy {
    @ViewChild('designer', WorkflowDesignerComponent) designer?: WorkflowDesignerComponent;
    private executionStreamClose?: () => void;

    constructor(
        private readonly http: HttpClient,
        private readonly router: Router
    ) { }

    /** Tabs live in the app header, so the page owns the tab strip. */
    get tabsSource(): TabBarSource | undefined {
        return this.designer?.workflowTabSource;
    }

    onInit(): void {
        // The static app header would otherwise stack above this page header.
        if (typeof document !== 'undefined') {
            document.body.classList.add('wa-designer-route');
        }
    }

    onDestroy(): void {
        // Keep the raw EventSource behind a plain closure: this instance is a
        // reactive proxy, and brand-checked DOM methods fail if called on it.
        this.executionStreamClose?.();
        this.executionStreamClose = undefined;
        if (typeof document !== 'undefined') {
            document.body.classList.remove('wa-designer-route');
        }
    }

    /** Subscribe to server-side runs (webhooks, deployments, API) via SSE. */
    private subscribeExecutionStream(designer: WorkflowDesignerComponent): void {
        const EventSourceCtor = (globalThis as any).EventSource;
        if (typeof EventSourceCtor !== 'function') {
            return;
        }
        try {
            const stream = new EventSourceCtor('/api/executions/stream') as any;
            stream.addEventListener('execution', (message: any) => {
                try {
                    const frame = JSON.parse(String(message?.data || '{}'));
                    const snapshot = frame?.snapshot;
                    if (snapshot) {
                        designer.applyExecutionSnapshot(snapshot);
                    }
                } catch {
                    // Malformed frames must never break the designer.
                }
            });
            this.executionStreamClose = () => stream.close();
        } catch {
            // Live updates are diagnostic; the designer still works without them.
        }
    }

    async onAfterViewInit(): Promise<void> {
        const designer = this.designer;
        if (!designer) {
            return;
        }
        designer.store = new HttpWorkflowDefinitionStore({ baseUrl: '/api' });
        designer.pluginManager = {
            list: async () => firstValue(this.http.get('/api/plugins')) as any,
            install: async (id: string) => firstValue(
                this.http.post(`/api/plugins/${encodeURIComponent(id)}/install`, {})
            ) as any,
            uninstall: async (id: string) => firstValue(
                this.http.delete(`/api/plugins/${encodeURIComponent(id)}`)
            ) as any
        };
        designer.menuAction.subscribe(action => {
            if (action === 'plugins' || action === 'audit') {
                void this.router.navigateByUrl(`/${action}`);
                return true;
            }
            return false;
        });
        designer.autosave = true;
        designer.autosaveDelay = 1200;
        designer.autosaveMinInterval = 3000;
        designer.autosaveMaxDelay = 15000;

        const tabsKey = 'workflow-designer-open-tabs';
        // Keep the initial `#/workflows` landing URL stable; deep links are only
        // written once the user actually switches/open documents.
        let syncRouteEnabled = false;
        designer.tabChangeAction.subscribe(state => {
            if (syncRouteEnabled) {
                this.syncRoute(state.activeId);
            }
            try {
                localStorage.setItem(tabsKey, JSON.stringify(state));
            } catch {
                // Private mode/quota failures must not break the editor.
            }
        });

        let restoredTabs = false;
        try {
            const savedTabs = JSON.parse(localStorage.getItem(tabsKey) || 'null');
            if (savedTabs?.openIds?.length) {
                restoredTabs = await designer.restoreWorkflowTabs(savedTabs.openIds, savedTabs.activeId);
            }
        } catch {
            restoredTabs = false;
        }
        if (!restoredTabs) {
            // The host owns the persisted tab set; when there is nothing to
            // restore, seed it from the tab strip the designer currently shows.
            // Later tab changes arrive through `tabChangeAction.subscribe`.
            const tabs = designer.workflowTabSource.items;
            try {
                localStorage.setItem(tabsKey, JSON.stringify({
                    openIds: tabs.map(tab => tab.id),
                    activeId: tabs.find(tab => tab.active)?.id
                }));
            } catch {
                // Private mode/quota failures must not break the editor.
            }
        }

        try {
            const catalog = await firstValue(this.http.get<{ installed?: Array<{ nodes?: any[] }> }>('/api/plugins'));
            for (const plugin of catalog?.installed || []) {
                for (const node of plugin?.nodes || []) {
                    designer.designer.registry.register(node);
                }
            }
        } catch {
            // The admin can run without the plugin API.
        }

        const routeId = this.router.params?.['id'];
        if (routeId) {
            await designer.loadWorkflow(routeId);
            this.syncRoute(routeId);
        }
        syncRouteEnabled = true;

        const fitSoon = () => {
            const run = () => designer.fitView();
            if (typeof requestAnimationFrame === 'function') {
                requestAnimationFrame(run);
            } else {
                run();
            }
        };
        fitSoon();

        const locale = localStorage.getItem('workflow-designer-locale')
            || localStorage.getItem('workflow-demo-locale')
            || 'en';
        const applyLocale = (next: 'en' | 'zh-CN') => {
            designer.locale = next;
            if (!restoredTabs && designer.openWorkflowCount === 1 && !designer.designer.dirty) {
                designer.designer.load(createDefaultWorkflowDefinition(designer.designer.registry, next));
                fitSoon();
            }
            localStorage.setItem('workflow-designer-locale', next);
        };
        applyLocale(locale === 'zh-CN' ? 'zh-CN' : 'en');
        designer.localeChangeAction.subscribe(applyLocale);

        const savedTheme = localStorage.getItem('workflow-designer-theme')
            || localStorage.getItem('workflow-demo-theme');
        if (savedTheme) {
            designer.setTheme(savedTheme as any);
        }
        designer.themeChangeAction.subscribe(theme => localStorage.setItem('workflow-designer-theme', String(theme)));

        const authUser = document.getElementById('auth-user');
        const authName = document.getElementById('auth-name');
        try {
            const session = await firstValue(this.http.get<{ user?: any }>('/auth/session', { withCredentials: true }));
            if (session?.user) {
                const user = session.user;
                const name = user.displayName || user.username || user.email || 'User';
                // Versions and releases record who saved/published them.
                designer.designer.author = name;
                if (authUser && authName) {
                    authName.textContent = name;
                    authUser.hidden = false;
                }
            }
        } catch {
            // Authentication-disabled and anonymous deployments hide the chip.
        }
        document.getElementById('logout')?.addEventListener('click', () => {
            location.href = '/auth/logout';
        });

        this.subscribeExecutionStream(designer);
        (window as any).workflowDesigner = designer;
        (window as any).setWorkflowLocale = applyLocale;
    }

    private syncRoute(id?: string): void {
        if (typeof history === 'undefined' || typeof location === 'undefined') {
            return;
        }
        // A tab/route sync must not overwrite an explicit navigation to another
        // route (for example the NotFound page).
        const current = String(location.hash || '').replace(/^#/, '') || '/';
        const base = `/${WORKFLOW_ADMIN_WORKFLOWS_PATH}`;
        if (current !== '/' && current !== base && !current.startsWith(`${base}/`)) {
            return;
        }
        const hash = id
            ? `#/${WORKFLOW_ADMIN_WORKFLOW_PATH.replace(':id', encodeURIComponent(id))}`
            : `#${base}`;
        if (location.hash !== hash) {
            history.replaceState(null, '', hash);
        }
    }
}
