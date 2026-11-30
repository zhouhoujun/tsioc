import type { GatewayAdminTokenSummary } from './admin.types';
import { GatewayAdminHttp } from './http';

export interface AdminTokensHost {
    http?: GatewayAdminHttp;
    tokensEnabled: boolean;
    tokens: GatewayAdminTokenSummary[];
    tokenLoading: boolean;
    tokenName: string;
    tokenScopes: string;
    tokenExpiresAt: string;
    createdToken: string;
    createdTokenName: string;
    createdTokenId: string;
    error: string;
    status: string;
    t(key: string, params?: Record<string, unknown>): string;
    requireLogin?(): void;
}

/** Token list/create/revoke controller for the tokens page. */
export class AdminTokensController {
    constructor(private readonly host: AdminTokensHost) { }

    async loadTokens(): Promise<void> {
        const self = this.host;
        if (!self.http || !self.tokensEnabled) {
            return;
        }
        self.tokenLoading = true;
        try {
            const response = await self.http.listTokens();
            if (response.status === 401) {
                self.requireLogin?.();
                return;
            }
            if (!response.ok) {
                self.error = self.t('error.apiUnavailable', { status: response.status });
                return;
            }
            self.tokens = Array.isArray(response.body) ? response.body : [];
        } finally {
            self.tokenLoading = false;
        }
    }

    async createToken(): Promise<void> {
        const self = this.host;
        if (!self.http || !self.tokensEnabled) {
            return;
        }
        const scopes = String(self.tokenScopes || '')
            .split(',')
            .map(scope => scope.trim())
            .filter(Boolean);
        if (!scopes.length) {
            self.error = self.t('tokens.scopesHint');
            return;
        }
        self.tokenLoading = true;
        self.error = '';
        try {
            const response = await self.http.createToken({
                name: self.tokenName.trim() || undefined,
                scopes,
                expiresAt: self.tokenExpiresAt.trim() || undefined
            });
            if (response.status === 401) {
                self.requireLogin?.();
                return;
            }
            if (!response.ok) {
                self.error = self.t('error.apiUnavailable', { status: response.status });
                return;
            }
            self.createdToken = response.body?.token ?? '';
            self.createdTokenName = response.body?.record?.name ?? '';
            self.createdTokenId = response.body?.record?.id ?? '';
            self.tokenName = '';
            self.tokenExpiresAt = '';
            self.status = self.t('status.tokenCreated');
            await this.loadTokens();
        } finally {
            self.tokenLoading = false;
        }
    }

    async revokeToken(id: string): Promise<void> {
        const self = this.host;
        if (!self.http || !self.tokensEnabled || !id) {
            return;
        }
        self.tokenLoading = true;
        try {
            const response = await self.http.revokeToken(id);
            if (response.status === 401) {
                self.requireLogin?.();
                return;
            }
            if (!response.ok && response.status !== 404) {
                self.error = self.t('error.apiUnavailable', { status: response.status });
                return;
            }
            if (self.createdToken && self.createdTokenId === id) {
                self.createdToken = '';
            }
            self.status = self.t('status.tokenRevoked');
            await this.loadTokens();
        } finally {
            self.tokenLoading = false;
        }
    }

    editName(event: Event): void {
        this.host.tokenName = (event.target as HTMLInputElement).value;
    }

    editScopes(event: Event): void {
        this.host.tokenScopes = (event.target as HTMLInputElement).value;
    }

    editExpires(event: Event): void {
        this.host.tokenExpiresAt = (event.target as HTMLInputElement).value;
    }
}
