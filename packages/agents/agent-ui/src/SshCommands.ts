import { formatUiNotice, type UiTranslator } from './agent-ui.i18n';

export interface SshTerminalSurface {
    getTerminalSize?(): { cols?: number; rows: number };
    writeRawTerminalData?(data: string): void;
    resetTerminalRenderState?(): void;
}

export interface SshState {
    sshShell: { hostId: string } | null;
    readonly isSshShellActive: boolean;
}

export interface SshHost {
    translator?: UiTranslator | null;
    state: SshState;
    sshManager?: any;
    sshShell: any;
    surface?: SshTerminalSurface | null;
    notify(message: string, duration?: number): void;
    /** Titled read-only dialog for multi-line listings. */
    openDialog?(title: string, lines: string[]): void;
}

interface SshShellStreamLike {
    on(event: string, listener: (chunk: Uint8Array | string) => void): void;
    stderr?: { on(event: string, listener: (chunk: Uint8Array | string) => void): void } | null;
}

interface SshShellSessionLike {
    stream: SshShellStreamLike;
    close(): Promise<void> | void;
}

interface SshClientLike {
    shell(options: { term: string; cols: number; rows: number }): Promise<SshShellSessionLike>;
}

export function listSshHosts(
    sshManager: any,
    notify: (message: string) => void,
    translator?: UiTranslator | null,
    openDialog?: (title: string, lines: string[]) => void
): void {
    if (!sshManager) {
        notify(formatUiNotice(translator, 'sshNotConfigured'));
        return;
    }
    const infos = sshManager.list();
    if (!infos.length) {
        notify(formatUiNotice(translator, 'sshNoHosts'));
        return;
    }
    const lines = infos.map((info: any) =>
        `${info.id} · ${info.username}@${info.host}:${info.port} · ${info.connected ? formatUiNotice(translator, 'sshHostConnected') : formatUiNotice(translator, 'sshHostDisconnected')}`
    );
    if (openDialog) {
        openDialog(formatUiNotice(translator, 'sshHostsTitle'), lines);
        return;
    }
    notify(lines.join('\n'));
}

export async function connectSshHost(sshManager: any, notify: (message: string) => void, id: string | undefined, translator?: UiTranslator | null): Promise<void> {
    if (!id) {
        notify(formatUiNotice(translator, 'sshConnectUsage'));
        return;
    }
    if (!sshManager) {
        notify(formatUiNotice(translator, 'sshNotConfigured'));
        return;
    }
    if (!sshManager.hasHost(id)) {
        notify(formatUiNotice(translator, 'sshHostNotConfigured', { id }));
        return;
    }
    try {
        const client = await sshManager.connect(id);
        notify(formatUiNotice(translator, 'sshConnected', { hostId: client.hostId }));
    } catch (error) {
        notify(formatUiNotice(translator, 'sshConnectFailed', { error: error instanceof Error ? error.message : String(error) }));
    }
}

export async function forwardSshTunnel(sshManager: any, notify: (message: string) => void, tokens: string[], translator?: UiTranslator | null): Promise<void> {
    const id = tokens[0];
    const destAddr = tokens[1];
    const destPort = Number(tokens[2]);
    if (!id || !destAddr || !Number.isInteger(destPort) || destPort < 1 || destPort > 65535) {
        notify(formatUiNotice(translator, 'sshForwardUsage'));
        return;
    }
    if (!sshManager) {
        notify(formatUiNotice(translator, 'sshNotConfigured'));
        return;
    }
    const srcAddr = tokens[3] || '127.0.0.1';
    const srcPort = tokens[4] == null ? 0 : Number(tokens[4]);
    if (!Number.isInteger(srcPort) || srcPort < 0 || srcPort > 65535) {
        notify(formatUiNotice(translator, 'sshInvalidSrcPort'));
        return;
    }
    let client: any;
    try {
        client = await sshManager.connect(id);
    } catch (error) {
        notify(formatUiNotice(translator, 'sshConnectFailed', { error: error instanceof Error ? error.message : String(error) }));
        return;
    }
    try {
        const channel = await client.forwardOut(srcAddr, srcPort, destAddr, destPort);
        channel.close();
        notify(formatUiNotice(translator, 'sshTunnelEstablished', { srcAddr, srcPort, destAddr, destPort, hostId: client.hostId }));
    } catch (error) {
        notify(formatUiNotice(translator, 'sshForwardFailed', { error: error instanceof Error ? error.message : String(error) }));
    }
}

