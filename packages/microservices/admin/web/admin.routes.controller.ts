import { GatewayRouteOptions } from '@tsdi/gateway';
import { GatewayAdminHttp } from './http';
import { validateRouteFields } from './admin.state.pure';

/**
 * Host contract implemented by `GatewayAdminState` (the reactive proxy).
 */
export interface AdminRoutesHost {
    http?: GatewayAdminHttp;
    routes: GatewayRouteOptions[];
    services: string[];
    configVersion: number;
    editingRoute: GatewayRouteOptions;
    editingIndex: number;
    routeEditorOpen: boolean;
    routeErrors: Record<string, string>;
    routeMethodQuery: string;
    routesDirty: boolean;
    error: string;
    status: string;
    t(key: string, params?: Record<string, unknown>): string;
    requireLogin(): void;
}

/**
 * Route staging/editor controller: list operations, drawer form fields,
 * validation and applying staged routes.
 *
 * Extracted from `GatewayAdminState`; writes through the reactive host so
 * template bindings keep updating.
 */
export class AdminRoutesController {
    /** HTTP verbs offered by the route editor (multi-select). */
    readonly routeMethodOptions = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

    constructor(private readonly host: AdminRoutesHost) { }

    private routeMethodList(): string[] {
        const methods = (this.host.editingRoute as any)?.methods;
        if (Array.isArray(methods)) {
            return methods.map(item => String(item).trim().toUpperCase()).filter(Boolean);
        }
        if (typeof methods === 'string') {
            return methods.split(',').map(item => item.trim().toUpperCase()).filter(Boolean);
        }
        return [];
    }

    /** Selected verbs for the multi-select field (canonical order). */
    routeMethodValues(): string[] {
        const selected = new Set(this.routeMethodList());
        return this.routeMethodOptions.filter(item => selected.has(item));
    }

    /** Store the picker's live filter text through the reactive host. */
    setRouteMethodQuery(query: string): void {
        this.host.routeMethodQuery = String(query ?? '');
    }

    /** Options shown by the method picker, filtered by the typed query. */
    routeMethodSelectOptions(): Array<{ label: string; value: string }> {
        const query = String(this.host.routeMethodQuery || '').trim().toUpperCase();
        return this.routeMethodOptions
            .filter(item => !query || item.includes(query))
            .map(item => ({ label: item, value: item }));
    }

    selectRouteMethod(method: string): void {
        const normalized = String(method || '').trim().toUpperCase();
        if (!normalized) {
            return;
        }
        const selected = new Set(this.routeMethodList());
        selected.add(normalized);
        this.host.routeMethodQuery = '';
        this.commitRouteMethods(selected);
    }

    removeRouteMethod(method: string): void {
        const normalized = String(method || '').trim().toUpperCase();
        if (!normalized) {
            return;
        }
        const selected = new Set(this.routeMethodList());
        selected.delete(normalized);
        this.commitRouteMethods(selected);
    }

    private commitRouteMethods(selected: Set<string>): void {
        const self = this.host;
        const next = this.routeMethodOptions.filter(item => selected.has(item));
        self.editingRoute = {
            ...self.editingRoute,
            methods: next.length ? next : undefined
        } as GatewayRouteOptions;
        if (self.routeErrors.methods) {
            const errors = { ...self.routeErrors };
            delete errors.methods;
            self.routeErrors = errors;
        }
    }

    toggleRoute(route: GatewayRouteOptions): void {
        const self = this.host;
        self.routes = self.routes.map(item => item === route
            ? { ...item, enabled: item.enabled === false }
            : item);
        self.routesDirty = true;
        self.status = self.t('status.routeToggled', {
            path: route.path,
            state: route.enabled === false ? self.t('status.enabled') : self.t('status.disabled')
        });
    }

    moveRoute(route: GatewayRouteOptions, delta: number): void {
        const self = this.host;
        const index = self.routes.indexOf(route);
        const target = index + delta;
        if (index < 0 || target < 0 || target >= self.routes.length) {
            return;
        }
        const next = self.routes.slice();
        [next[index], next[target]] = [next[target], next[index]];
        self.routes = next;
        self.routesDirty = true;
        self.status = self.t('status.routeMoved', { path: route.path });
    }

    duplicateRoute(route: GatewayRouteOptions): void {
        const self = this.host;
        const base = String(route.path || '/');
        const paths = new Set(self.routes.map(item => String(item.path)));
        let path = `${base}-copy`;
        let counter = 2;
        while (paths.has(path)) {
            path = `${base}-copy-${counter++}`;
        }
        const copy = { ...route, path };
        const index = self.routes.indexOf(route);
        const next = self.routes.slice();
        next.splice(index + 1, 0, copy);
        self.routes = next;
        self.routesDirty = true;
        self.status = self.t('status.routeDuplicated', { path });
    }

