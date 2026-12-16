import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    AGENT_HOOKS_FILE,
    AGENT_HOOKS_TRUST_FILE,
    applyAgentHooksTrust,
    hashAgentHook,
    readAgentHooksTrust,
    resolveAgentHooksTrustState,
    revokeAgentHooksTrust,
    writeAgentHooksTrust
} from '../src/hooks/hooks-trust';
import { applyRuntimeHooksTrust, readRuntimeHooksTrust } from '../src/runtime/HookController';

function writeJson(root: string, name: string, data: any): void {
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, name), JSON.stringify(data, null, 2));
}

@Suite('shared hooks trust manifest')
export class HooksTrustTest {
    @Test('hook hashes ignore the trusted flag and are definition-stable')
    hashes() {
        const hook = { command: 'npm test', timeoutMs: 5000 };
        const first = hashAgentHook('beforeTurn', hook);
        expect(hashAgentHook('beforeTurn', { ...hook, trusted: true })).toEqual(first);
        expect(hashAgentHook('beforeTurn', { timeoutMs: 5000, command: 'npm test' })).toEqual(first);
        expect(hashAgentHook('afterTurn', hook)).not.toEqual(first);
        // Editing the definition revokes trust.
        expect(hashAgentHook('beforeTurn', { ...hook, command: 'npm run build' })).not.toEqual(first);
    }

    @Test('reports declared hooks with their trust state')
    trustState() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-hooks-trust-'));
        try {
            writeJson(root, AGENT_HOOKS_FILE, {
                beforeTurn: [{ command: 'npm test' }, { command: 'npm run lint' }],
                afterTool: { command: 'echo done' }
            });
            const trust = {
                version: 1,
                hooks: {
                    [hashAgentHook('beforeTurn', { command: 'npm test' })]: { stage: 'beforeTurn', trustedAt: 1 }
                }
            };
            writeJson(root, AGENT_HOOKS_TRUST_FILE, trust);

            const entries = resolveAgentHooksTrustState(root);
            expect(entries.length).toEqual(3);
            expect(entries[0]).toEqual({ stage: 'beforeTurn', name: 'npm test', trusted: true, trustedAt: 1 });
            expect(entries[1].trusted).toEqual(false);
            expect(entries[2]).toEqual({ stage: 'afterTool', name: 'echo done', trusted: false });

            // The shared annotator marks hooks and requires trust when a manifest exists.
            const annotated = applyAgentHooksTrust({
                beforeTurn: [{ command: 'npm test' }, { command: 'npm run lint' }]
            }, readAgentHooksTrust(root));
            expect(annotated.requireTrust).toEqual(true);
            expect(annotated.beforeTurn[0].trusted).toEqual(true);
            expect(annotated.beforeTurn[1].trusted).toEqual(false);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('writes a trust manifest for every declared hook')
    writesManifest() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-hooks-write-'));
        try {
            writeJson(root, AGENT_HOOKS_FILE, {
                beforeTurn: [{ command: 'npm test' }],
                afterTool: { name: 'lint', command: 'npm run lint' }
            });
            const written = writeAgentHooksTrust(root, 1234);
            expect(written.count).toEqual(2);
            expect(written.path).toEqual(path.join(root, AGENT_HOOKS_TRUST_FILE));
            const entries = resolveAgentHooksTrustState(root);
            expect(entries.every(entry => entry.trusted)).toEqual(true);
            expect(entries.find(entry => entry.stage === 'afterTool')?.name).toEqual('lint');
            expect(entries.every(entry => entry.trustedAt === 1234)).toEqual(true);
            // Editing a hook revokes its recorded hash.
            writeJson(root, AGENT_HOOKS_FILE, {
                beforeTurn: [{ command: 'npm test -- --changed' }],
                afterTool: { name: 'lint', command: 'npm run lint' }
            });
            const afterEdit = resolveAgentHooksTrustState(root);
            expect(afterEdit.find(entry => entry.stage === 'beforeTurn')?.trusted).toEqual(false);
            expect(afterEdit.find(entry => entry.stage === 'afterTool')?.trusted).toEqual(true);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('revoking keeps the empty manifest gate so hooks stay untrusted')
    revokesManifest() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-hooks-revoke-'));
        try {
            writeJson(root, AGENT_HOOKS_FILE, {
                beforeTurn: [{ command: 'npm test' }]
            });
            writeAgentHooksTrust(root, 1234);
            expect(resolveAgentHooksTrustState(root).every(entry => entry.trusted)).toEqual(true);
            const revoked = revokeAgentHooksTrust(root, 2345);
            expect(revoked.count).toEqual(0);
            expect(fs.existsSync(path.join(root, AGENT_HOOKS_TRUST_FILE))).toEqual(true);
            expect(resolveAgentHooksTrustState(root).map(entry => entry.trusted)).toEqual([false]);
            const annotated = applyAgentHooksTrust({
                beforeTurn: [{ command: 'npm test' }]
            }, readAgentHooksTrust(root));
            expect(annotated.requireTrust).toEqual(true);
            expect(annotated.beforeTurn[0].trusted).toEqual(false);
            expect(annotated.beforeTurn[0]).toBeDefined();
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('runtime helpers grant and revoke trust and reload the live hook manager')
    runtimeTrust() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-hooks-runtime-'));
        try {
            writeJson(root, AGENT_HOOKS_FILE, {
                beforeTurn: [{ name: 'notify', command: 'npm test' }]
            });
            const host: any = { options: { hooksRoot: root } };
            const granted = applyRuntimeHooksTrust(root, false, {} as any, host);
            expect(granted.length).toEqual(1);
            expect(granted[0].trusted).toEqual(true);
            expect(host.options.hooks.requireTrust).toEqual(true);
            expect(host.options.hooks.beforeTurn[0].trusted).toEqual(true);
            expect(!!host.hookManager).toEqual(true);
            expect(readRuntimeHooksTrust(root)[0].trusted).toEqual(true);

            const revoked = applyRuntimeHooksTrust(root, true, {} as any, host);
            expect(revoked[0].trusted).toEqual(false);
            // The manifest stays present (empty) so requireTrust still gates hooks.
            expect(host.options.hooks.requireTrust).toEqual(true);
            expect(host.options.hooks.beforeTurn[0].trusted).toEqual(false);
            expect(readRuntimeHooksTrust(root)[0].trusted).toEqual(false);
            expect(readRuntimeHooksTrust('')).toEqual([]);
            expect(applyRuntimeHooksTrust('', false, {} as any, host)).toEqual([]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('returns no entries without a hooks file')
    missingFile() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-hooks-trust-'));
        try {
            expect(resolveAgentHooksTrustState(root)).toEqual([]);
            expect(readAgentHooksTrust(root)).toEqual(undefined);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }
}
