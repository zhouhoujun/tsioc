import type { AgentWebConfig } from '../web-console/web-config';

export interface AgentWebSshUrlOptions {
    sessionId?: string;
    workspace?: string;
    cols?: number;
    rows?: number;
}

export interface AgentWebTerminalControlMessage {
    type: 'ready' | 'exit' | 'error' | string;
    workspace?: string;
    cols?: number;
    rows?: number;
    code?: number;
    error?: string;
}

export function clampTerminalDimension(value: unknown, fallback: number, min: number, max: number): number {
    const numeric = Math.floor(Number(value));
    if (!Number.isFinite(numeric) || numeric <= 0) return fallback;
    return Math.min(max, Math.max(min, numeric));
}

/** Build the gateway WebSSH WebSocket URL from the paired browser config. */
export function buildAgentWebSshUrl(config: Pick<AgentWebConfig, 'baseUrl' | 'token'>, options: AgentWebSshUrlOptions = {}): string {
    const base = String(config.baseUrl || '').trim()
        || (typeof location !== 'undefined' ? location.origin : 'http://127.0.0.1');
    let url: URL;
    try {
        url = new URL(base, typeof location !== 'undefined' ? location.origin : 'http://127.0.0.1');
    } catch {
        url = new URL('http://127.0.0.1');
    }
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const basePath = url.pathname.replace(/\/+$/, '');
    url.pathname = `${basePath}/ws/ssh`.replace(/\/{2,}/g, '/');
    url.search = '';
    url.hash = '';
    const params = new URLSearchParams();
    const sessionId = String(options.sessionId || '').trim();
    const workspace = String(options.workspace || '').trim();
    if (sessionId) params.set('sessionId', sessionId);
    if (workspace) params.set('workspace', workspace);
    params.set('cols', String(clampTerminalDimension(options.cols, 80, 20, 400)));
    params.set('rows', String(clampTerminalDimension(options.rows, 24, 5, 200)));
    const token = String(config.token || '').trim();
    if (token) params.set('token', token);
    url.search = params.toString();
    return url.toString();
}

/** Parse gateway WebSSH control frames (text); raw shell output uses binary frames. */
export function parseAgentWebTerminalControl(text: string): AgentWebTerminalControlMessage | undefined {
    if (!text || text[0] !== '{') return undefined;
    try {
        const value = JSON.parse(text);
        if (!value || typeof value !== 'object' || typeof value.type !== 'string') {
            return undefined;
        }
        return value as AgentWebTerminalControlMessage;
    } catch {
        return undefined;
    }
}
