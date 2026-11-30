import type { GatewayAdminAuditEntry } from './admin.types';
import { GatewayAdminHttp } from './http';

export interface AdminAuditHost {
    http?: GatewayAdminHttp;
    auditEntries: GatewayAdminAuditEntry[];
    auditLoading: boolean;
    error: string;
    t(key: string, params?: Record<string, unknown>): string;
    requireLogin?(): void;
}

/** Loads the durable audit history for the audit page. */
export class AdminAuditController {
    constructor(private readonly host: AdminAuditHost) { }

    async loadAudit(): Promise<void> {
        const self = this.host;
        if (!self.http) {
            return;
        }
        self.auditLoading = true;
        try {
            const response = await self.http.auditHistory();
            if (response.status === 401) {
                self.requireLogin?.();
                return;
            }
            if (!response.ok) {
                self.error = self.t('error.apiUnavailable', { status: response.status });
                return;
            }
            self.auditEntries = Array.isArray(response.body) ? response.body : [];
        } finally {
            self.auditLoading = false;
        }
    }
}
