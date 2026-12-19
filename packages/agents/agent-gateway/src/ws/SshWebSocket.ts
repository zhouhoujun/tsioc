import * as http from 'http';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { Buffer } from 'buffer';
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import { Inject, Injectable, Optional } from '@tsdi/ioc';
import { AGENT_OPTIONS, SessionStore, type AgentOptions } from '@tsdi/agent';
import { GATEWAY_CONFIG } from '../tokens';
import { GatewayConfig, defaultGatewayConfig } from '../contracts/GatewayConfig';
import { GatewayRoute, RouteHandler } from '../contracts/GatewayRoute';
import { getRequestPrincipalId } from '../auth/AuthMiddleware';
import { SessionOwnerStore } from '../auth/SessionOwnerStore';
import { collectWorkspaceRoots, matchWorkspaceRoot } from '../app-rpc/workspace-roots';

const MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_WS_MESSAGE_BYTES = 64 * 1024;
const MAX_WS_BUFFER_BYTES = 1024 * 1024;

type DuplexSocket = NodeJS.ReadWriteStream & {
    end(): void;
    write(buffer: Buffer): boolean;
    on(event: string, listener: (...args: any[]) => void): any;
    once?(event: string, listener: (...args: any[]) => void): any;
};

interface FrameResult {
    opcode: number;
    payload: Buffer;
    totalLength: number;
}

interface ActiveShell {
    child: ChildProcessWithoutNullStreams;
    finish(code?: number | null, error?: string): void;
}

/**
 * Web SSH service — `/ws/ssh`.
 *
 * Bridges an xterm.js terminal over WebSocket to an interactive shell rooted
 * at the validated default project workspace (or the requested session's
 * workspace). The gateway owns the PTY bridge and permissions; the browser
 * only sends terminal input and resize messages.
 */
@Injectable()
export class SshWebSocket {
    constructor(
        @Optional() @Inject(GATEWAY_CONFIG) private config: GatewayConfig = defaultGatewayConfig,
        @Optional() @Inject(AGENT_OPTIONS) private agentOptions?: AgentOptions | null,
        @Optional() @Inject(SessionOwnerStore) private owners?: SessionOwnerStore | null,
        @Optional() @Inject(SessionStore) private sessions?: SessionStore | null
    ) {
    }

    getRoutes(): GatewayRoute[] {
        const handler: RouteHandler = async (req, res) => {
            await this.handleUpgradeRequest(req, res);
        };
        return [
            { method: 'GET', path: '/ws/ssh', handler }
        ];
    }

