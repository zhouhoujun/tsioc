import expect = require('expect');
import { lastValueFrom, of } from 'rxjs';
import { GatewayInterceptor } from '../src/gateway.interceptor';
import { GatewayRuntime } from '../src/gateway.runtime';

describe('GatewayInterceptor drain', () => {
    function create() {
        const runtime = new GatewayRuntime();
        const interceptor = new GatewayInterceptor(
            { routes: [] },
            null as any,
            null as any,
            runtime,
            null,
            null,
            null as any
        );
        return { runtime, interceptor };
    }

    it('rejects new requests with 503 while draining', () => {
        const { runtime, interceptor } = create();
        runtime.setDraining(true);
        let error: any;
        try {
            interceptor.intercept(
                { url: '/api/users', method: 'GET' } as any,
                { handle: () => of('ok') } as any,
                { get: () => undefined } as any
            );
        } catch (err) {
            error = err;
        }
        expect(error?.statusCode).toBe(503);
        expect(error?.message).toContain('draining');
        expect(runtime.activeRequestCount).toBe(0);
    });

    it('tracks in-flight requests and resolves idle waiters', async () => {
        const { runtime, interceptor } = create();
        const observable = interceptor.intercept(
            { url: '/none', method: 'GET' } as any,
            { handle: () => of('ok') } as any,
            { get: () => undefined } as any
        );
        const waiting = runtime.waitForIdle(1000);
        expect(runtime.activeRequestCount).toBe(1);
        expect(await lastValueFrom(observable)).toBe('ok');
        expect(runtime.activeRequestCount).toBe(0);
        expect(await waiting).toBe(true);
    });
});
