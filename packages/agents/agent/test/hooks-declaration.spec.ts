import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    AGENT_HOOKS_FILE,
    AGENT_HOOKS_TRUST_FILE,
    hashAgentHook,
    readAgentHooksTrust,
    writeAgentHooksTrust
} from '../src/hooks/hooks-trust';
import {
    AgentHookDeclarationError,
    normalizeAgentHookDeclaration,
    removeAgentHookDeclaration,
    resolveAgentHooksDeclarations,
    saveAgentHookDeclaration
} from '../src/hooks/hooks-declaration';

function readJson(root: string, name: string): any {
    return JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
}

function tempRoot(prefix: string): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

@Suite('hooks.json declarations')
export class HooksDeclarationTest {
    @Test('adds a hook and keeps a single declaration as an object')
    addsHook() {
        const root = tempRoot('agent-hooks-add-');
        try {
            const saved = saveAgentHookDeclaration(root, {
                stage: 'beforeTurn',
                patch: { name: 'notify', command: ' npm test ', timeoutMs: 2500 }
            });
            expect(saved.hooks).toEqual([
                { stage: 'beforeTurn', index: 0, type: 'command', name: 'notify', command: 'npm test', timeoutMs: 2500, trusted: false }
            ]);
            const stored = readJson(root, AGENT_HOOKS_FILE);
            expect(stored.beforeTurn).toEqual({ name: 'notify', command: 'npm test', timeoutMs: 2500 });

            saveAgentHookDeclaration(root, { stage: 'beforeTurn', patch: { command: 'npm run lint' } });
            expect(Array.isArray(readJson(root, AGENT_HOOKS_FILE).beforeTurn)).toEqual(true);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('validates the transport target and rejects unknown stages')
    validatesTarget() {
        const root = tempRoot('agent-hooks-validate-');
        try {
            const failures: Array<() => void> = [
                () => saveAgentHookDeclaration(root, { stage: 'notAStage' as any, patch: { command: 'x' } }),
                () => saveAgentHookDeclaration(root, { stage: 'beforeTurn', patch: { type: 'http', url: '' } }),
                () => saveAgentHookDeclaration(root, { stage: 'beforeTurn', patch: { type: 'mcp', tool: '' } }),
                () => saveAgentHookDeclaration(root, { stage: 'beforeTurn', patch: { type: 'prompt', prompt: '' } }),
                () => saveAgentHookDeclaration(root, { stage: 'beforeTurn', patch: { type: 'subagent', agent: '' } }),
                () => saveAgentHookDeclaration(root, { stage: 'beforeTurn', patch: { command: 'x', timeoutMs: -1 } }),
                () => saveAgentHookDeclaration(root, { stage: 'beforeTurn', patch: { command: 'x', type: 'shell' as any } })
            ];
            const codes = failures.map(run => {
                try {
                    run();
                    return 'ok';
                } catch (error) {
                    return (error as AgentHookDeclarationError).code ?? (error as Error).message;
                }
            });
            expect(codes).toEqual([
                'invalidStage',
                'urlRequired',
                'toolRequired',
                'promptRequired',
                'agentRequired',
                'invalidField',
                'invalidTransport'
            ]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('keeps the transport default and validates http/mcp targets')
    normalizes() {
        const root = tempRoot('agent-hooks-normalize-');
        try {
            const http = normalizeAgentHookDeclaration(undefined, { url: ' https://example.test/hook ', type: 'http', method: 'POST' });
            expect(http).toEqual({ url: 'https://example.test/hook', type: 'http', method: 'POST' });
            const mcp = normalizeAgentHookDeclaration({ server: 'fs', handlers: { keep: true } } as any, { type: 'mcp', tool: 'lint' });
            expect(mcp).toEqual({ server: 'fs', handlers: { keep: true }, type: 'mcp', tool: 'lint' });
            // `trusted` belongs to the trust manifest, not the declaration.
            expect(normalizeAgentHookDeclaration({ command: 'x', trusted: true } as any, {}).trusted).toEqual(undefined);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('editing one hook revokes only its grant and preserves unknown fields')
    editRevokesTrust() {
        const root = tempRoot('agent-hooks-edit-');
        try {
            fs.mkdirSync(root, { recursive: true });
            fs.writeFileSync(path.join(root, AGENT_HOOKS_FILE), JSON.stringify({
                beforeTurn: [
                    { command: 'npm test', env: { CI: '1' } },
                    { command: 'npm run lint' }
                ]
            }, null, 2));
            writeAgentHooksTrust(root, 1234);
            expect(resolveAgentHooksDeclarations(root).every(entry => entry.trusted)).toEqual(true);

            const saved = saveAgentHookDeclaration(root, { stage: 'beforeTurn', index: 0, patch: { command: 'npm test -- --changed', name: 'tests' } });
            expect(saved.hooks.map(entry => entry.trusted)).toEqual([false, true]);
            const edited = readJson(root, AGENT_HOOKS_FILE).beforeTurn[0];
            expect(edited.env).toEqual({ CI: '1' });
            expect(edited.command).toEqual('npm test -- --changed');
            expect(edited.name).toEqual('tests');
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('projects advanced hook fields while keeping env hidden')
    projectsAdvancedFields() {
        const root = tempRoot('agent-hooks-advanced-');
        try {
            saveAgentHookDeclaration(root, {
                stage: 'beforeTurn',
                patch: { command: 'npm test', args: ['--watch', '--silent'], cwd: ' /tmp/work ', env: { SECRET_TOKEN: 'hidden' } }
            });
            saveAgentHookDeclaration(root, {
                stage: 'afterTool',
                patch: { type: 'http', url: 'https://example.test/hook', method: 'GET' }
            });
            saveAgentHookDeclaration(root, {
                stage: 'afterTurn',
                patch: { type: 'mcp', tool: 'lint', server: 'fs' }
            });
            const hooks = resolveAgentHooksDeclarations(root);
            expect(hooks).toEqual([
                { stage: 'beforeTurn', index: 0, type: 'command', command: 'npm test', args: ['--watch', '--silent'], cwd: '/tmp/work', trusted: false },
                { stage: 'afterTurn', index: 0, type: 'mcp', server: 'fs', tool: 'lint', trusted: false },
                { stage: 'afterTool', index: 0, type: 'http', url: 'https://example.test/hook', method: 'GET', trusted: false }
            ]);
            expect(JSON.stringify(hooks)).not.toContain('hidden');
            expect(readJson(root, AGENT_HOOKS_FILE).beforeTurn.env).toEqual({ SECRET_TOKEN: 'hidden' });
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('removing the last hook drops the stage and prunes its stale grant')
    removeDropsStage() {
        const root = tempRoot('agent-hooks-remove-');
        try {
            fs.mkdirSync(root, { recursive: true });
            fs.writeFileSync(path.join(root, AGENT_HOOKS_FILE), JSON.stringify({
                beforeTurn: [{ command: 'npm test' }],
                afterTool: { command: 'echo done' }
            }, null, 2));
            writeAgentHooksTrust(root, 4321);
            const before = Object.keys(readAgentHooksTrust(root)?.hooks || {}).length;
            expect(before).toEqual(2);

            const removed = removeAgentHookDeclaration(root, 'beforeTurn', 0);
            expect(removed.hooks.map(entry => entry.stage)).toEqual(['afterTool']);
            expect(readJson(root, AGENT_HOOKS_FILE).beforeTurn).toEqual(undefined);
            const manifest = readAgentHooksTrust(root);
            expect(Object.keys(manifest?.hooks || {})).toEqual([hashAgentHook('afterTool', { command: 'echo done' })]);

            // Re-adding the same definition must not resurrect the old grant.
            const readded = saveAgentHookDeclaration(root, { stage: 'beforeTurn', patch: { command: 'npm test' } });
            expect(readded.hooks.map(entry => entry.trusted)).toEqual([false, true]);
            expect(fs.existsSync(path.join(root, AGENT_HOOKS_TRUST_FILE))).toEqual(true);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('removing an out-of-range hook reports a stable error code')
    removeMissing() {
        const root = tempRoot('agent-hooks-missing-');
        try {
            fs.mkdirSync(root, { recursive: true });
            fs.writeFileSync(path.join(root, AGENT_HOOKS_FILE), JSON.stringify({ beforeTurn: { command: 'npm test' } }, null, 2));
            let code = 'ok';
            try {
                removeAgentHookDeclaration(root, 'beforeTurn', 3);
            } catch (error) {
                code = (error as AgentHookDeclarationError).code;
            }
            expect(code).toEqual('notFound');
            expect(readJson(root, AGENT_HOOKS_FILE).beforeTurn).toEqual({ command: 'npm test' });
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }
}
