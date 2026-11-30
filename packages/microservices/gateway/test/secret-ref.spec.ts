import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import expect = require('expect');
import {
    isSecretRef,
    resolveGatewaySecretRefs,
    resolveSecretRef
} from '../src/secret-ref';
import { redactGatewaySecrets } from '../src/gateway.redact';

describe('gateway secret references', () => {
    let dir: string;

    beforeEach(async () => {
        dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tsdi-secret-ref-'));
    });

    afterEach(async () => {
        await fs.promises.rm(dir, { recursive: true, force: true });
    });

    it('resolves env/file/vault references', () => {
        const file = path.join(dir, 'secret.txt');
        fs.writeFileSync(file, 'file-secret\n');
        process.env.TSDI_GATEWAY_TEST_SECRET = 'env-secret';
        try {
            expect(resolveSecretRef('env:TSDI_GATEWAY_TEST_SECRET')).toBe('env-secret');
            expect(resolveSecretRef(`file:${file}`)).toBe('file-secret');
            expect(resolveSecretRef('vault:gateway/api-key', ref => ref === 'vault:gateway/api-key' ? 'vault-secret' : undefined))
                .toBe('vault-secret');
            expect(() => resolveSecretRef('vault:gateway/api-key')).toThrow(/secretResolver/);
            expect(() => resolveSecretRef('env:TSDI_GATEWAY_MISSING')).toThrow(/not set/);
        } finally {
            delete process.env.TSDI_GATEWAY_TEST_SECRET;
        }
    });

    it('resolves nested refs without touching ordinary values', () => {
        process.env.TSDI_GATEWAY_ROUTE_KEY = 'route-key';
        try {
            const resolved = resolveGatewaySecretRefs({
                routes: [{
                    path: '/api',
                    service: 'svc',
                    apiKey: { keys: ['env:TSDI_GATEWAY_ROUTE_KEY', 'plain-key'] },
                    signature: { secret: 'env:TSDI_GATEWAY_ROUTE_KEY' },
                    headers: { authorization: 'env:TSDI_GATEWAY_ROUTE_KEY', 'x-tenant': 'acme' }
                }]
            });
            expect(resolved.routes[0].apiKey.keys).toEqual(['route-key', 'plain-key']);
            expect(resolved.routes[0].signature.secret).toBe('route-key');
            expect(resolved.routes[0].headers.authorization).toBe('route-key');
            expect(resolved.routes[0].headers['x-tenant']).toBe('acme');
        } finally {
            delete process.env.TSDI_GATEWAY_ROUTE_KEY;
        }
    });

    it('keeps explicit refs visible when redacting', () => {
        const redacted = redactGatewaySecrets({
            apiKey: { keys: ['env:API_KEY', 'plain-key'] },
            signature: { secret: 'vault:gateway/signature' },
            headers: { authorization: 'file:/run/secrets/token' }
        });
        expect(redacted.apiKey.keys).toEqual(['env:API_KEY', '***']);
        expect(redacted.signature.secret).toBe('vault:gateway/signature');
        expect(redacted.headers.authorization).toBe('file:/run/secrets/token');
        expect(isSecretRef('env:ANY')).toBe(true);
        expect(isSecretRef('plain')).toBe(false);
    });
});
