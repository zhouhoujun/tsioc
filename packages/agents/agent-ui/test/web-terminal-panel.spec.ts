import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentWebTerminalComponent } from '../web/terminal-panel';

@Suite('web workbench terminal panel')
export class WebTerminalPanelTest {
    @Test('shows WebSSH connection state and workspace labels')
    async connectionLabels() {
        const component = new AgentWebTerminalComponent({ baseUrl: 'http://127.0.0.1:1', locale: 'en' } as any);
        component.sessionId = 's1';
        component.workspacePath = '/ws';
        expect(component.workspaceLabel).toEqual('/ws');
        expect(component.connectionState).toEqual('idle');
        expect(component.connectionLabel).toEqual('Connecting…');

        component.connectionState = 'connecting';
        expect(component.connectionLabel).toEqual('Connecting…');
        component.connectionState = 'connected';
        expect(component.connectionLabel).toEqual('Connected');
        expect(component.connectionClass).toEqual('is-connected');
        component.connectionState = 'disconnected';
        expect(component.connectionLabel).toEqual('Disconnected');
        component.connectionState = 'error';
        expect(component.connectionLabel).toEqual('Connection failed');
        expect(component.connectionClass).toEqual('is-error');
        expect(component.webText('terminalExit', { code: 2 })).toEqual('exit 2');
        expect(component.webText('terminalReconnect')).toEqual('Reconnect');
    }

    @Test('localizes WebSSH labels and handles reconnect without an attached host')
    async localizedReconnect() {
        const component = new AgentWebTerminalComponent({
            baseUrl: 'http://127.0.0.1:1',
            locale: 'zh-CN',
            localeState: { locale: 'zh-CN' }
        } as any);
        component.workspacePath = '/ws';
        expect(component.webText('terminalConnecting')).toEqual('连接中…');
        expect(component.webText('terminalConnected')).toEqual('已连接');
        expect(component.webText('terminalConnectionFailed')).toEqual('连接失败');
        expect(component.webText('terminalReconnect')).toEqual('重新连接');
        component.reconnect();
        expect(component.connectionLabel).toEqual('已断开');
        expect(component.workspaceLabel).toEqual('/ws');
    }
}
