import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as crypto from 'crypto';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { SshWebSocket } from '../src/ws/SshWebSocket';
import { defaultGatewayConfig } from '../src/contracts/GatewayConfig';

class FakeSocket extends EventEmitter {
    writes: Buffer[] = [];
    ended = false;
    write(buffer: Buffer): boolean {
        this.writes.push(Buffer.from(buffer));
        return true;
    }
    end(): void {
        this.ended = true;
    }
}

class FakeResponse extends EventEmitter {
    status = 0;
    headers: Record<string, any> = {};
    body = '';
    writeHead(status: number, headers?: Record<string, any>): this {
        this.status = status;
        this.headers = headers || {};
        return this;
    }
    end(body?: string | Buffer): this {
        if (body !== undefined) this.body += Buffer.isBuffer(body) ? body.toString('utf8') : String(body);
        this.emit('finish');
        return this;
    }
}

function clientFrame(opcode: number, payload: Buffer): Buffer {
    const mask = crypto.randomBytes(4);
    const length = payload.length;
    let header: Buffer;
    if (length < 126) {
        header = Buffer.from([0x80 | opcode, 0x80 | length]);
    } else if (length < 65536) {
        header = Buffer.alloc(4);
        header[0] = 0x80 | opcode;
        header[1] = 0x80 | 126;
        header.writeUInt16BE(length, 2);
    } else {
        header = Buffer.alloc(10);
        header[0] = 0x80 | opcode;
        header[1] = 0x80 | 127;
        header.writeBigUInt64BE(BigInt(length), 2);
    }
    const masked = Buffer.alloc(length);
    for (let index = 0; index < length; index += 1) {
        masked[index] = payload[index] ^ mask[index % 4];
    }
    return Buffer.concat([header, mask, masked]);
}

function readFrames(socket: FakeSocket) {
    const text: any[] = [];
    const binary: Buffer[] = [];
    for (const frame of socket.writes) {
        let offset = 0;
        while (offset + 2 <= frame.length) {
            const opcode = frame[offset] & 0x0f;
            let length = frame[offset + 1] & 0x7f;
            offset += 2;
            if (length === 126) {
                length = frame.readUInt16BE(offset);
                offset += 2;
            } else if (length === 127) {
                length = Number(frame.readBigUInt64BE(offset));
                offset += 8;
            }
            const payload = frame.subarray(offset, offset + length);
            offset += length;
            if (opcode === 0x01) {
                try { text.push(JSON.parse(payload.toString('utf8'))); } catch { text.push(payload.toString('utf8')); }
            } else if (opcode === 0x02) {
                binary.push(Buffer.from(payload));
            }
        }
    }
    return { text, binary, output: Buffer.concat(binary).toString('utf8') };
}

async function waitFor(predicate: () => boolean, timeout = 6000): Promise<boolean> {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
        if (predicate()) return true;
        await new Promise(resolve => setTimeout(resolve, 20));
    }
    return predicate();
}

