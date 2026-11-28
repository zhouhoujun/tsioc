import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { resolvePolicyRules, sanitizePolicyRules } from '../src/policy-config';
import { resolveCliConfig } from '../src/config';

function tempDir(prefix: string): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

@Suite('global policy config')
export class PolicyConfigTest {
    @Test('sanitizes rules to deny-only action/resource pairs')
    sanitize() {
        expect(sanitizePolicyRules([
            { action: 'shell', resource: 'sudo *', effect: 'allow' },
            { action: 'edit', effect: 'ask' },
            { action: '', resource: '*' },
            { action: 'read', resource: '  ' }
        ])).toEqual([
            { action: 'shell', resource: 'sudo *', effect: 'deny', from: 'policy' },
            { action: 'edit', resource: '*', effect: 'deny', from: 'policy' },
            { action: 'read', resource: '*', effect: 'deny', from: 'policy' }
        ]);
        expect(sanitizePolicyRules({ policies: [{ action: 'shell', resource: 'rm *' }] })).toEqual([
            { action: 'shell', resource: 'rm *', effect: 'deny', from: 'policy' }
        ]);
        expect(sanitizePolicyRules({ permissions: [{ action: 'webfetch', resource: 'https://*' }] })).toHaveLength(1);
        expect(sanitizePolicyRules(null)).toEqual([]);
    }

    @Test('loads root and workspace policy files')
    load() {
        const root = tempDir('tsdi-policy-root-');
        const workspace = tempDir('tsdi-policy-ws-');
        try {
            fs.writeFileSync(path.join(root, 'policies.json'), JSON.stringify({ policies: [{ action: 'shell', resource: 'rm *' }] }));
            fs.mkdirSync(path.join(workspace, '.tsdi-agent'), { recursive: true });
            fs.writeFileSync(path.join(workspace, '.tsdi-agent', 'policies.json'), JSON.stringify([
                { action: 'edit', resource: '**/*.env' }
            ]));
            expect(resolvePolicyRules(workspace, root)).toEqual([
                { action: 'shell', resource: 'rm *', effect: 'deny', from: 'policy' },
                { action: 'edit', resource: '**/*.env', effect: 'deny', from: 'policy' }
            ]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('resolved CLI config carries workspace policy rules')
    cliConfig() {
        const root = tempDir('tsdi-policy-cli-root-');
        const workspace = tempDir('tsdi-policy-cli-ws-');
        try {
            fs.mkdirSync(path.join(workspace, '.tsdi-agent'), { recursive: true });
            fs.writeFileSync(path.join(workspace, '.tsdi-agent', 'policies.json'), JSON.stringify([
                { action: 'shell', resource: 'git push *' }
            ]));
            const resolved = resolveCliConfig({ root, workspace });
            expect(resolved.policies).toEqual([
                { action: 'shell', resource: 'git push *', effect: 'deny', from: 'policy' }
            ]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('missing or malformed files mean no policy')
    malformed() {
        const workspace = tempDir('tsdi-policy-bad-');
        try {
            fs.mkdirSync(path.join(workspace, '.tsdi-agent'), { recursive: true });
            fs.writeFileSync(path.join(workspace, '.tsdi-agent', 'policies.json'), '{not json');
            expect(resolvePolicyRules(workspace)).toEqual([]);
            expect(resolvePolicyRules(path.join(workspace, 'missing'))).toEqual([]);
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }
}