    addRoute(): void {
        const self = this.host;
        self.editingIndex = -1;
        self.editingRoute = {
            path: '/api/new',
            service: 'my-service',
            stripPrefix: true,
            enabled: true
        } as GatewayRouteOptions;
        self.routeMethodQuery = '';
        self.routeEditorOpen = true;
    }

    editRoute(route: GatewayRouteOptions): void {
        const self = this.host;
        self.editingIndex = self.routes.indexOf(route);
        self.editingRoute = { ...route };
        self.routeMethodQuery = '';
        self.routeEditorOpen = true;
    }

    closeRouteEditor(): void {
        const self = this.host;
        self.routeEditorOpen = false;
        self.editingRoute = {} as GatewayRouteOptions;
        self.editingIndex = -1;
        self.routeErrors = {};
        self.routeMethodQuery = '';
    }

    editRouteSlo(event: Event, field: 'errorRateThreshold' | 'p95ThresholdMs'): void {
        const self = this.host;
        const value = (event.target as HTMLInputElement).value.trim();
        const slo: Record<string, number> = { ...(self.editingRoute.slo as any ?? {}) };
        if (!value) {
            delete slo[field];
        } else {
            const numeric = Number(value);
            if (Number.isFinite(numeric)) {
                slo[field] = numeric;
            }
        }
        self.editingRoute = {
            ...self.editingRoute,
            slo: Object.keys(slo).length ? slo as any : undefined
        };
    }

    editRouteField(event: Event): void {
        const self = this.host;
        const target = event.target as HTMLInputElement;
        const key = target.getAttribute('data-field') || '';
        if (!key) {
            return;
        }
        let value: string | number | boolean | string[] | undefined = target.checked;
        if (key !== 'stripPrefix' && key !== 'enabled') {
            value = target.value;
        }
        if (key === 'timeout') {
            value = target.value ? Number(target.value) : undefined;
        }
        if (key === 'methods') {
            value = String(target.value || '')
                .split(',')
                .map(item => item.trim().toUpperCase())
                .filter(Boolean);
        }
        // Build the next object once: mutating the proxy and then replacing it
        // would run the same bindings twice per keystroke.
        self.editingRoute = {
            ...self.editingRoute,
            [key]: value
        } as GatewayRouteOptions;
        if (self.routeErrors[key]) {
            const next = { ...self.routeErrors };
            delete next[key];
            self.routeErrors = next;
        }
    }

    validateEditingRoute(): boolean {
        const self = this.host;
        const errors = validateRouteFields(self.editingRoute, {
            t: key => self.t(key),
            routes: self.routes,
            index: self.editingIndex
        });
        self.routeErrors = errors;
        const first = Object.values(errors)[0];
        if (first) {
            self.error = first;
            return false;
        }
        self.error = '';
        return true;
    }

    saveRouteEditor(): void {
        const self = this.host;
        if (!this.validateEditingRoute()) {
            return;
        }
        const route = self.editingRoute;
        self.error = '';
        if (self.editingIndex >= 0) {
            const next = self.routes.slice();
            next[self.editingIndex] = { ...route };
            self.routes = next;
        } else {
            self.routes = [...self.routes, { ...route }];
        }
        this.closeRouteEditor();
        self.routesDirty = true;
        self.status = self.t('status.routeStaged', { count: self.routes.length });
    }

    removeRoute(route: GatewayRouteOptions): void {
        const self = this.host;
        self.routes = self.routes.filter(item => item !== route);
        self.routesDirty = true;
        self.status = self.t('status.routeRemoved', { count: self.routes.length });
    }

    async applyRoutes(): Promise<void> {
        const self = this.host;
        self.error = '';
        try {
            if (!self.http) {
                throw new Error('Gateway admin HTTP client is unavailable');
            }
            const response = await self.http.updateRoutes(self.routes, self.configVersion);
            if (response.status === 401) {
                self.requireLogin();
                return;
            }
            if (response.status === 409) {
                throw new Error(self.t('error.configConflict'));
            }
            if (!response.ok) {
                throw new Error(self.t('error.applyRoutes', { status: response.status }));
            }
            const state = response.body as any;
            self.routes = (state.routes ?? []).map((route: GatewayRouteOptions) => ({ ...route }));
            self.services = state.services ?? [];
            self.configVersion = state.version ?? self.configVersion;
            self.routesDirty = false;
            self.status = self.t('status.routesApplied', { count: self.routes.length });
        } catch (error) {
            self.error = (error as Error).message;
        }
    }
}
