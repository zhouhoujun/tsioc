import type { GatewayAdminWorkspaceSummary } from './admin.types';
import { GatewayAdminHttp } from './http';

export interface AdminWorkspacesHost {
    http?: GatewayAdminHttp;
    workspaces: GatewayAdminWorkspaceSummary[];
    workspaceLoading: boolean;
    workspaceDrafts: Record<string, string>;
    error: string;
    status: string;
    t(key: string, params?: Record<string, unknown>): string;
    requireLogin?(): void;
}

/** Workspace list/quota controller. */
export class AdminWorkspacesController {
    constructor(private readonly host: AdminWorkspacesHost) { }

    async loadWorkspaces(): Promise<void> {
        const self = this.host;
        if (!self.http) {
            return;
        }
        self.workspaceLoading = true;
        try {
            const response = await self.http.listWorkspaces();
            if (response.status === 401) {
                self.requireLogin?.();
                return;
            }
            if (!response.ok) {
                self.error = self.t('error.apiUnavailable', { status: response.status });
                return;
            }
            self.workspaces = Array.isArray(response.body) ? response.body : [];
            const drafts: Record<string, string> = {};
            self.workspaces.forEach(item => {
                drafts[item.workspace] = item.quota?.maxRoutes != null ? String(item.quota.maxRoutes) : '';
            });
            self.workspaceDrafts = drafts;
        } finally {
            self.workspaceLoading = false;
        }
    }

    editMaxRoutes(workspace: string, event: Event): void {
        this.host.workspaceDrafts = {
            ...this.host.workspaceDrafts,
            [workspace]: (event.target as HTMLInputElement).value
        };
    }

    async saveWorkspace(workspace: string): Promise<void> {
        const self = this.host;
        if (!self.http) {
            return;
        }
        const raw = String(self.workspaceDrafts[workspace] ?? '').trim();
        const maxRoutes = raw === '' ? null : Number(raw);
        if (maxRoutes != null && (!Number.isFinite(maxRoutes) || maxRoutes < 0)) {
            self.error = self.t('workspaces.maxRoutes');
            return;
        }
        self.workspaceLoading = true;
        self.error = '';
        try {
            const response = await self.http.updateWorkspaceQuota(workspace, { maxRoutes });
            if (response.status === 401) {
                self.requireLogin?.();
                return;
            }
            if (!response.ok) {
                self.error = self.t('error.apiUnavailable', { status: response.status });
                return;
            }
            self.status = self.t('status.workspaceSaved');
            await this.loadWorkspaces();
        } finally {
            self.workspaceLoading = false;
        }
    }
}
