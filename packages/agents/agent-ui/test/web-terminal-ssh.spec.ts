import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    buildAgentWebSshUrl,
    clampTerminalDimension,
    parseAgentWebTerminalControl
} from '../web/terminal-protocol';

@Suite('web terminal ssh protocol')
export class AgentWebTerminalSshProtocolTest {
    @Test('builds a ws/wss WebSSH URL with session, workspace, dimensions and token')
    buildsSshUrl() {
        const url = new URL(buildAgentWebSshUrl(
            { baseUrl: 'https://agent.example.test:4100/base/', token: 'secret token' },
            { sessionId: 's 1', workspace: '/tmp/proj', cols: 120, rows: 40 }
        ));
        expect(url.protocol).toEqual('wss:');
        expect(url.host).toEqual('agent.example.test:4100');
        expect(url.pathname).toEqual('/base/ws/ssh');
        expect(url.searchParams.get('sessionId')).toEqual('s 1');
        expect(url.searchParams.get('workspace')).toEqual('/tmp/proj');
        expect(url.searchParams.get('cols')).toEqual('120');
        expect(url.searchParams.get('rows')).toEqual('40');
        expect(url.searchParams.get('token')).toEqual('secret token');

        const httpUrl = new URL(buildAgentWebSshUrl({ baseUrl: 'http://127.0.0.1:3100' }, {}));
        expect(httpUrl.protocol).toEqual('ws:');
        expect(httpUrl.pathname).toEqual('/ws/ssh');
        expect(httpUrl.searchParams.get('cols')).toEqual('80');
        expect(httpUrl.searchParams.get('rows')).toEqual('24');
        expect(httpUrl.searchParams.has('token')).toEqual(false);
    }

    @Test('clamps terminal dimensions into safe pty bounds')
    clampsDimensions() {
        expect(clampTerminalDimension('', 80, 20, 400)).toEqual(80);
        expect(clampTerminalDimension(1, 80, 20, 400)).toEqual(20);
        expect(clampTerminalDimension(9999, 24, 5, 200)).toEqual(200);
        expect(clampTerminalDimension('42.9', 24, 5, 200)).toEqual(42);
    }

    @Test('parses gateway control frames and ignores raw terminal text')
    parsesControl() {
        expect(parseAgentWebTerminalControl(JSON.stringify({ type: 'ready', workspace: '/ws' })))
            .toEqual({ type: 'ready', workspace: '/ws' });
        expect(parseAgentWebTerminalControl(JSON.stringify({ type: 'exit', code: 0 })))
            .toEqual({ type: 'exit', code: 0 });
        expect(parseAgentWebTerminalControl('$ echo hi')).toEqual(undefined);
        expect(parseAgentWebTerminalControl('{not json')).toEqual(undefined);
        expect(parseAgentWebTerminalControl(JSON.stringify({ nope: true }))).toEqual(undefined);
    }
}