    private async handleUpgradeRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
        const url = new URL(req.url ?? '/ws/ssh', `http://${req.headers.host ?? 'localhost'}`);
        const workspace = await this.resolveWorkspace(req, url, res);
        if (!workspace) {
            return;
        }
        const cols = clampDimension(url.searchParams.get('cols'), 80, 20, 400);
        const rows = clampDimension(url.searchParams.get('rows'), 24, 5, 200);
        const socket = await this.upgrade(req, res);
        if (!socket) {
            return;
        }
        this.attachShell(socket, workspace, cols, rows);
    }

    private defaultWorkspace(): string {
        const fromConfig = String(this.config?.workspace || '').trim();
        const options = this.agentOptions as Record<string, any> | null | undefined;
        const fromOptions = String(options?.workspace || options?.ui?.console?.workspace || '').trim();
        return path.resolve(fromConfig || fromOptions || process.cwd());
    }

    private allowedRoots(): string[] {
        const configured = [
            ...(this.config?.workspaceRoots || []),
            ...(((this.agentOptions as Record<string, any> | null | undefined)?.workspaceRoots) || [])
        ].map(value => String(value || '').trim()).filter(Boolean);
        return collectWorkspaceRoots(this.defaultWorkspace(), configured);
    }

    private async resolveWorkspace(req: http.IncomingMessage, url: URL, res: http.ServerResponse): Promise<string | null> {
        const sessionId = String(url.searchParams.get('sessionId') || '').trim();
        const requested = String(url.searchParams.get('workspace') || '').trim();
        const principalId = getRequestPrincipalId(req);
        let target = '';
        if (sessionId) {
            if (this.owners) {
                try {
                    await this.owners.authorize(sessionId, principalId);
                } catch (error) {
                    const message = error instanceof Error ? error.message : String(error);
                    this.reject(res, message.includes('not found') ? 404 : 403, message.includes('not found') ? 'session not found' : 'forbidden');
                    return null;
                }
            }
            if (this.sessions) {
                try {
                    const state = await this.sessions.get(sessionId);
                    target = String((state as any)?.workspace || '').trim();
                } catch {
                    // A session without a persisted workspace falls back to the default project directory.
                }
            }
        }
        if (!target && requested) {
            target = requested;
        }
        if (!target) {
            target = this.defaultWorkspace();
        }
        const normalized = path.resolve(target);
        const roots = this.allowedRoots();
        if (!matchWorkspaceRoot(normalized, roots)) {
            this.reject(res, 403, `workspace is not allowed: ${normalized}`);
            return null;
        }
        let realTarget: string;
        try {
            realTarget = await fs.promises.realpath(normalized);
            const stats = await fs.promises.stat(realTarget);
            if (!stats.isDirectory()) {
                throw new Error('not a directory');
            }
        } catch {
            this.reject(res, 400, `workspace is not an accessible directory: ${normalized}`);
            return null;
        }
        const realRoots = await Promise.all(roots.map(root => fs.promises.realpath(root).catch(() => path.resolve(root))));
        if (!matchWorkspaceRoot(realTarget, realRoots)) {
            this.reject(res, 403, `workspace is not allowed: ${normalized}`);
            return null;
        }
        return realTarget;
    }

    private reject(res: http.ServerResponse, status: number, error: string): void {
        res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error }));
    }

    private attachShell(socket: DuplexSocket, workspace: string, cols: number, rows: number): void {
        let child: ChildProcessWithoutNullStreams;
        try {
            child = this.spawnShell(workspace, cols, rows);
        } catch (error) {
            this.writeJson(socket, { type: 'error', error: error instanceof Error ? error.message : String(error) });
            this.writeFrame(socket, 0x08, Buffer.alloc(0));
            socket.end();
            return;
        }
        let finished = false;
        let buffer = Buffer.alloc(0);
        const finish = (code?: number | null, error?: string) => {
            if (finished) return;
            finished = true;
            this.writeJson(socket, error ? { type: 'error', error } : { type: 'exit', code: code ?? 0 });
            this.writeFrame(socket, 0x08, Buffer.alloc(0));
            try { socket.end(); } catch { /* already closed */ }
            try {
                if (!child.killed) {
                    child.stdin?.end();
                    child.kill('SIGHUP');
                }
            } catch { /* best effort */ }
        };
        this.writeJson(socket, { type: 'ready', workspace, cols, rows });
        child.stdout.on('data', (chunk: Buffer) => {
            if (!finished) this.writeFrame(socket, 0x02, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        child.stderr.on('data', (chunk: Buffer) => {
            if (!finished) this.writeFrame(socket, 0x02, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        child.on('error', error => finish(null, error instanceof Error ? error.message : String(error)));
        child.on('close', code => finish(code));

        socket.on('data', (data: Buffer) => {
            if (finished) return;
            buffer = Buffer.concat([buffer, data] as Uint8Array[]);
            if (buffer.length > MAX_WS_BUFFER_BYTES) {
                finish(null, 'websocket buffer overflow');
                return;
            }
            buffer = this.processFrames(socket, buffer, input => {
                try { child.stdin.write(input); } catch { /* shell closed */ }
            }, (nextCols, nextRows) => {
                // The shell's initial PTY size is applied at spawn; keep the
                // latest value for future PTY implementations/fallbacks.
                cols = nextCols;
                rows = nextRows;
            }, () => finish());
        });
        const onClose = () => {
            if (!finished) {
                finished = true;
                try { child.stdin?.end(); child.kill('SIGHUP'); } catch { /* best effort */ }
            }
        };
        socket.on('close', onClose);
        socket.on('error', onClose);
    }

    private processFrames(
        socket: DuplexSocket,
        buffer: Buffer,
        onInput: (data: Buffer) => void,
        onResize: (cols: number, rows: number) => void,
        onClose: () => void
    ): Buffer {
        let remaining = buffer;
        while (true) {
            const result = this.parseFrame(remaining);
            if (!result) {
                return remaining;
            }
            remaining = remaining.subarray(result.totalLength);
            if (result.opcode === 0x08) {
                onClose();
                return Buffer.alloc(0);
            }
            if (result.opcode === 0x09) {
                this.writeFrame(socket, 0x0A, result.payload);
                continue;
            }
            if (result.opcode === 0x0A) continue;
            if (result.opcode === 0x02) {
                if (result.payload.length > MAX_WS_MESSAGE_BYTES) {
                    onClose();
                    return Buffer.alloc(0);
                }
                onInput(result.payload);
                continue;
            }
            if (result.opcode !== 0x01) continue;
            if (result.payload.length > MAX_WS_MESSAGE_BYTES) {
                onClose();
                return Buffer.alloc(0);
            }
            const text = result.payload.toString('utf8');
            try {
                const message = JSON.parse(text);
                if (message?.type === 'input' && typeof message.data === 'string') {
                    onInput(Buffer.from(message.data, 'utf8'));
                    continue;
                }
                if (message?.type === 'resize') {
                    onResize(
                        clampDimension(message.cols, 80, 20, 400),
                        clampDimension(message.rows, 24, 5, 200)
                    );
                    continue;
                }
            } catch {
                // Raw terminal text falls back to stdin.
            }
            onInput(result.payload);
        }
    }

    private spawnShell(workspace: string, cols: number, rows: number): ChildProcessWithoutNullStreams {
        const env = {
            ...process.env,
            TERM: 'xterm-256color',
            COLORTERM: 'truecolor',
            TERM_PROGRAM: 'tsdi-agent-web',
            COLUMNS: String(cols),
            LINES: String(rows),
            // Angular CLI's analytics/update prompt can block interactive bash
            // startup for seconds in shell profiles; disable it for Web SSH.
            NG_CLI_ANALYTICS: 'false'
        };
        if (process.platform === 'win32') {
            const shell = String(process.env.ComSpec || 'cmd.exe');
            return spawn(shell, [], { cwd: workspace, env, stdio: ['pipe', 'pipe', 'pipe'] });
        }
        const shell = String(process.env.SHELL || '/bin/bash').trim() || '/bin/bash';
        const scriptBin = ['/usr/bin/script', '/bin/script'].find(candidate => fs.existsSync(candidate));
        if (scriptBin) {
            const command = `stty rows ${rows} cols ${cols} 2>/dev/null; exec ${quoteShell(shell)} -l`;
            return spawn(scriptBin, ['-q', '-e', '-f', '-c', command, '/dev/null'], {
                cwd: workspace,
                env,
                stdio: ['pipe', 'pipe', 'pipe']
            });
        }
        return spawn(shell, ['-l'], { cwd: workspace, env, stdio: ['pipe', 'pipe', 'pipe'] });
    }

    private writeJson(socket: DuplexSocket, payload: any): void {
        this.writeFrame(socket, 0x01, Buffer.from(JSON.stringify(payload)));
    }

    private upgrade(req: http.IncomingMessage, res: http.ServerResponse): Promise<DuplexSocket | null> {
        const key = req.headers['sec-websocket-key'] as string;
        if (!key) {
            res.writeHead(400).end('missing sec-websocket-key');
            return Promise.resolve(null);
        }
        const origin = req.headers.origin as string | undefined;
        const host = req.headers.host ?? 'localhost';
        if (origin) {
            const allowedOrigin = `http://${host}`;
            const allowedSecureOrigin = `https://${host}`;
            if (origin !== allowedOrigin && origin !== allowedSecureOrigin) {
                res.writeHead(403).end('forbidden origin');
                return Promise.resolve(null);
            }
        }
        const accept = crypto.createHash('sha1').update(key + MAGIC_GUID).digest('base64');
        res.writeHead(101, {
            'Upgrade': 'websocket',
            'Connection': 'Upgrade',
            'Sec-WebSocket-Accept': accept
        });
        // Node's HTTP server schedules keepAliveTimeout (5s default) when the
        // response finishes. An upgraded WebSocket is long-lived, so clear that
        // timer after finish; otherwise an idle terminal disconnects every ~5s.
        res.once('finish', () => {
            const socket = req.socket as any;
            socket?.setTimeout?.(0);
            socket?.setNoDelay?.(true);
            socket?.setKeepAlive?.(true, 30_000);
        });
        (res as any).end();
        return Promise.resolve(req.socket as unknown as DuplexSocket);
    }

    private parseFrame(buffer: Buffer): FrameResult | null {
        if (buffer.length < 2) return null;
        const opcode = buffer[0] & 0x0F;
        const masked = (buffer[1] & 0x80) !== 0;
        let payloadLength = buffer[1] & 0x7F;
        let offset = 2;
        if (payloadLength === 126) {
            if (buffer.length < 4) return null;
            payloadLength = buffer.readUInt16BE(2);
            offset = 4;
        } else if (payloadLength === 127) {
            if (buffer.length < 10) return null;
            payloadLength = Number(buffer.readBigUInt64BE(2));
            offset = 10;
        }
        const totalLength = offset + (masked ? 4 : 0) + payloadLength;
        if (buffer.length < totalLength) return null;
        let payload: Buffer;
        if (masked) {
            const mask = buffer.subarray(offset, offset + 4);
            payload = Buffer.alloc(payloadLength);
            for (let i = 0; i < payloadLength; i++) {
                payload[i] = buffer[offset + 4 + i] ^ mask[i % 4];
            }
        } else {
            payload = buffer.subarray(offset, offset + payloadLength);
        }
        return { opcode, payload, totalLength };
    }

    private writeFrame(socket: DuplexSocket, opcode: number, payload: Buffer): void {
        const headerBuf = Buffer.alloc(10);
        let offset = 0;
        headerBuf[0] = 0x80 | (opcode & 0x0F);
        if (payload.length < 126) {
            headerBuf[1] = payload.length;
            offset = 2;
        } else if (payload.length < 65536) {
            headerBuf[1] = 126;
            headerBuf.writeUInt16BE(payload.length, 2);
            offset = 4;
        } else {
            headerBuf[1] = 127;
            headerBuf.writeBigUInt64BE(BigInt(payload.length), 2);
            offset = 10;
        }
        try {
            socket.write(Buffer.concat([headerBuf.subarray(0, offset), payload]));
        } catch {
            // Socket closed while writing.
        }
    }
}

function clampDimension(value: unknown, fallback: number, min: number, max: number): number {
    const numeric = Math.floor(Number(value));
    if (!Number.isFinite(numeric) || numeric <= 0) return fallback;
    return Math.min(max, Math.max(min, numeric));
}

function quoteShell(value: string): string {
    return `'${value.replace(/'/g, `'\\''`)}'`;
}