function requestFor(socket: FakeSocket, url: string) {
    const req: any = {
        headers: { host: 'localhost', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' },
        url,
        socket
    };
    const res = new FakeResponse();
    return { req, res };
}

@Suite('SshWebSocket')
export class SshWebSocketTest {
    @Test('opens an interactive shell in the default project workspace')
    async opensShellInDefaultWorkspace() {
        const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tsdi-ssh-ws-')));
        const socket = new FakeSocket();
        const { req, res } = requestFor(socket, '/ws/ssh?cols=90&rows=30');
        const ws = new SshWebSocket({ ...defaultGatewayConfig, workspace: dir, workspaceRoots: [dir] });
        try {
            await (ws.getRoutes()[0].handler as any)(req, res, {}, undefined, {});
            expect(res.status).toEqual(101);
            const ready = await waitFor(() => readFrames(socket).text.some(frame => frame?.type === 'ready'));
            expect(ready).toEqual(true);
            const frames = readFrames(socket);
            const readyFrame = frames.text.find(frame => frame?.type === 'ready');
            expect(PathLike(readyFrame.workspace)).toEqual(dir);
            expect(readyFrame.cols).toEqual(90);
            expect(readyFrame.rows).toEqual(30);
            socket.emit('data', clientFrame(0x01, Buffer.from(JSON.stringify({
                type: 'input',
                data: "printf 'SSH_MARKER_123\\n'; pwd; exit\r"
            }))));
            const done = await waitFor(() => {
                const current = readFrames(socket);
                return current.output.includes('SSH_MARKER_123')
                    && current.output.includes(dir)
                    && current.text.some(frame => frame?.type === 'exit');
            }, 8000);
            expect(done).toEqual(true);
        } finally {
            socket.emit('close');
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }

    @Test('forwards Tab completion input to the interactive shell')
    async tabCompletion() {
        const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tsdi-ssh-tab-')));
        fs.writeFileSync(path.join(dir, 'completion-target.txt'), 'TAB_COMPLETION_FILE\n');
        const socket = new FakeSocket();
        const { req, res } = requestFor(socket, `/ws/ssh?workspace=${encodeURIComponent(dir)}`);
        const ws = new SshWebSocket({ ...defaultGatewayConfig, workspace: dir, workspaceRoots: [dir] });
        try {
            await (ws.getRoutes()[0].handler as any)(req, res, {}, undefined, {});
            expect(res.status).toEqual(101);
            await waitFor(() => readFrames(socket).text.some(frame => frame?.type === 'ready'));
            socket.emit('data', clientFrame(0x01, Buffer.from(JSON.stringify({
                type: 'input',
                data: 'cat completion-t\t\r'
            }))));
            const done = await waitFor(() => readFrames(socket).output.includes('TAB_COMPLETION_FILE'), 6000);
            expect(done).toEqual(true);
        } finally {
            socket.emit('close');
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }

    @Test('rejects workspaces outside the configured project roots')
    async rejectsOutsideWorkspace() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tsdi-ssh-root-'));
        const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'tsdi-ssh-outside-'));
        const socket = new FakeSocket();
        const { req, res } = requestFor(socket, `/ws/ssh?workspace=${encodeURIComponent(outside)}`);
        const ws = new SshWebSocket({ ...defaultGatewayConfig, workspace: root, workspaceRoots: [root] });
        try {
            await (ws.getRoutes()[0].handler as any)(req, res, {}, undefined, {});
            expect(res.status).toEqual(403);
            expect(res.body).toContain('not allowed');
            expect(socket.writes.length).toEqual(0);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
            fs.rmSync(outside, { recursive: true, force: true });
        }
    }

    @Test('rejects unauthorized sessions before spawning a shell')
    async rejectsUnauthorizedSession() {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsdi-ssh-session-'));
        const socket = new FakeSocket();
        const { req, res } = requestFor(socket, '/ws/ssh?sessionId=foreign');
        const owners = { authorize: async () => { throw new Error('Forbidden'); } };
        const sessions = { get: async () => ({ workspace: dir }) };
        const ws = new SshWebSocket({
            ...defaultGatewayConfig,
            workspace: dir,
            workspaceRoots: [dir]
        }, undefined, owners as any, sessions as any);
        try {
            await (ws.getRoutes()[0].handler as any)(req, res, {}, undefined, {});
            expect(res.status).toEqual(403);
            expect(socket.writes.length).toEqual(0);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }

    @Test('accepts additional configured workspace roots')
    async acceptsAdditionalRoot() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tsdi-ssh-default-'));
        const extra = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tsdi-ssh-extra-')));
        const socket = new FakeSocket();
        const { req, res } = requestFor(socket, `/ws/ssh?workspace=${encodeURIComponent(extra)}`);
        const ws = new SshWebSocket({
            ...defaultGatewayConfig,
            workspace: root,
            workspaceRoots: [root, extra]
        });
        try {
            await (ws.getRoutes()[0].handler as any)(req, res, {}, undefined, {});
            expect(res.status).toEqual(101);
            const ready = await waitFor(() => readFrames(socket).text.some(frame => frame?.type === 'ready'));
            expect(ready).toEqual(true);
            const readyFrame = readFrames(socket).text.find(frame => frame?.type === 'ready');
            expect(PathLike(readyFrame.workspace)).toEqual(extra);
        } finally {
            socket.emit('close');
            fs.rmSync(root, { recursive: true, force: true });
            fs.rmSync(extra, { recursive: true, force: true });
        }
    }
}

function PathLike(value: any): string {
    return String(value || '');
}
