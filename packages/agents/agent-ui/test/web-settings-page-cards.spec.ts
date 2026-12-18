import expect = require('expect');
import { AfterEach, BeforeEach, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { AgentModule } from '@tsdi/agent';
import { AgentConsoleComponent, AgentConsoleSessionState, AgentConsoleSettingsStore, AgentUiModule } from '../src';
import { mountAgentWebSettingsPage, type AgentWebSettingsPageHandle } from '../web-console/settings-page';

async function settle(times = 128): Promise<void> {
    for (let index = 0; index < times; index++) {
        await Promise.resolve();
    }
}

function buttonLabelText(button: Element): string {
    const label = button.querySelector('.ui-button-label');
    return (label?.textContent || button.textContent || '').trim();
}

@Suite('web settings page cards')
export class AgentConsoleWebSettingsCardsTest {
    ctx!: ApplicationContext;
    dom!: any;
    ref!: ComponentRef<AgentConsoleComponent>;
    page!: AgentWebSettingsPageHandle;
    saved: Array<Record<string, any>> = [];

    @BeforeEach()
    async init() {
        const { JSDOM } = require('jsdom');
        this.dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.saved = [];
        this.ctx = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: DOCUMENT, useValue: this.dom.window.document },
                {
                    provide: AgentConsoleSettingsStore,
                    useValue: {
                        load: async () => ({}),
                        save: async (_workspace: string, data: Record<string, any>) => { this.saved.push(data); }
                    }
                }
            ]
        });
        this.ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        this.page = await mountAgentWebSettingsPage({
            document: this.dom.window.document,
            state: this.ctx.get(AgentConsoleSessionState)
        });
        // JSDOM drops the first synthetic KeyboardEvent dispatched on a fresh
        // document after an app bootstrap installs capture-phase keyboard
        // listeners. Prime the event path so the Esc assertion below measures
        // the popup handler, not that environment quirk.
        this.dom.window.document.dispatchEvent(new this.dom.window.KeyboardEvent('keydown', { key: 'Escape' }));
    }

    @AfterEach()
    async clean() {
        const page = this.page;
        const ctx = this.ctx;
        const dom = this.dom;
        this.page = undefined as any;
        this.ctx = undefined as any;
        this.ref = undefined as any;
        this.dom = undefined;
        await page?.dispose();
        await ctx?.close();
        dom?.window?.close?.();
    }

    protected get instance(): any {
        return this.ref.instance;
    }

    protected get state(): any {
        return this.ref.instance.sessionState;
    }

    protected get pageElement(): HTMLElement {
        return this.page.element;
    }

    protected click(element: Element): void {
        element.dispatchEvent(new this.dom.window.MouseEvent('click', { bubbles: true }));
    }

    @Test('integrations hooks card grants hook trust with a confirmation click')
    async trustsHooks() {
        let trusted = false;
        const calls: string[] = [];
        this.instance.appRpc = {
            request: async (method: string, params?: any) => {
                calls.push(method);
                if (method === 'hooks.list') return [];
                if (method === 'hooks.trust.list') return [{ stage: 'beforeTurn', name: 'notify', trusted }];
                if (method === 'hooks.trust.write') {
                    trusted = params?.untrust !== true;
                    return { hooks: [{ stage: 'beforeTurn', name: 'notify', trusted }], count: trusted ? 1 : 0 };
                }
                return undefined;
            }
        };
        const notices: string[] = [];
        this.instance.notify = (message: string) => { notices.push(message); };
        await this.instance.openSettingsPage();
        await settle();
        const hooks = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Hooks') as HTMLElement;
        this.click(hooks);
        await settle();
        const hooksGroup = this.pageElement.querySelector('[data-integration-group="hooks"]') as HTMLElement;
        expect(!!hooksGroup).toEqual(true);
        expect((hooksGroup.textContent || '')).toContain('untrusted');
        const button = hooksGroup.querySelector('.settings-hooks-trust') as HTMLElement;
        expect(!!button).toEqual(true);

        // First click only arms the danger confirm; the second grants trust.
        this.click(button);
        await settle();
        expect(trusted).toEqual(false);
        expect(calls.includes('hooks.trust.write')).toEqual(false);
        const armed = this.pageElement.querySelector('.settings-hooks-trust.is-confirming') as HTMLElement;
        expect(!!armed).toEqual(true);
        this.click(armed);
        await settle();
        expect(trusted).toEqual(true);
        expect(calls.includes('hooks.trust.write')).toEqual(true);
        expect(notices.some(message => /Trusted 1\/1 hooks\./.test(message))).toEqual(true);
        const refreshed = this.pageElement.querySelector('[data-integration-group="hooks"]') as HTMLElement;
        expect((refreshed.textContent || '')).toContain('trusted');
        expect((refreshed.textContent || '')).not.toContain('untrusted');
        expect(refreshed.querySelector('.settings-hooks-trust')).toBeFalsy();
        const untrust = refreshed.querySelector('.settings-hooks-untrust') as HTMLElement;
        expect(!!untrust).toEqual(true);
        this.click(untrust);
        await settle();
        this.click(this.pageElement.querySelector('.settings-hooks-untrust.is-confirming') as HTMLElement);
        await settle();
        expect(calls.filter(method => method === 'hooks.trust.write').length).toEqual(2);
        expect(trusted).toEqual(false);
        expect(notices.some(message => /Revoked trust for 1 hooks\./.test(message))).toEqual(true);
        const revoked = this.pageElement.querySelector('[data-integration-group="hooks"]') as HTMLElement;
        expect((revoked.textContent || '')).toContain('untrusted');
        expect(revoked.querySelector('.settings-hooks-trust')).toBeTruthy();
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('integrations hooks card edits hooks.json declarations in place')
    async editsHookDeclarations() {
        let declarations: any[] = [
            { stage: 'beforeTurn', index: 0, type: 'command', name: 'notify', command: 'npm test', trusted: false }
        ];
        const calls: Array<{ method: string; params: any }> = [];
        this.instance.appRpc = {
            request: async (method: string, params?: any) => {
                calls.push({ method, params });
                if (method === 'hooks.list') return [];
                if (method === 'hooks.trust.list') return [];
                if (method === 'hooks.declaration.list') return declarations;
                if (method === 'hooks.declaration.save') {
                    const patch = params?.patch || {};
                    const target = patch.type === 'http' ? patch.url
                        : patch.type === 'mcp' ? patch.tool
                            : patch.type === 'prompt' ? patch.prompt
                                : patch.type === 'subagent' ? patch.agent
                                    : patch.command;
                    const targetField = patch.type === 'http' ? 'url'
                        : patch.type === 'mcp' ? 'tool'
                            : patch.type === 'prompt' ? 'prompt'
                                : patch.type === 'subagent' ? 'agent'
                                    : 'command';
                    const entry = {
                        stage: params.stage,
                        index: typeof params.index === 'number' ? params.index : declarations.length,
                        type: patch.type || 'command',
                        ...(patch.name ? { name: patch.name } : {}),
                        [targetField]: target,
                        trusted: false
                    };
                    declarations = typeof params.index === 'number'
                        ? declarations.map(item => item.stage === params.stage && item.index === params.index ? entry : item)
                        : [...declarations, entry];
                    return { hooks: declarations };
                }
                if (method === 'hooks.declaration.remove') {
                    declarations = declarations
                        .filter(item => !(item.stage === params.stage && item.index === params.index))
                        .map((item, index) => ({ ...item, index }));
                    return { hooks: declarations };
                }
                return undefined;
            }
        };
        const notices: string[] = [];
        this.instance.notify = (message: string) => { notices.push(message); };
        await this.instance.openSettingsPage();
        await settle();
        const hooks = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Hooks') as HTMLElement;
        this.click(hooks);
        await settle();

        const group = (): HTMLElement => this.pageElement.querySelector('[data-integration-group="hooks"]') as HTMLElement;
        const rows = (): HTMLElement[] => Array.from(group().querySelectorAll('.settings-hook-row')) as HTMLElement[];
        const rowButton = (row: HTMLElement, label: string): HTMLElement => Array.from(
            row.querySelectorAll('.settings-integration-controls button')
        ).find(button => buttonLabelText(button) === label) as HTMLElement;
        expect(rows().length).toEqual(1);
        expect(rows()[0].textContent || '').toContain('notify');
        expect(rows()[0].textContent || '').toContain('untrusted');

        // Edit prefills the editor with the declaration and saves in place,
        // which changes the hook hash and therefore drops its trust.
        this.click(rowButton(rows()[0], 'Edit'));
        await settle();
        const target = group().querySelector('input.settings-hook-target') as HTMLInputElement;
        expect(target.value).toEqual('npm test');
        target.value = 'npm run test:unit';
        target.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        const args = group().querySelector('input.settings-hook-args') as HTMLInputElement;
        args.value = '--watch, --changed';
        args.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        const cwd = group().querySelector('input.settings-hook-cwd') as HTMLInputElement;
        cwd.value = '/tmp/work';
        cwd.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        await settle();
        this.click(Array.from(group().querySelectorAll('button'))
            .find(button => buttonLabelText(button) === 'Save hook') as HTMLElement);
        await settle();
        const saved = calls.find(call => call.method === 'hooks.declaration.save');
        expect(saved?.params.stage).toEqual('beforeTurn');
        expect(saved?.params.index).toEqual(0);
        expect(saved?.params.patch).toEqual({
            type: 'command',
            name: 'notify',
            timeoutMs: null,
            command: 'npm run test:unit',
            url: null,
            tool: null,
            prompt: null,
            agent: null,
            args: ['--watch', '--changed'],
            cwd: '/tmp/work',
            method: null,
            server: null
        });
        expect(notices.some(message => /Saved beforeTurn hook\./.test(message))).toEqual(true);
        // The preserved name keeps labeling the row; the edit itself revoked trust.
        expect(rows()[0].textContent || '').toContain('notify');
        expect(rows()[0].textContent || '').toContain('untrusted');

        // Add appends a new declaration (no index) for another stage/transport.
        const [stageSelect, typeSelect] = Array.from(group().querySelectorAll('.settings-hook-editor select')) as HTMLSelectElement[];
        stageSelect.value = 'afterTool';
        stageSelect.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        typeSelect.value = 'http';
        typeSelect.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        const url = group().querySelector('input.settings-hook-target') as HTMLInputElement;
        expect(url.getAttribute('placeholder')).toEqual('URL');
        url.value = ' https://example.test/hook ';
        url.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        const method = group().querySelector('select.settings-hook-method') as HTMLSelectElement;
        expect(!!method).toEqual(true);
        method.value = 'GET';
        method.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        this.click(Array.from(group().querySelectorAll('button'))
            .find(button => buttonLabelText(button) === 'Add hook') as HTMLElement);
        await settle();
        const added = calls.filter(call => call.method === 'hooks.declaration.save').pop();
        expect(added?.params.stage).toEqual('afterTool');
        expect(added?.params.index).toEqual(undefined);
        expect(added?.params.patch.url).toEqual('https://example.test/hook');
        expect(added?.params.patch.command).toEqual(null);
        expect(added?.params.patch.method).toEqual('GET');
        expect(added?.params.patch.args).toEqual(null);
        expect(rows().length).toEqual(2);
        expect((group().textContent || '')).toContain('https://example.test/hook');

        // Switching to the MCP transport exposes the optional server field.
        typeSelect.value = 'mcp';
        typeSelect.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        expect(!!group().querySelector('input.settings-hook-server')).toEqual(true);
        expect(group().querySelector('select.settings-hook-method')).toEqual(null);

        // Remove requires the shared danger confirm, then drops the row.
        this.click(rowButton(rows()[0], 'Remove'));
        await settle();
        expect(calls.some(call => call.method === 'hooks.declaration.remove')).toEqual(false);
        const armed = rows()[0].querySelector('.settings-integration-controls button.is-confirming') as HTMLElement;
        expect(!!armed).toEqual(true);
        this.click(armed);
        await settle();
        const removed = calls.find(call => call.method === 'hooks.declaration.remove');
        expect(removed?.params).toEqual({ stage: 'beforeTurn', index: 0 });
        expect(notices.some(message => /Removed beforeTurn hook\./.test(message))).toEqual(true);
        expect(rows().length).toEqual(1);
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('integrations hooks card reports declaration failures with a readable reason')
    async reportsHookErrors() {
        this.instance.appRpc = {
            request: async (method: string) => {
                if (method === 'hooks.declaration.list') {
                    return [{ stage: 'beforeTurn', index: 0, type: 'command', command: 'npm test', trusted: true }];
                }
                if (method === 'hooks.list' || method === 'hooks.trust.list') return [];
                if (method === 'hooks.declaration.save') {
                    throw new Error('hooks-declaration:urlRequired');
                }
                return undefined;
            }
        };
        const notices: string[] = [];
        this.instance.notify = (message: string) => { notices.push(message); };
        await this.instance.openSettingsPage();
        await settle();
        this.click(Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Hooks') as HTMLElement);
        await settle();
        const group = this.pageElement.querySelector('[data-integration-group="hooks"]') as HTMLElement;
        const target = group.querySelector('input.settings-hook-target') as HTMLInputElement;
        target.value = 'npm run lint';
        target.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        await settle();
        this.click(Array.from(group.querySelectorAll('button'))
            .find(button => buttonLabelText(button) === 'Add hook') as HTMLElement);
        await settle();
        expect(notices.some(message => /Could not save hook: An http hook needs a URL\./.test(message))).toEqual(true);
        // A failed save keeps the draft so the user can fix it.
        expect((group.querySelector('input.settings-hook-target') as HTMLInputElement).value).toEqual('npm run lint');
    }

    @Test('integrations MCP card manages servers inline and keeps the tool list')
    async managesMcpServers() {
        let servers: any[] = [
            {
                id: 'fs', title: 'Filesystem', transport: 'stdio', target: 'node fs.js',
                command: 'node fs.js', auth: 'none', authenticated: false, allowedTools: ['read']
            },
            {
                id: 'remote', transport: 'http', target: 'https://example.test/mcp',
                url: 'https://example.test/mcp', auth: 'oauth', authenticated: false, allowedTools: []
            }
        ];
        const calls: Array<{ method: string; params: any }> = [];
        const rpc: any = {
            request: async (method: string, params?: any) => {
                calls.push({ method, params });
                if (method === 'hooks.list' || method === 'hooks.trust.list' || method === 'hooks.declaration.list') return [];
                if (method === 'mcp.server.list') return { servers };
                if (method === 'mcp.server.save') {
                    const draft = params.server || {};
                    const transport = draft.url ? 'http' : 'stdio';
                    const target = draft.url || draft.command || '';
                    const entry = {
                        id: draft.id,
                        ...(draft.title ? { title: draft.title } : {}),
                        transport,
                        target,
                        ...(draft.url ? { url: draft.url } : { command: draft.command }),
                        auth: draft.bearerToken ? 'bearer' : (servers.find(item => item.id === draft.id)?.auth || 'none'),
                        authenticated: false,
                        allowedTools: Array.isArray(draft.allowedTools) ? draft.allowedTools : [],
                        ...(draft.cwd ? { cwd: draft.cwd } : {}),
                        ...(typeof draft.timeoutMs === 'number' ? { timeoutMs: draft.timeoutMs } : {}),
                        ...(typeof draft.autoReconnect === 'boolean' ? { autoReconnect: draft.autoReconnect } : {}),
                        ...(typeof draft.reconnectMaxAttempts === 'number' ? { reconnectMaxAttempts: draft.reconnectMaxAttempts } : {}),
                        ...(typeof draft.reconnectBackoffBaseMs === 'number' ? { reconnectBackoffBaseMs: draft.reconnectBackoffBaseMs } : {}),
                        ...(typeof draft.reconnectBackoffMaxMs === 'number' ? { reconnectBackoffMaxMs: draft.reconnectBackoffMaxMs } : {})
                    };
                    const index = servers.findIndex(item => item.id === draft.id);
                    servers = index >= 0 ? servers.map((item, i) => i === index ? entry : item) : [...servers, entry];
                    return { server: entry, servers, created: index < 0, live: true, restartRequired: false };
                }
                if (method === 'mcp.server.remove') {
                    servers = servers.filter(item => item.id !== params.id);
                    return { removed: true, servers, live: true, restartRequired: true };
                }
                if (method === 'mcp.server.reconnect') {
                    return { id: params?.id, reconnected: params?.id ? 1 : servers.length };
                }
                return undefined;
            }
        };
        (this.instance as any).appRpc = rpc;
        this.instance.invokeTool = async (name: string) => name === 'plugins'
            ? { plugins: [] }
            : { skills: [] };
        this.state.tools = [{ name: 'mcp.fs.read', active: true } as any];
        const notices: string[] = [];
        this.instance.notify = (message: string) => { notices.push(message); };
        await this.instance.openSettingsPage();
        await settle();
        this.click(Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'MCP') as HTMLElement);
        await settle();

        const group = (): HTMLElement => this.pageElement.querySelector('[data-integration-group="mcp"]') as HTMLElement;
        const rows = (): HTMLElement[] => Array.from(group().querySelectorAll('.settings-mcp-row')) as HTMLElement[];
        const rowButton = (row: HTMLElement, label: string): HTMLElement => Array.from(
            row.querySelectorAll('.settings-integration-controls button')
        ).find(button => buttonLabelText(button) === label) as HTMLElement;
        expect(rows().length).toEqual(2);
        const text = group().textContent || '';
        expect(text).toContain('fs');
        expect(text).toContain('node fs.js');
        expect(text).toContain('MCP tools');
        expect(text).toContain('mcp.fs.read');
        expect(text).toContain('needs auth');

        // Edit prefills the editor and saves through `mcp.server.save`.
        this.click(rowButton(rows()[0], 'Edit'));
        await settle();
        expect((group().querySelector('input.settings-mcp-id') as HTMLInputElement).value).toEqual('fs');
        expect((group().querySelector('input.settings-mcp-target') as HTMLInputElement).value).toEqual('node fs.js');
        const target = group().querySelector('input.settings-mcp-target') as HTMLInputElement;
        target.value = 'node fs-server.js';
        target.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        const fill = (selector: string, value: string) => {
            const input = group().querySelector(selector) as HTMLInputElement;
            input.value = value;
            input.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        };
        fill('input.settings-mcp-cwd', '/tmp/fs');
        fill('input.settings-mcp-timeout', '15000');
        const autoReconnect = group().querySelector('select.settings-mcp-auto-reconnect') as HTMLSelectElement;
        autoReconnect.value = 'false';
        autoReconnect.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        fill('input.settings-mcp-reconnect-attempts', '3');
        fill('input.settings-mcp-backoff-base', '100');
        fill('input.settings-mcp-backoff-max', '1000');
        await settle();
        this.click(Array.from(group().querySelectorAll('button'))
            .find(button => buttonLabelText(button) === 'Save server') as HTMLElement);
        await settle();
        const saved = calls.filter(call => call.method === 'mcp.server.save').pop();
        expect(saved?.params.preserveAuth).toEqual(true);
        expect(saved?.params.server).toEqual({
            id: 'fs',
            title: 'Filesystem',
            command: 'node fs-server.js',
            url: null,
            allowedTools: ['read'],
            cwd: '/tmp/fs',
            timeoutMs: 15000,
            autoReconnect: false,
            reconnectMaxAttempts: 3,
            reconnectBackoffBaseMs: 100,
            reconnectBackoffMaxMs: 1000
        });
        expect(notices.some(message => /Saved MCP server "fs"\./.test(message))).toEqual(true);
        expect((rows()[0].textContent || '')).toContain('node fs-server.js');

        // Editing again prefills the advanced fields; reset starts a new server draft.
        this.click(rowButton(rows()[0], 'Edit'));
        await settle();
        expect((group().querySelector('input.settings-mcp-cwd') as HTMLInputElement).value).toEqual('/tmp/fs');
        expect((group().querySelector('select.settings-mcp-auto-reconnect') as HTMLSelectElement).value).toEqual('false');
        expect((group().querySelector('input.settings-mcp-backoff-max') as HTMLInputElement).value).toEqual('1000');
        this.click(Array.from(group().querySelectorAll('button'))
            .find(button => buttonLabelText(button) === 'New server') as HTMLElement);
        await settle();

        // Add appends a new server; switching transport toggles the target field.
        const idInput = group().querySelector('input.settings-mcp-id') as HTMLInputElement;
        idInput.value = 'web';
        idInput.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        const transport = group().querySelector('select.settings-mcp-transport') as HTMLSelectElement;
        transport.value = 'http';
        transport.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        const urlInput = group().querySelector('input.settings-mcp-target') as HTMLInputElement;
        expect(urlInput.getAttribute('placeholder')).toEqual('URL');
        urlInput.value = 'https://example.test/mcp';
        urlInput.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        const allowed = group().querySelector('input.settings-mcp-allowed') as HTMLInputElement;
        allowed.value = 'echo, sum';
        allowed.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        await settle();
        this.click(Array.from(group().querySelectorAll('button'))
            .find(button => buttonLabelText(button) === 'Add server') as HTMLElement);
        await settle();
        const added = calls.filter(call => call.method === 'mcp.server.save').pop();
        expect(added?.params.server).toEqual({
            id: 'web',
            title: '',
            url: 'https://example.test/mcp',
            command: null,
            allowedTools: ['echo', 'sum'],
            cwd: null,
            timeoutMs: null,
            autoReconnect: null,
            reconnectMaxAttempts: null,
            reconnectBackoffBaseMs: null,
            reconnectBackoffMaxMs: null
        });
        expect(rows().length).toEqual(3);
        expect((group().textContent || '')).toContain('https://example.test/mcp');

        // Reconnect one and all through `mcp.server.reconnect`.
        this.click(rowButton(rows()[1], 'Reconnect'));
        await settle();
        expect(calls.filter(call => call.method === 'mcp.server.reconnect').pop()?.params).toEqual({ id: 'remote' });
        expect(notices.some(message => /Reconnected 1 MCP server\(s\)\./.test(message))).toEqual(true);
        this.click(group().querySelector('.settings-mcp-reconnect-all') as HTMLElement);
        await settle();
        expect(calls.filter(call => call.method === 'mcp.server.reconnect').pop()?.params).toEqual({});
        const reconnectNotices = notices.filter(message => /Reconnected/.test(message));
        expect(reconnectNotices[reconnectNotices.length - 1]).toContain('Reconnected 3 MCP server(s).');

        // Remove requires the shared danger confirmation and reports restart needs.
        this.click(rowButton(rows()[0], 'Remove'));
        await settle();
        expect(calls.some(call => call.method === 'mcp.server.remove')).toEqual(false);
        const armed = rows()[0].querySelector('.settings-integration-controls button.is-confirming') as HTMLElement;
        expect(!!armed).toEqual(true);
        this.click(armed);
        await settle();
        expect(calls.find(call => call.method === 'mcp.server.remove')?.params).toEqual({ id: 'fs' });
        expect(notices.some(message => /Removed MCP server "fs"\. Restart the gateway/.test(message))).toEqual(true);
        expect(rows().length).toEqual(2);
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('integrations MCP card reports validation failures and keeps the draft')
    async reportsMcpErrors() {
        this.instance.appRpc = {
            request: async (method: string) => {
                if (method === 'hooks.list' || method === 'hooks.trust.list' || method === 'hooks.declaration.list') return [];
                if (method === 'hooks.declaration.list') return [];
                if (method === 'mcp.server.list') return { servers: [] };
                if (method === 'mcp.server.save') {
                    throw new Error('mcp-settings:invalidUrl');
                }
                return undefined;
            }
        };
        this.instance.invokeTool = async (name: string) => name === 'plugins' ? { plugins: [] } : { skills: [] };
        const notices: string[] = [];
        this.instance.notify = (message: string) => { notices.push(message); };
        await this.instance.openSettingsPage();
        await settle();
        this.click(Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'MCP') as HTMLElement);
        await settle();
        const group = this.pageElement.querySelector('[data-integration-group="mcp"]') as HTMLElement;
        expect(group.textContent || '').toContain('No MCP servers are configured.');
        const idInput = group.querySelector('input.settings-mcp-id') as HTMLInputElement;
        idInput.value = 'bad';
        idInput.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        const target = group.querySelector('input.settings-mcp-target') as HTMLInputElement;
        target.value = 'https://example.test/mcp';
        target.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        await settle();
        this.click(Array.from(group.querySelectorAll('button'))
            .find(button => buttonLabelText(button) === 'Add server') as HTMLElement);
        await settle();
        expect(notices.some(message => /Could not save MCP server: URL must be an absolute http\(s\) URL\./.test(message))).toEqual(true);
        expect((group.querySelector('input.settings-mcp-id') as HTMLInputElement).value).toEqual('bad');
        expect((group.querySelector('input.settings-mcp-target') as HTMLInputElement).value).toEqual('https://example.test/mcp');
    }

    @Test('keybinds section lists effective bindings and resets in place')
    async keybindsSection() {
        (this.instance as any).globalKeymap = {
            effectiveBindings: (context: string) => context === 'global'
                ? { 'ctrl+p': 'commandPalette', 'ctrl+o': 'sessionList' }
                : {},
            reset: () => undefined,
            customBindings: {},
            customBindingsFor: () => ({})
        };
        await this.instance.openSettingsPage();
        await settle();
        const keybinds = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Keybinds') as HTMLElement;
        this.click(keybinds);
        await settle();
        expect(this.state.settingsCenterSection).toEqual('keybinds');
        const card = this.pageElement.querySelector('.settings-page-keybinds') as HTMLElement;
        expect(!!card).toEqual(true);
        const rows = Array.from(card.querySelectorAll('.settings-keybind')) as HTMLElement[];
        expect(rows.length).toBeGreaterThan(0);
        const keys = rows.map(row => (row.querySelector('.settings-keybind-key')?.textContent || '').trim());
        expect(keys).toContain('ctrl+p');
        const actions = rows.map(row => (row.querySelector('.settings-keybind-action')?.textContent || '').trim());
        expect(actions.every(action => action.length > 0)).toEqual(true);

        // Reset stays on the page through the card's confirmed action.
        const resetButton = this.pageElement.querySelector('.settings-keybinds-reset') as HTMLElement;
        expect(!!resetButton).toEqual(true);
        this.click(resetButton);
        await settle();
        this.click(this.pageElement.querySelector('.settings-keybinds-reset.is-confirming') as HTMLElement);
        await settle();
        expect(this.state.settingsPageOpen).toEqual(true);
        expect(!!this.pageElement.querySelector('.settings-page-keybinds')).toEqual(true);
    }

    @Test('keybinds section filters effective bindings with the settings search')
    async keybindsSearch() {
        (this.instance as any).globalKeymap = {
            effectiveBindings: (context: string) => context === 'global'
                ? { 'ctrl+p': 'commandPalette', 'ctrl+o': 'sessionList', 'ctrl+t': 'theme' }
                : {},
            reset: () => undefined,
            customBindings: {},
            customBindingsFor: () => ({})
        };
        await this.instance.openSettingsPage();
        await settle();
        const keybinds = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Keybinds') as HTMLElement;
        this.click(keybinds);
        await settle();
        const card = this.pageElement.querySelector('.settings-page-keybinds') as HTMLElement;
        expect(!!card).toEqual(true);
        const totalRows = card.querySelectorAll('.settings-keybind').length;
        expect(totalRows).toBeGreaterThan(3);
        const search = this.pageElement.querySelector('.settings-page-search .ui-field-input') as HTMLInputElement;
        search.value = 'theme';
        search.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        await settle();
        expect(this.state.settingsCenterQuery).toEqual('theme');
        expect(!!this.pageElement.querySelector('.settings-page-keybinds')).toEqual(true);
        expect(this.pageElement.querySelectorAll('.settings-keybind').length).toEqual(1);
        expect(this.pageElement.querySelector('.settings-keybind-key')?.textContent?.trim()).toEqual('ctrl+t');
        expect(this.pageElement.querySelector('.settings-page .ui-empty')).toEqual(null);
        search.value = '';
        search.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        await settle();
        expect(this.pageElement.querySelectorAll('.settings-keybind').length).toEqual(totalRows);
        expect(this.pageElement.querySelector('.settings-page-keybinds')).toBeTruthy();
    }

    @Test('keybindings can be rebound and unbound from the page')
    async keybindsEditing() {
        const bindings: Record<string, Record<string, string>> = {
            global: { 'ctrl+p': 'command-palette', 'ctrl+o': 'sessions' },
            composer: {}, list: {}, approval: {}, pager: {}
        };
        let persisted = 0;
        (this.instance as any).globalKeymap = {
            effectiveBindings: (context: string) => bindings[context] || {},
            set: (sequence: string, action: string, context: string) => {
                bindings[context] = { ...(bindings[context] || {}), [sequence]: action };
                return true;
            },
            unset: (sequence: string, context: string) => {
                if (!(bindings[context] || {})[sequence]) return false;
                bindings[context] = { ...(bindings[context] || {}) };
                delete bindings[context][sequence];
                return true;
            },
            resolve: (sequence: string, context: string) => (bindings[context] || {})[sequence],
            conflicts: () => [],
            reset: () => undefined,
            customBindings: {},
            customBindingsFor: () => ({})
        };
        (this.instance as any).persistGlobalKeymap = async () => { persisted += 1; };
        await this.instance.openSettingsPage();
        await settle();
        const keybinds = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Keybinds') as HTMLElement;
        this.click(keybinds);
        await settle();

        const findRow = (key: string): HTMLElement | undefined => (Array.from(
            this.pageElement.querySelectorAll('.settings-keybind')
        ) as HTMLElement[]).find(row => (row.querySelector('.settings-keybind-key')?.textContent || '').trim() === key);

        // Change: capture the next key, replace the old sequence and persist once.
        this.click(findRow('ctrl+p')!.querySelector('.settings-keybind-controls .ui-button') as Element);
        await settle();
        expect((this.pageElement.querySelector('.settings-keybind-recording')?.textContent || '')).toContain('Press a key');
        expect(this.state.settingsKeybindCaptureAction?.({ key: 'k', ctrlKey: true })).toEqual(true);
        await settle();
        expect(bindings.global['ctrl+k']).toEqual('command-palette');
        expect(bindings.global['ctrl+p']).toEqual(undefined);
        expect(persisted).toEqual(1);
        expect(!!findRow('ctrl+k')).toEqual(true);
        expect(findRow('ctrl+p')).toEqual(undefined);
        expect(this.pageElement.querySelector('.settings-keybind-recording')).toEqual(null);

        // Unbind removes the sequence from the context and persists.
        this.click(findRow('ctrl+k')!.querySelectorAll('.settings-keybind-controls .ui-button')[1] as Element);
        await settle();
        expect(bindings.global['ctrl+k']).toEqual(undefined);
        expect(persisted).toEqual(2);
        expect(findRow('ctrl+k')).toEqual(undefined);

        // Esc cancels the capture without closing the page or rebinding.
        this.click(findRow('ctrl+o')!.querySelector('.settings-keybind-controls .ui-button') as Element);
        await settle();
        expect(this.state.settingsKeybindCaptureAction?.({ key: 'Escape' })).toEqual(true);
        await settle();
        expect(this.state.settingsPageOpen).toEqual(true);
        expect(bindings.global['ctrl+o']).toEqual('sessions');
        expect(persisted).toEqual(2);
        expect(!!findRow('ctrl+o')).toEqual(true);
    }

    @Test('permissions section renders with a workspace even when no trust resolver is installed')
    async permissionsWithoutTrustResolver() {
        // The browser console app resolves runtime services over RPC and has
        // no in-process trust resolver; a non-empty workspace used to make the
        // missing-token sentinel leak into the row value and abort the switch.
        this.state.workspace = '/work';
        await this.instance.openSettingsPage();
        await settle();
        const permissions = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Permissions') as HTMLElement;
        this.click(permissions);
        await settle();
        expect(this.state.settingsCenterSection).toEqual('permissions');
        const trustRow = this.pageElement.querySelector('[data-settings-row="workspaceTrust"]') as HTMLElement;
        expect(!!trustRow).toEqual(true);
        expect((trustRow.textContent || '').toLowerCase()).toContain('unknown');
        const level = this.pageElement.querySelector('[data-settings-row="securityLevel"] select.settings-page-select') as HTMLSelectElement;
        expect(!!level).toEqual(true);
    }

    @Test('the permissions card reads and grants workspace trust through the gateway')
    async workspaceTrustCard() {
        let trusted = false;
        let grants = 0;
        this.instance.appRpc = { request: async () => ({ trusted }) };
        this.instance.readSettingsWorkspaceTrust = async () => trusted;
        this.instance.trustSettingsWorkspace = async () => {
            grants += 1;
            trusted = true;
            return true;
        };
        this.instance.untrustSettingsWorkspace = async () => {
            trusted = false;
            return true;
        };
        this.state.workspace = '/work/project';
        await this.instance.openSettingsPage();
        await settle();
        const permissions = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Permissions') as HTMLElement;
        this.click(permissions);
        await settle();

        const card = this.pageElement.querySelector('.settings-page-trust') as HTMLElement;
        expect(!!card).toEqual(true);
        expect((card.querySelector('.settings-trust-state')?.textContent || '').trim()).toEqual('untrusted');
        expect((card.textContent || '')).toContain('/work/project');

        // Two clicks: the first arms the danger confirm, the second grants and
        // refreshes both the card and the permissions row without leaving the page.
        const button = card.querySelector('.settings-trust-action') as HTMLElement;
        expect(!!button).toEqual(true);
        this.click(button);
        await settle();
        expect(grants).toEqual(0);
        expect(button.classList.contains('is-confirming')).toEqual(true);
        // The reactive re-render replaces the node, so re-query it.
        this.click(this.pageElement.querySelector('.settings-trust-action') as HTMLElement);
        await settle();
        expect(grants).toEqual(1);
        expect(this.state.settingsWorkspaceTrusted).toEqual(true);
        expect((this.pageElement.querySelector('.settings-trust-state')?.textContent || '').trim()).toEqual('trusted');
        const trustRow = this.pageElement.querySelector('[data-settings-row="workspaceTrust"]') as HTMLElement;
        expect((trustRow.textContent || '').toLowerCase()).toContain('trusted');
        const revoke = this.pageElement.querySelector('.settings-trust-untrust') as HTMLElement;
        expect(!!revoke).toEqual(true);
        this.click(revoke);
        await settle();
        this.click(this.pageElement.querySelector('.settings-trust-untrust.is-confirming') as HTMLElement);
        await settle();
        expect(this.state.settingsWorkspaceTrusted).toEqual(false);
        expect((this.pageElement.querySelector('.settings-trust-state')?.textContent || '').trim()).toEqual('untrusted');
        expect((this.pageElement.querySelector('[data-settings-row="workspaceTrust"]')?.textContent || '').toLowerCase()).toContain('untrusted');
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('data section shows the resolved runtime config inline and follows changes')
    async rendersRuntimeDiagnostics() {
        this.instance.options.model = {
            provider: 'deepseek',
            model: 'deepseek-v4-flash',
            defaultProfile: 'fast',
            profiles: { fast: {}, strong: {} }
        };
        this.instance.options.ui = {
            ...(this.instance.options.ui || {}),
            title: 'tsdi-agent',
            statusline: ['model', 'workspace'],
            memoryInjection: true,
            personality: 'concise'
        };
        this.state.setWorkspace('/work/demo');
        await this.instance.openSettingsPage();
        await settle();
        const pickSection = (label: string): HTMLElement => Array.from(
            this.pageElement.querySelectorAll('.settings-page-sections .ui-button')
        ).find(button => buttonLabelText(button) === label) as HTMLElement;
        expect(this.pageElement.querySelector('[data-settings-diagnostics]')).toBeFalsy();

        this.click(pickSection('Data & tooling'));
        await settle();
        const card = this.pageElement.querySelector('[data-settings-diagnostics]') as HTMLElement;
        expect(!!card).toEqual(true);
        const row = (key: string): string => (card.querySelector(`[data-diagnostic-key="${key}"]`)?.textContent || '');
        expect(card.textContent || '').toContain('Resolved runtime config');
        expect(row('model')).toContain('Model');
        expect(row('model')).toContain('deepseek / deepseek-v4-flash');
        expect(row('profile')).toContain('fast (available: fast, strong)');
        expect(row('ui.title')).toContain('tsdi-agent');
        expect(row('ui.statusline')).toContain('model, workspace');
        expect(row('ui.memoryInjection')).toContain('on');
        expect(row('ui.personality')).toContain('concise');
        expect(row('ui.planNudges')).toContain('on');
        expect(row('experimental')).toContain('none');
        expect(row('session')).toContain('/work/demo');
        expect(row('session')).toContain(String(this.state.sessionId));

        // Changing the resolved options and returning to the section rebuilds
        // the rows, so the card never shows a stale configuration.
        this.instance.options.ui.title = 'renamed-console';
        this.instance.options.ui.memoryInjection = false;
        this.click(pickSection('General'));
        await settle();
        expect(this.pageElement.querySelector('[data-settings-diagnostics]')).toBeFalsy();
        this.click(pickSection('Data & tooling'));
        await settle();
        const refreshed = this.pageElement.querySelector('[data-settings-diagnostics]') as HTMLElement;
        expect(refreshed.querySelector('[data-diagnostic-key="ui.title"]')?.textContent || '').toContain('renamed-console');
        expect(refreshed.querySelector('[data-diagnostic-key="ui.memoryInjection"]')?.textContent || '').toContain('off');

        // The same projection ignores options not relevant to the card and the
        // card hides while a search query is active.
        const search = this.pageElement.querySelector('.settings-page-search .ui-field-input') as HTMLInputElement;
        search.value = 'theme';
        search.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        await settle();
        expect(this.pageElement.querySelector('[data-settings-diagnostics]')).toBeFalsy();
        this.state.settingsPageQueryAction?.('');
        await settle();
        expect(this.pageElement.querySelector('[data-settings-diagnostics]')).toBeTruthy();
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('data section toggles per-toolset schema compaction and persists it')
    async togglesToolsetCompaction() {
        const deferred = [
            { name: 'web_search', toolset: 'web', description: 'Search', inputSchema: { type: 'object' }, activation: { kind: 'deferred', scope: 'session' } },
            { name: 'read_file', toolset: 'filesystem', description: 'Read', inputSchema: { type: 'object' }, activation: { kind: 'deferred', scope: 'session' } },
            { name: 'shell', toolset: 'terminal', description: 'Shell', inputSchema: { type: 'object' }, activation: { kind: 'always', scope: 'global' } }
        ];
        const toolRegistry = {
            getToolDefinitions: () => deferred,
            isToolActive: async () => false,
            getCallableToolSchemaBudget: () => ({ total: 3, count: 3, compacted: 1, chars: 100, estimatedTokens: 25 })
        };
        (this.instance as any).toolRegistry = toolRegistry;
        const state = this.state;
        state.setTools(deferred.map(item => this.instance.state.toToolItem(item, item.activation.kind === 'always')));
        const originalList = Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'));
        expect(originalList.length).toBeGreaterThan(0);
        await this.instance.openSettingsPage();
        await settle();
        this.click(Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Data & tooling') as HTMLElement);
        await settle();

        const card = (): HTMLElement => this.pageElement.querySelector('[data-settings-tool-compaction]') as HTMLElement;
        expect(!!card()).toEqual(true);
        const rows = (): HTMLElement[] => Array.from(card().querySelectorAll('.settings-tool-compaction-row')) as HTMLElement[];
        const toolRows = (): HTMLElement[] => Array.from(card().querySelectorAll('.settings-tool-compaction-tool-row')) as HTMLElement[];
        expect(rows().map(row => row.querySelector('.settings-integration-name')?.textContent || '')).toEqual(['filesystem', 'web']);
        expect(rows()[0].textContent || '').toContain('native');
        expect(rows()[1].textContent || '').toContain('native');
        expect(toolRows().map(row => row.querySelector('.settings-integration-name')?.textContent || '')).toEqual(['read_file', 'web_search']);
        expect(toolRows()[1].textContent || '').toContain('native');

        // Toggling the web row updates runtime options, persists and re-renders.
        this.click(rows()[1].querySelector('.ui-switch') as Element);
        await settle();
        expect(this.instance.options.tools?.compactToolsets).toEqual(['web']);
        expect(this.saved.some(patch => Array.isArray(patch.compactToolsets) && patch.compactToolsets.includes('web'))).toEqual(true);
        await this.instance.openSettingsPage();
        await settle();
        this.click(Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Data & tooling') as HTMLElement);
        await settle();
        expect(rows()[1].textContent || '').toContain('compact');
        expect(rows()[0].textContent || '').toContain('native');
        // An individual tool inside the compacted toolset is controlled by the toolset switch.
        expect(toolRows()[1].textContent || '').toContain('compact');
        expect(toolRows()[1].querySelector('.ui-switch')?.getAttribute('aria-disabled')).toEqual('true');
        // The refreshed tool budget reflects the newly compacted toolset.
        expect(this.state.toolSchemaReport?.compacted).toEqual(1);

        // Toggling it back clears the persisted list and unlocks per-tool switches.
        this.click(rows()[1].querySelector('.ui-switch') as Element);
        await settle();
        expect(this.instance.options.tools?.compactToolsets).toEqual([]);
        const persisted = this.saved.filter(patch => !Array.isArray(patch.compactToolsets) || patch.compactToolsets.length === 0);
        expect(persisted.length).toBeGreaterThan(0);
        this.click(toolRows()[1].querySelector('.ui-switch') as Element);
        await settle();
        expect(this.instance.options.tools?.compactTools).toEqual(['web_search']);
        expect(this.saved.some(patch => Array.isArray(patch.compactTools) && patch.compactTools.includes('web_search'))).toEqual(true);
        expect(toolRows()[1].textContent || '').toContain('compact');
        expect(toolRows()[0].textContent || '').toContain('native');
        this.click(toolRows()[1].querySelector('.ui-switch') as Element);
        await settle();
        expect(this.instance.options.tools?.compactTools).toEqual([]);
        expect(this.saved.some(patch => Array.isArray(patch.compactTools) && patch.compactTools.length === 0)).toEqual(true);
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('data section shows health checks and turn diagnostics and refreshes them')
    async refreshesDataHealthAndTurnDiagnostics() {
        let aggregate: any = {
            totalTurns: 12,
            emptyResponseRate: 8.3,
            repeatedQuestionRate: 16.7,
            clarificationRate: 0,
            compactionCount: 3,
            totalTokenSavings: 25000
        };
        const calls: string[] = [];
        (this.instance as any).appRpc = {
            request: async (method: string) => {
                calls.push(method);
                if (method === 'app.state') {
                    return { execution: { running: false, pending: 2 } };
                }
                return undefined;
            }
        };
        (this.instance.sessionService as any).getTurnDiagnosticsStats = async () => aggregate;
        await this.instance.openSettingsPage();
        await settle();
        this.click(Array.from(this.pageElement.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Data & tooling') as HTMLElement);
        await settle();

        const card = (): HTMLElement => this.pageElement.querySelector('[data-settings-diagnostics]') as HTMLElement;
        expect(calls).toContain('app.state');
        const health = card().querySelector('[data-diagnostics-health]') as HTMLElement;
        expect(!!health).toEqual(true);
        expect(health.textContent || '').toContain('Gateway');
        expect(health.textContent || '').toContain('Execution');
        expect(health.textContent || '').toContain('MCP');
        expect(health.textContent || '').toContain('LSP');
        const turns = card().querySelector('[data-diagnostics-turns]') as HTMLElement;
        expect(!!turns).toEqual(true);
        expect(turns.textContent || '').toContain('12 turns');
        expect(turns.textContent || '').toContain('3 compact');

        aggregate = {
            totalTurns: 20,
            emptyResponseRate: 0,
            repeatedQuestionRate: 0,
            clarificationRate: 0,
            compactionCount: 5,
            totalTokenSavings: 42000
        };
        this.click(card().querySelector('.settings-diagnostics-refresh') as Element);
        await settle();
        const refreshed = card().querySelector('[data-diagnostics-turns]') as HTMLElement;
        expect(refreshed.textContent || '').toContain('20 turns');
        expect(refreshed.textContent || '').toContain('5 compact');
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('page hides legacy action rows covered by cards and resets keybinds in place')
    async hidesLegacyRowsAndResetsKeybinds() {
        const pickSection = (label: string): HTMLElement => Array.from(
            this.pageElement.querySelectorAll('.settings-page-sections .ui-button')
        ).find(button => buttonLabelText(button) === label) as HTMLElement;
        await this.instance.openSettingsPage();
        await settle();
        expect(this.pageElement.querySelector('[data-settings-row="thinking"]')).toBeTruthy();

        this.click(pickSection('Permissions'));
        await settle();
        for (const id of ['approvalRules', 'sessionApprovalRules']) {
            expect(this.pageElement.querySelector(`[data-settings-row="${id}"]`)).toBeFalsy();
        }
        expect(this.pageElement.querySelector('[data-settings-approval]')).toBeTruthy();

        this.click(pickSection('Hooks'));
        await settle();
        for (const id of ['plugins', 'skills', 'hooks', 'mcp']) {
            expect(this.pageElement.querySelector(`[data-settings-row="${id}"]`)).toBeFalsy();
        }
        expect(this.pageElement.querySelector('[data-integration-group="hooks"]')).toBeTruthy();

        this.click(pickSection('Data & tooling'));
        await settle();
        for (const id of ['debugConfig', 'diagnostics', 'restart']) {
            expect(this.pageElement.querySelector(`[data-settings-row="${id}"]`)).toBeFalsy();
        }
        expect(this.pageElement.querySelector('[data-settings-diagnostics]')).toBeTruthy();

        // Keybinds card replaces the three terminal-only keybind rows and gains
        // a confirmed reset action that refreshes the effective list.
        const resetCalls: any[] = [];
        let bindings: Record<string, string> = { 'ctrl+p': 'commandPalette' };
        (this.instance as any).globalKeymap = {
            effectiveBindings: (context: string) => context === 'global' ? { ...bindings } : {},
            reset: (scope?: string) => {
                resetCalls.push(scope);
                bindings = { 'ctrl+p': 'commandPalette' };
            },
            customBindings: {},
            customBindingsFor: () => ({})
        };
        const notices: string[] = [];
        this.instance.notify = (message: string) => { notices.push(message); };
        this.click(pickSection('Keybinds'));
        await settle();
        for (const id of ['keybindsOpen', 'keybindsList', 'keybindsReset']) {
            expect(this.pageElement.querySelector(`[data-settings-row="${id}"]`)).toBeFalsy();
        }
        const reset = this.pageElement.querySelector('.settings-keybinds-reset') as HTMLElement;
        expect(!!reset).toEqual(true);
        this.click(reset);
        await settle();
        expect(resetCalls).toEqual([]);
        const armed = this.pageElement.querySelector('.settings-keybinds-reset.is-confirming') as HTMLElement;
        expect(!!armed).toEqual(true);
        this.click(armed);
        await settle();
        expect(resetCalls).toEqual([undefined]);
        expect(notices.some(message => /reset|默认/i.test(message))).toEqual(true);
        expect(this.state.settingsPageOpen).toEqual(true);
    }

    @Test('the page shell follows a language switch (sections, search, footer)')
    async localizedChrome() {
        await this.instance.openSettingsPage();
        await settle();
        const before = this.pageElement.querySelector('[data-settings-page]') as HTMLElement;
        expect(before.querySelector('.settings-page-sections')?.textContent || '').toContain('General');
        const select = before.querySelector('[data-settings-row="language"] select.settings-page-select') as HTMLSelectElement;
        select.value = 'zh-CN';
        select.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
        const after = this.pageElement.querySelector('[data-settings-page]') as HTMLElement;
        const sections = after.querySelector('.settings-page-sections')?.textContent || '';
        expect(sections).toContain('常规');
        expect(sections).not.toContain('Data & tooling');
        const search = after.querySelector('.settings-page-search input, .settings-page-search .ui-field-input') as HTMLInputElement;
        expect(search.getAttribute('placeholder')).toEqual('搜索设置');
        const foot = after.querySelector('.settings-page-foot')?.textContent || '';
        expect(foot).toContain('设置即时保存');
        // Switch back so later assertions/tests see the default locale.
        const language = after.querySelector('[data-settings-row="language"] select.settings-page-select') as HTMLSelectElement;
        language.value = 'en';
        language.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
        await settle();
    }

    @Test('search filters the schema and section buttons switch sections')
    async searchesAndSwitchesSections() {
        await this.instance.openSettingsPage();
        await settle();
        const page = this.pageElement.querySelector('[data-settings-page]') as HTMLElement;
        const input = page.querySelector('.settings-page-search .ui-field-input') as HTMLInputElement;
        input.value = 'permission';
        input.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
        await settle();
        expect(this.state.settingsCenterQuery).toEqual('permission');
        const ids = (this.state.settingsCenterRows || []).map((row: any) => row.id);
        expect(ids).toContain('permissionsInspect');
        expect(ids).not.toContain('thinking');

        const permissions = Array.from(page.querySelectorAll('.settings-page-sections .ui-button'))
            .find(button => buttonLabelText(button) === 'Permissions') as HTMLElement;
        this.click(permissions);
        await settle();
        expect(this.state.settingsCenterSection).toEqual('permissions');
        expect((this.state.settingsCenterRows || []).some((row: any) => row.section === 'permissions')).toEqual(true);
    }

    @Test('the close affordance dismisses the page and reopening restores it')
    async closesAndReopens() {
        await this.instance.openSettingsPage();
        await settle();
        this.click(this.pageElement.querySelector('.settings-page-close') as Element);
        await settle();
        expect(this.state.settingsPageOpen).toEqual(false);
        const closed = this.pageElement.querySelector('[data-settings-page]') as HTMLElement;
        expect(closed.hasAttribute('hidden')).toEqual(true);
        await this.instance.openSettingsPage();
        await settle();
        const reopened = this.pageElement.querySelector('[data-settings-page]') as HTMLElement;
        expect(reopened.hasAttribute('hidden')).toEqual(false);
        // Esc is the keyboard close affordance.
        reopened.dispatchEvent(new this.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await settle();
        expect(this.state.settingsPageOpen).toEqual(false);
    }

    @Test('the page mounts inside the themed console root and toggles is-hidden')
    async mountsInsideConsoleRoot() {
        const fs = require('fs');
        const path = require('path');
        const styles = this.dom.window.document.createElement('style');
        styles.textContent = fs.readFileSync(path.join(__dirname, '../web/console.css'), 'utf8');
        this.dom.window.document.head.appendChild(styles);
        const host = this.dom.window.document.createElement('div');
        host.id = 'agent-console';
        host.className = 'agent-console';
        host.setAttribute('data-theme', 'dark');
        this.dom.window.document.body.appendChild(host);
        const extra = await mountAgentWebSettingsPage({
            document: this.dom.window.document,
            state: this.ctx.get(AgentConsoleSessionState),
            mount: host
        });
        try {
            expect(host.contains(extra.element)).toEqual(true);
            const page = extra.element.querySelector('[data-settings-page]') as HTMLElement;
            // The console skin hides the page through `.is-hidden`; matching
            // that contract needs the page inside the themed subtree.
            expect(page.hasAttribute('hidden')).toEqual(true);
            expect(page.classList.contains('is-hidden')).toEqual(true);
            expect(this.dom.window.getComputedStyle(page).display).toEqual('none');
            await this.instance.openSettingsPage();
            await settle();
            expect(page.hasAttribute('hidden')).toEqual(false);
            expect(page.classList.contains('is-hidden')).toEqual(false);
            // The shell is a routed page block below the shell chrome, not a
            // viewport modal that hides the header.
            expect(this.dom.window.getComputedStyle(page).position).toEqual('absolute');
            const shell = page.querySelector('.settings-page-shell') as HTMLElement;
            expect(!!shell).toEqual(true);
            expect(this.dom.window.getComputedStyle(shell).display).toEqual('flex');
            this.click(extra.element.querySelector('.settings-page-close') as Element);
            await settle();
            expect(page.hasAttribute('hidden')).toEqual(true);
        } finally {
            await extra.dispose();
            host.remove();
            styles.remove();
        }
    }
}
