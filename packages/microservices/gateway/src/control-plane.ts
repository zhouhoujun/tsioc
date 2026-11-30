import { Inject, Injectable, Optional } from '@tsdi/ioc';
import { Controller, Get, Post, RequestBody, RequestHeader, RequestParam } from '@tsdi/service';
import { GATEWAY_OPTIONS, GatewayOptions } from './gateway.options';
import { GatewayConfigReplicaAck } from './config.store';
import { GatewayConfigService } from './gateway.config.service';

export interface GatewayControlPlaneOptions {
    /** optional bearer token required by the snapshot API. */
    token?: string;
}

/**
 * Minimal snapshot control-plane API for external controllers/Kubernetes
 * operators. It intentionally returns the versioned JSON snapshot instead of
 * implementing Envoy's protobuf xDS protocol.
 *
 * Declare this controller in the gateway module (the host owns the HTTP
 * transport). It is not mounted automatically by `useGateway`.
 */
@Controller('/v1/gateway')
@Injectable()
export class GatewayControlPlaneController {
    constructor(
        private readonly config: GatewayConfigService,
        @Inject(GATEWAY_OPTIONS) private readonly options: GatewayOptions
    ) { }

    @Get('/config/snapshot')
    async snapshot(@Optional() @RequestHeader('authorization') authorization?: string) {
        this.authorize(authorization);
        await this.config.ready();
        const snapshot = this.config.getLastGoodSnapshot();
        return snapshot ?? {
            version: this.config.getVersion(),
            hash: '',
            options: this.config.getCurrent(),
            updatedAt: new Date(0).toISOString(),
            source: 'runtime'
        };
    }

    @Get('/config/watch')
    async watch(
        @Optional() @RequestParam('version') version?: string,
        @Optional() @RequestParam('timeoutMs') timeoutMs?: string,
        @Optional() @RequestHeader('authorization') authorization?: string
    ) {
        this.authorize(authorization);
        await this.config.ready();
        const current = this.config.getLastGoodSnapshot();
        const wanted = Number(version);
        if (!current || !Number.isFinite(wanted) || current.version > wanted || !this.config.hasStore) {
            return current;
        }
        const timeout = Math.min(Math.max(Number(timeoutMs) || 25_000, 0), 60_000);
        return new Promise<any>(resolve => {
            const timer = setTimeout(() => {
                off();
                resolve(current);
            }, timeout);
            (timer as any)?.unref?.();
            const off = this.config.watchStore(snapshot => {
                if (snapshot.version > wanted) {
                    clearTimeout(timer);
                    off();
                    resolve(snapshot);
                }
            });
        });
    }

    @Post('/config/ack')
    async ack(
        @RequestBody() body: GatewayConfigReplicaAck,
        @Optional() @RequestHeader('authorization') authorization?: string
    ) {
        this.authorize(authorization);
        if (!body || typeof body.replicaId !== 'string' || !Number.isInteger(Number(body.version))) {
            throw Object.assign(new Error('replicaId and version are required'), {
                statusCode: 400,
                statusMessage: 'Bad Request',
                expose: true
            });
        }
        await this.config.recordReplicaAck({
            replicaId: body.replicaId,
            version: Number(body.version),
            hash: String(body.hash ?? ''),
            ackAt: typeof body.ackAt === 'string' ? body.ackAt : new Date().toISOString(),
            source: body.source,
            status: body.status === 'error' ? 'error' : 'ok',
            error: body.error
        });
        return { recorded: true };
    }

    @Get('/config/events')
    async events(@Optional() @RequestHeader('authorization') authorization?: string) {
        this.authorize(authorization);
        await this.config.ready();
        return this.config.getStoredEvents(200);
    }

    @Get('/config/status')
    async status(@Optional() @RequestHeader('authorization') authorization?: string) {
        this.authorize(authorization);
        await this.config.ready();
        return {
            version: this.config.getVersion(),
            ready: this.config.isReady,
            hasStore: this.config.hasStore,
            replicaId: this.config.getReplicaId(),
            replicas: await this.config.getReplicaAcks()
        };
    }

    private authorize(authorization?: string): void {
        const token = this.options.controlPlane?.token;
        if (!token) {
            return;
        }
        if (authorization !== `Bearer ${token}`) {
            throw Object.assign(new Error('Control plane token is required'), {
                statusCode: 401,
                statusMessage: 'Unauthorized',
                expose: true
            });
        }
    }
}
