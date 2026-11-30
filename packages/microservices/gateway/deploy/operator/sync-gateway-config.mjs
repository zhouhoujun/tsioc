#!/usr/bin/env node
/**
 * Sample external controller: watch GatewayConfig CRs with kubectl and apply
 * them through the gateway admin config API.
 *
 * This is intentionally a small poller (not a full Kubernetes operator):
 *   - replace with a watch/informer in production
 *   - use a scoped admin token, not a human session
 *
 * env:
 *   GATEWAY_ADMIN_URL        default http://127.0.0.1:4318
 *   GATEWAY_ADMIN_TOKEN      optional PAT (gwa_...) / bearer token
 *   GATEWAY_CONFIG_NAMESPACE optional kubectl namespace
 *   GATEWAY_CONFIG_SELECTOR  optional kubectl label selector
 *   SYNC_INTERVAL_MS         default 30000
 *   KUBECTL                  default kubectl
 */
import { execFileSync, spawn } from 'node:child_process';
import * as readline from 'node:readline';

const adminUrl = (process.env.GATEWAY_ADMIN_URL ?? 'http://127.0.0.1:4318').replace(/\/+$/, '');
const token = process.env.GATEWAY_ADMIN_TOKEN;
const kubectl = process.env.KUBECTL ?? 'kubectl';
const namespace = process.env.GATEWAY_CONFIG_NAMESPACE;
const selector = process.env.GATEWAY_CONFIG_SELECTOR;
const interval = Math.max(1000, Number(process.env.SYNC_INTERVAL_MS ?? 30_000));

async function admin(path, init = {}) {
    const response = await fetch(`${adminUrl}${path}`, {
        ...init,
        headers: {
            accept: 'application/json',
            ...(init.body ? { 'content-type': 'application/json' } : {}),
            ...(token ? { authorization: `Bearer ${token}` } : {}),
            ...(init.headers ?? {})
        }
    });
    const text = await response.text();
    const body = text ? JSON.parse(text) : undefined;
    if (!response.ok) {
        throw new Error(`${path} returned ${response.status}: ${text}`);
    }
    return body;
}

function updateStatus(item, status) {
    const name = item.metadata?.name;
    if (!name) {
        return;
    }
    const args = ['patch', 'gatewayconfigs', name, '--type', 'merge', '--subresource', 'status',
        '-p', JSON.stringify({ status })];
    if (item.metadata?.namespace) {
        args.push('-n', item.metadata.namespace);
    }
    try {
        execFileSync(kubectl, args, { stdio: 'ignore' });
    } catch (error) {
        console.error(`status update failed for ${name}: ${error.message}`);
    }
}

async function syncOnce() {
    const args = ['get', 'gatewayconfigs', '-o', 'json'];
    if (namespace) args.push('-n', namespace);
    if (selector) args.push('-l', selector);
    let list;
    try {
        list = JSON.parse(execFileSync(kubectl, args, { encoding: 'utf8' }));
    } catch (error) {
        console.error('kubectl failed:', error.message);
        return;
    }
    const status = await admin('/api/gateway-admin/config/status');
    for (const item of list.items ?? []) {
        const spec = item.spec ?? {};
        const name = `${item.metadata?.namespace ?? 'default'}/${item.metadata?.name}`;
        const patch = {
            routes: Array.isArray(spec.routes) ? spec.routes : [],
            rules: Array.isArray(spec.rules) ? spec.rules : [],
            ...(spec.options && typeof spec.options === 'object' ? spec.options : {}),
            expectedVersion: status.version
        };
        try {
            const result = await admin('/api/gateway-admin/config/apply', {
                method: 'POST',
                body: JSON.stringify(patch)
            });
            console.log(`${name}: applied v${result.version}`);
            updateStatus(item, {
                state: 'Synced',
                version: Number(result.version ?? 0),
                updatedAt: new Date().toISOString()
            });
        } catch (error) {
            console.error(`${name}: apply failed: ${error.message}`);
            updateStatus(item, {
                state: 'Error',
                updatedAt: new Date().toISOString(),
                message: String(error.message).slice(0, 512)
            });
        }
    }
}

if (process.argv.includes('--once')) {
    await syncOnce();
} else if (process.argv.includes('--watch')) {
    console.log(`watching GatewayConfig -> ${adminUrl}`);
    await syncOnce();
    const args = ['get', 'gatewayconfigs', '-o', 'json', '--watch', '--output-watch-events'];
    if (namespace) args.push('-n', namespace);
    if (selector) args.push('-l', selector);
    const child = spawn(kubectl, args, { stdio: ['ignore', 'pipe', 'inherit'] });
    let timer;
    const schedule = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
            syncOnce().catch(error => console.error('sync failed:', error.message));
        }, 500);
    };
    readline.createInterface({ input: child.stdout }).on('line', line => {
        try {
            const event = JSON.parse(line);
            if (event?.type === 'ADDED' || event?.type === 'MODIFIED') {
                schedule();
            }
        } catch {
            // kubectl may emit warnings; ignore non-JSON lines
        }
    });
    child.once('exit', code => {
        console.error(`kubectl watch exited with ${code}`);
        process.exit(code ?? 1);
    });
} else {
    console.log(`syncing GatewayConfig -> ${adminUrl} every ${interval}ms`);
    await syncOnce();
    setInterval(() => {
        syncOnce().catch(error => console.error('sync failed:', error.message));
    }, interval);
}
