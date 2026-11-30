import expect = require('expect');
import { redactGatewaySecrets } from '../src/gateway.redact';

describe('redactGatewaySecrets', () => {
    it('redacts api keys, signature secrets, bearer tokens and sensitive headers', () => {
        const input = {
            routes: [{
                path: '/api',
                service: 'svc',
                apiKey: { header: 'x-api-key', keys: ['key-1', 'key-2'] },
                signature: { secret: 'signing-secret', header: 'x-signature' },
                auth: { bearerToken: 'static-token' },
                headers: {
                    authorization: 'Bearer leaked',
                    'x-tenant': 'acme'
                }
            }]
        };

        const redacted = redactGatewaySecrets(input);

        expect(redacted.routes[0].apiKey.keys).toEqual(['***', '***']);
        expect(redacted.routes[0].apiKey.header).toBe('x-api-key');
        expect(redacted.routes[0].signature.secret).toBe('***');
        expect(redacted.routes[0].signature.header).toBe('x-signature');
        expect(redacted.routes[0].auth.bearerToken).toBe('***');
        expect(redacted.routes[0].headers.authorization).toBe('***');
        expect(redacted.routes[0].headers['x-tenant']).toBe('acme');

        // The live configuration must not be mutated.
        expect(input.routes[0].apiKey.keys).toEqual(['key-1', 'key-2']);
        expect(input.routes[0].signature.secret).toBe('signing-secret');
        expect(input.routes[0].auth.bearerToken).toBe('static-token');
        expect(input.routes[0].headers.authorization).toBe('Bearer leaked');
    });

    it('keeps public key material and unrelated fields intact', () => {
        const input = {
            auth: { jwt: { publicKey: '-----BEGIN PUBLIC KEY-----', jwksURI: 'https://idp/jwks' } },
            routes: [{ path: '/a', service: 's', timeout: 100 }]
        };
        const redacted = redactGatewaySecrets(input);
        expect(redacted.auth.jwt.publicKey).toBe('-----BEGIN PUBLIC KEY-----');
        expect(redacted.auth.jwt.jwksURI).toBe('https://idp/jwks');
        expect(redacted.routes[0].timeout).toBe(100);
    });

    it('handles cycles without infinite recursion', () => {
        const route: any = { path: '/a', service: 's', cache: { enabled: true } };
        route.self = route;
        const redacted = redactGatewaySecrets(route);
        expect(redacted.self).toBe(redacted);
    });
});
