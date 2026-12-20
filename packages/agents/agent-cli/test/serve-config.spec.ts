import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { buildLocalWebGatewayConfig, buildServeGatewayConfig, DEFAULT_WEB_CONSOLE_PORT, resolveAgentWebDir } from '../src/serve';

@Suite('`serve` gateway config')
export class ServeGatewayConfigTest {
    @Test('loopback stays tokenless unless one is provided and keeps the assets')
    loopback() {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsdi-serve-config-'));
        fs.writeFileSync(path.join(dir, 'index.html'), '<html></html>');
        try {
            const config = buildServeGatewayConfig({ webHost: '127.0.0.1', webPort: 4100 }, dir);
            expect(config.host).toEqual('127.0.0.1');
            expect(config.port).toEqual(4100);
            expect(config.authToken).toEqual(undefined);
            expect(config.staticDir).toEqual(dir);
            expect(config.cors).toEqual(false);
            expect(config.mdns).toEqual(false);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }

    @Test('a non-loopback bind without a token generates one and enables mDNS')
    nonLoopback() {
        const config = buildServeGatewayConfig({ webHost: '0.0.0.0', webPort: '4101', mdns: true });
        expect(config.host).toEqual('0.0.0.0');
        expect(config.port).toEqual(4101);
        expect(typeof config.authToken).toEqual('string');
        expect((config.authToken || '').length).toBeGreaterThan(16);
        expect(config.mdns).toEqual(true);
        expect(config.staticDir).toEqual(undefined);

        const explicit = buildServeGatewayConfig({ webHost: '0.0.0.0', token: 'keep-me' });
        expect(explicit.authToken).toEqual('keep-me');
    }

    @Test('rate-limit overrides are forwarded for heavy hosts')
    rateLimitOverrides() {
        const config = buildServeGatewayConfig({ webHost: '127.0.0.1', rateLimitMax: '5000', rateLimitWindow: 30_000 });
        expect(config.rateLimitMax).toEqual(5000);
        expect(config.rateLimitWindowMs).toEqual(30_000);

        const defaults = buildServeGatewayConfig({ webHost: '127.0.0.1' });
        expect(defaults.rateLimitMax).toEqual(undefined);
        expect(defaults.rateLimitWindowMs).toEqual(undefined);
        const invalid = buildServeGatewayConfig({ webHost: '127.0.0.1', rateLimitMax: '0', rateLimitWindow: 'nope' });
        expect(invalid.rateLimitMax).toEqual(undefined);
        expect(invalid.rateLimitWindowMs).toEqual(undefined);
    }

    @Test('rejects out-of-range or non-integer ports with a clear error')
    rejectsInvalidPorts() {
        expect(buildServeGatewayConfig({ webPort: '0' }).port).toEqual(0);
        expect(buildServeGatewayConfig({ webPort: '65535' }).port).toEqual(65535);
        for (const bad of ['65536', '-1', '3100abc', 'abc', '1.5']) {
            expect(() => buildServeGatewayConfig({ webPort: bad })).toThrow(/Invalid serve port/);
        }
    }

    @Test('the local TUI web console keeps a stable default port')
    localWebPort() {
        expect(DEFAULT_WEB_CONSOLE_PORT).toEqual(3100);
        const config = buildLocalWebGatewayConfig({ webHost: '127.0.0.1' });
        expect(config.host).toEqual('127.0.0.1');
        expect(config.port).toEqual(3100);
        expect(config.localPrincipalId).toEqual('local-system');
        expect(config.authToken).toEqual(undefined);

        const ephemeral = buildLocalWebGatewayConfig({ webHost: '127.0.0.1', webPort: '0' });
        expect(ephemeral.port).toEqual(0);
        const explicit = buildLocalWebGatewayConfig({ webHost: '127.0.0.1', webPort: '4310' });
        expect(explicit.port).toEqual(4310);
    }

    @Test('web assets resolve from the monorepo layout')
    webAssets() {
        const dir = resolveAgentWebDir();
        expect(!!dir).toEqual(true);
        expect(fs.existsSync(path.join(dir as string, 'index.html'))).toEqual(true);
    }
}