export async function runSshCommand(host: SshHost, args: string): Promise<void> {
    const tokens = String(args || '').trim().split(/\s+/).filter(Boolean);
    const action = (tokens[0] || 'list').toLowerCase();
    if (action === 'help' || action === '?') {
        host.notify(formatUiNotice(host.translator, 'sshUsage'));
        return;
    }
    if (action === 'list' || action === 'ls') {
        listSshHosts(host.sshManager, (message: string) => host.notify(message), host.translator,
            host.openDialog && ((title, lines) => host.openDialog!(title, lines)));
        return;
    }
    if (action === 'connect') {
        await connectSshHost(host.sshManager, (message: string) => host.notify(message), tokens[1], host.translator);
        return;
    }
    if (action === 'disconnect') {
        await disconnectSshHost(host, tokens[1]);
        return;
    }
    if (action === 'shell') {
        await startSshShell(host, tokens[1]);
        return;
    }
    if (action === 'forward') {
        await forwardSshTunnel(host.sshManager, (message: string) => host.notify(message), tokens.slice(1), host.translator);
        return;
    }
    host.notify(formatUiNotice(host.translator, 'unknownSshCommand'));
}

export async function disconnectSshHost(host: SshHost, id: string | undefined): Promise<void> {
    if (!id) {
        host.notify(formatUiNotice(host.translator, 'sshDisconnectUsage'));
        return;
    }
    if (!host.sshManager) {
        host.notify(formatUiNotice(host.translator, 'sshNotConfigured'));
        return;
    }
    const disconnected = await host.sshManager.disconnect(id);
    host.notify(disconnected
        ? formatUiNotice(host.translator, 'sshDisconnected', { id: id })
        : formatUiNotice(host.translator, 'sshHostNotConnected', { id: id }));
}

export async function startSshShell(host: SshHost, id: string | undefined): Promise<void> {
    if (!id) {
        host.notify(formatUiNotice(host.translator, 'sshShellUsage'));
        return;
    }
    if (!host.sshManager) {
        host.notify(formatUiNotice(host.translator, 'sshNotConfigured'));
        return;
    }
    if (!host.sshManager.hasHost(id)) {
        host.notify(formatUiNotice(host.translator, 'sshHostNotConfigured', { id: id }));
        return;
    }
    if (host.state.isSshShellActive) {
        host.notify(formatUiNotice(host.translator, 'alreadySshShell', { hostId: host.state.sshShell?.hostId }));
        return;
    }
    let client: SshClientLike;
    try {
        client = await host.sshManager.connect(id);
    } catch (error) {
        host.notify(formatUiNotice(host.translator, 'sshConnectFailed', { error: error instanceof Error ? error.message : String(error) }));
        return;
    }
    const size = host.surface?.getTerminalSize?.() ?? { cols: 80, rows: 24 };
    let shell: SshShellSessionLike;
    try {
        shell = await client.shell({ term: 'xterm-256color', cols: size.cols ?? 80, rows: size.rows });
    } catch (error) {
        host.notify(formatUiNotice(host.translator, 'sshShellFailed', { error: error instanceof Error ? error.message : String(error) }));
        return;
    }
    host.sshShell = shell;
    host.state.sshShell = { hostId: id };
    shell.stream.on('data', (chunk: Uint8Array | string) => {
        host.surface?.writeRawTerminalData?.(String(chunk));
    });
    shell.stream.stderr?.on('data', (chunk: Uint8Array | string) => {
        host.surface?.writeRawTerminalData?.(String(chunk));
    });
    const onEnd = () => {
        if (host.state.isSshShellActive && host.sshShell === shell) {
            void detachSshShell(host, 'closed');
        }
    };
    shell.stream.on('close', onEnd);
    shell.stream.on('error', onEnd);
    host.notify(formatUiNotice(host.translator, 'sshShellStarted', { id: id }));
}

export async function detachSshShell(host: SshHost, reason: 'detached' | 'closed'): Promise<void> {
    const hostId = host.state.sshShell?.hostId || '';
    const shell = host.sshShell;
    host.sshShell = null;
    host.state.sshShell = null;
    if (shell) {
        try {
            await shell.close();
        } catch {
            void 0;
        }
    }
    host.surface?.resetTerminalRenderState?.();
    if (hostId) {
        host.notify(reason === 'detached'
            ? formatUiNotice(host.translator, 'sshShellDetached', { hostId: hostId })
            : formatUiNotice(host.translator, 'sshShellClosed', { hostId: hostId }));
    }
}
