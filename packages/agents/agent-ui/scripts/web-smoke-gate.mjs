#!/usr/bin/env node
/**
 * Self-contained web smoke gate: deterministic fixtures + a fresh gateway.
 *
 * The gateway rate-limits `/rpc` (600 requests / 60 s by default), so running
 * the browser gate twice against one `serve` process returns 429 and makes the
 * settings page/screenshots unstable. This script creates a temporary Home,
 * workspaces and seeded sessions, starts one gateway on a free port, runs the
 * browser smoke (optionally against `test/visual-baselines`), then tears
 * everything down.
 *
 * Usage:
 *   npm run smoke:web:gate
 *   SMOKE_UPDATE_BASELINES=1 npm run smoke:web:gate   # refresh baselines
 *   SMOKE_OUT_DIR=/tmp/shots npm run smoke:web:gate   # keep screenshots
 *
 * Requires Chrome (CHROME_PATH or /usr/bin/google-chrome) and the agent CLI
 * sources in this repository.
 */
import { spawn, execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, existsSync } from 'fs';
import { createServer } from 'net';
import { createServer as createHttpServer } from 'http';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const packageDir = resolve(scriptDir, '..');
const repoDir = resolve(packageDir, '../../..');
const cliBin = join(repoDir, 'packages/agents/agent-cli/bin/tsdi-agent.js');
const webDir = join(packageDir, 'web');
// The optional large-review fixture adds a file that is absent from the
// committed visual baselines; keep that profiling mode screenshot-comparable.
const baselineDir = process.env.SMOKE_LARGE_REVIEW === '1'
    ? ''
    : (process.env.SMOKE_BASELINE_DIR || 'test/visual-baselines');
// Stable path: baseline screenshots include workspace paths, so a random
// mkdtemp directory would change every run. The directory is recreated per run;
// run the gate sequentially (one gateway / fixture set at a time).
const benchmark = process.env.SMOKE_LONG_SESSION === '1';
const base = benchmark ? mkdtempSync(join(tmpdir(), 'tsdi-long-session-'))
    : process.env.TSDI_WEB_GATE_DIR ? resolve(process.env.TSDI_WEB_GATE_DIR) : join(tmpdir(), 'tsdi-web-gate');
if (!benchmark) rmSync(base, { recursive: true, force: true });
mkdirSync(base, { recursive: true });
const home = join(base, 'home');
const root = join(base, 'root');
const ws1 = join(base, 'ws1');
const ws2 = join(base, 'ws2');
const ws3 = join(base, 'ws3');

function git(cwd, ...args) {
    execFileSync('git', args, { cwd, stdio: 'ignore' });
}

function seedWorkspaces() {
    for (const dir of [home, root, ws1, ws2, ws3]) {
        mkdirSync(dir, { recursive: true });
    }
    // ws1: git with a branch and three user changes.
    writeFileSync(join(ws1, 'README.md'), 'alpha\n');
    mkdirSync(join(ws1, 'src'), { recursive: true });
    writeFileSync(join(ws1, 'src/app.ts'), 'export const before = 0;\nexport const x = 1;\nexport const after = 2;\n');
    // A long changed path exercises the shared truncated-text contract in the
    // review sidebar without changing any committed screenshot.
    const longPath = 'src/features/parity-workbench/very-long-directory-name/for-truncation-checks/long-file-name.ts';
    mkdirSync(join(ws1, 'src/features/parity-workbench/very-long-directory-name/for-truncation-checks'), { recursive: true });
    writeFileSync(join(ws1, longPath), 'export const truncation = 0;\n');
    git(ws1, 'init', '-q');
    git(ws1, 'checkout', '-q', '-b', 'feat/parity');
    git(ws1, 'config', 'user.email', 'gate@example.com');
    git(ws1, 'config', 'user.name', 'Gate');
    git(ws1, 'add', 'README.md', 'src/app.ts', longPath);
    git(ws1, 'commit', '-q', '-m', 'initial');
    writeFileSync(join(ws1, 'README.md'), 'alpha changed\n');
    writeFileSync(join(ws1, longPath), 'export const truncation = 1;\n');
    writeFileSync(join(ws1, 'src/app.ts'), 'export const before = 0;\nexport const x = 2;\nexport const after = 2;\n');
    writeFileSync(join(ws1, 'notes.md'), 'note\n');
    mkdirSync(join(ws1, '.tsdi-agent'), { recursive: true });
    writeFileSync(join(ws1, '.tsdi-agent/project.json'), JSON.stringify({ name: 'Parity Project', color: '#3b6ea5', icon: 'P' }, null, 2) + '\n');
    // CLI-root lifecycle hook fixture for the settings trust action.
    writeFileSync(join(root, 'hooks.json'), JSON.stringify({
        beforeTurn: [{ name: 'gate-hook', command: 'true' }]
    }, null, 2) + '\n');
    // Portable plugin fixture for the settings Integrations card actions.
    mkdirSync(join(ws1, '.tsdi-agent/plugins/gate-demo'), { recursive: true });
    writeFileSync(join(ws1, '.tsdi-agent/plugins/gate-demo/plugin.json'), JSON.stringify({
        name: 'Gate demo plugin',
        version: '1.0.0',
        description: 'Portable plugin for the integrations card smoke'
    }, null, 2) + '\n');
    // ws2: clean git workspace on main.
    writeFileSync(join(ws2, 'README.md'), 'beta\n');
    git(ws2, 'init', '-q');
    git(ws2, 'checkout', '-q', '-b', 'main');
    git(ws2, 'config', 'user.email', 'gate@example.com');
    git(ws2, 'config', 'user.name', 'Gate');
    git(ws2, 'add', 'README.md');
    git(ws2, 'commit', '-q', '-m', 'initial');
    // Startup script fixture: the browser `/project startup run` flow reads it
    // from this workspace and executes it through the gateway terminal tool.
    mkdirSync(join(ws2, '.tsdi-agent'), { recursive: true });
    writeFileSync(join(ws2, '.tsdi-agent/project.json'),
        JSON.stringify({ name: 'Second workspace', startup: 'echo GATE-STARTUP-OK' }, null, 2) + '\n');

    // ws3: not a git repository.
    writeFileSync(join(ws3, 'README.md'), 'plain folder\n');
    mkdirSync(join(ws3, '.tsdi-agent'), { recursive: true });
    writeFileSync(join(ws3, '.tsdi-agent/project.json'), JSON.stringify({ name: 'Plain workspace' }, null, 2) + '\n');
    writeFileSync(join(ws2, '.tsdi-agent/ui.json'), JSON.stringify({ version: 1, sidePanel: { filesWidth: 392 }, workbench: { chatWidth: 360, explorerWidth: 320 } }) + '\n');
    if (process.env.SMOKE_LARGE_REVIEW === '1') {
        // Optional perf fixture: a committed 600-line file that is then
        // rewritten, so review.diff returns a large patch without disturbing
        // the default gate screenshots. 600 lines yields ~1200 rendered diff
        // rows while staying under review_diff's 60k-character diff cap; a
        // larger file would be truncated before this last file and never show
        // up in the file list.
        const largePath = join(ws1, 'src/large.ts');
        const lines = Array.from({ length: 600 }, (_, index) => `export const line${index} = ${index};`);
        writeFileSync(largePath, lines.join('\n') + '\n');
        git(ws1, 'add', 'src/large.ts');
        git(ws1, 'commit', '-q', '-m', 'large review fixture');
        for (let index = 0; index < lines.length; index += 1) {
            lines[index] = `export const line${index} = ${index + 1};`;
        }
        writeFileSync(largePath, lines.join('\n') + '\n');
    }
}

async function freePort() {
    return await new Promise((resolvePort, reject) => {
        const server = createServer();
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            const port = typeof address === 'object' && address ? address.port : 0;
            server.close(() => resolvePort(port));
        });
    });
}

async function waitForGateway(url) {
    for (let attempt = 0; attempt < 180; attempt++) {
        try {
            const response = await fetch(`${url}/home`);
            if (response.ok) {
                return;
            }
        } catch {
            // not listening yet
        }
        await new Promise(done => setTimeout(done, 500));
    }
    throw new Error(`gateway did not become ready at ${url}`);
}

function transcript(prefix, count, dayStart) {
    const messages = [];
    for (let index = 0; index < count; index++) {
        const at = dayStart + (index + 1) * 15_000;
        if (index % 2 === 0) {
            messages.push({
                role: 'user',
                content: `${prefix} request ${index / 2 + 1}: summarize the current workspace, then check the markdown renderer.`,
                createdAt: at
            });
        } else {
            const turn = (index + 1) / 2;
            messages.push({
                role: 'assistant',
                content: [
                    `### ${prefix} answer ${turn}`,
                    '',
                    'The workspace has **two modified files** and one untracked note.',
                    '',
                    '| File | Change |',
                    '| :--- | :--- |',
                    '| README.md | changed intro |',
                    '| src/app.ts | added export |',
                    '',
                    '```ts',
                    `export const turn = ${turn};`,
                    'export function review(value: string): string {',
                    '    return value.trim();',
                    '}',
                    '```',
                    '',
                    turn === 1 ? 'needle-parity-content inside the first answer.' : `Follow-up ${turn} keeps the transcript long enough to exercise the viewport scrollbar.`
                ].join('\n'),
                createdAt: at
            });
        }
    }
    return messages;
}

async function seedSessions(url) {
    let id = 1;
    const rpc = async (method, params) => {
        const response = await fetch(`${url}/rpc`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: id++, method, params })
        });
        const payload = await response.json();
        if (payload.error) {
            throw new Error(`${method}: ${payload.error.message}`);
        }
        return payload.result;
    };
    const now = new Date();
    // Fixed wall-clock times (yesterday 23:00) keep transcript timestamps and
    // date grouping identical on every run/day.
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - 3_600_000;
    const ws1Messages = transcript('Parity', 26, dayStart);
    ws1Messages.push({
        role: 'assistant',
        content: '## Final summary\n\nAll checks are green. `npm run smoke:web` covers the workbench.\n',
        createdAt: dayStart + 27 * 15_000,
        // Real usage projection: the composer header ring needs both prompt
        // tokens and a live context window; never seed a fake window.
        metadata: { usage: { promptTokens: 120000, completionTokens: 800, totalTokens: 120800, cachedPromptTokens: 118650 } }
    });
    await rpc('session.import', { sessionId: 'smoke-ws1', title: 'Parity workbench review', summary: 'Workbench smoke fixture', messages: ws1Messages });
    await rpc('session.create', { sessionId: 'smoke-ws2', workspace: ws2 });
    await rpc('session.import', {
        sessionId: 'smoke-ws2', title: 'Second project session', messages: [
            { role: 'user', content: 'Second workspace request.', createdAt: dayStart + 5_000 },
            { role: 'assistant', content: 'Second workspace answer with `inline code`.', createdAt: dayStart + 10_000, metadata: { usage: { promptTokens: 64000, completionTokens: 400, totalTokens: 64400 } } },
            // Real cross-session delivery, seeded through the same import path
            // with a fixed timestamp so the Teams route and visuals stay stable.
            {
                role: 'user',
                content: 'Cross-session handoff: parity gate message',
                createdAt: dayStart + 12_000,
                metadata: { kind: 'cross-session', fromSessionId: 'smoke-ws1' }
            }
        ]
    });
    await rpc('session.create', { sessionId: 'smoke-ws3', workspace: ws3 });
    await rpc('session.import', {
        sessionId: 'smoke-ws3', title: 'Non-git folder session', messages: [
            { role: 'user', content: 'This folder has no git repository.', createdAt: dayStart + 5_000 },
            {
                role: 'assistant',
                content: [
                    'Git unavailable is expected here.',
                    '',
                    '| Check | Result |',
                    '| :--- | :--- |',
                    '| git | missing |',
                    '| files | readable |'
                ].join('\n'),
                createdAt: dayStart + 10_000,
                metadata: { usage: { promptTokens: 32000, completionTokens: 200, totalTokens: 32200 } }
            }
        ]
    });
}

/**
 * Create one real scheduled job through the gateway so the Automations page
 * has gateway-backed data. `cron_manage` is the same tool the agent uses.
 */
async function seedAutomation(url) {
    const response = await fetch(`${url}/rpc`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 9001,
            method: 'tools.invoke',
            params: {
                sessionId: 'smoke-ws1',
                name: 'cron_manage',
                input: {
                    action: 'create',
                    cron_expr: '5,35 * * * *',
                    prompt: 'Ping the parity workbench status'
                }
            }
        })
    });
    const payload = await response.json();
    if (payload.error) {
        throw new Error(`tools.invoke cron_manage: ${payload.error.message}`);
    }
}
function startModelCatalogServer() {
    return new Promise(resolve => {
        const server = createHttpServer((req, res) => {
            if (req.method === 'POST' && String(req.url).endsWith('/chat/completions')) {
                req.resume();
                res.writeHead(200, { 'content-type': 'application/json' });
                setTimeout(() => res.end(JSON.stringify({
                    id: 'smoke-turn', object: 'chat.completion', choices: [{
                        index: 0, finish_reason: 'stop',
                        message: { role: 'assistant', content: 'Background attention smoke complete.' }
                    }]
                })), 2000);
                return;
            }
            if (String(req.url || '').includes('/models')) {
                res.writeHead(200, { 'content-type': 'application/json' });
                res.end(JSON.stringify({
                    data: [{
                        id: 'deepseek-v4-flash',
                        name: 'DeepSeek V4.1 Flash',
                        context_window: 1048576,
                        max_output_tokens: 393216
                    }]
                }));
                return;
            }
            res.writeHead(404, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ error: 'not found' }));
        });
        server.listen(0, '127.0.0.1', () => {
            resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() });
        });
    });
}

async function main() {
    if (['agent-console.js', 'agent-web-client.js'].some(asset => !existsSync(join(webDir, 'dist', asset)))) {
        console.log('[gate] web bundle missing; running build:web');
        execFileSync('npm', ['run', 'build:web'], { cwd: packageDir, stdio: 'inherit' });
    }
    seedWorkspaces();
    const modelCatalog = await startModelCatalogServer();
    const port = await freePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    const gateway = spawn(process.execPath, [
        cliBin, 'serve',
        '--root', root,
        '--workspace', ws1,
        '--allow-workspace', `${ws2},${ws3}`,
        '--static', webDir,
        '--base-url', modelCatalog.url,
        '--api-key', 'smoke-key',
        '--rate-limit-max', '5000',
        '--port', String(port)
    ], {
        cwd: join(repoDir, 'packages/agents/agent-cli'),
        env: {
            ...process.env,
            HOME: home,
            TSDI_AGENT_BUNDLE: '0',
            TSDI_AGENT_TRANSPILER: 'swc'
        },
        stdio: ['ignore', 'pipe', 'pipe']
    });
    const log = [];
    let gatewayExit;
    gateway.on('exit', code => { gatewayExit = code; });
    gateway.stdout.on('data', chunk => log.push(chunk));
    gateway.stderr.on('data', chunk => log.push(chunk));

    let exitCode = 1;
    try {
        await waitForGateway(baseUrl);
        if (benchmark) {
            const messageCount = Math.max(2, Number(process.env.LONG_SESSION_MESSAGES) || 240);
            const messages = transcript('Long session', messageCount, Date.now() - 4_000_000);
            const response = await fetch(`${baseUrl}/rpc`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'session.import', params: {
                    sessionId: 'long-session-bench', title: 'Long session benchmark', messages
                } })
            });
            const imported = await response.json();
            if (!response.ok || imported.error) throw new Error(imported.error?.message || `HTTP ${response.status}`);
            const env = { ...process.env, TSDI_WEB_URL: baseUrl, LONG_SESSION_WORKSPACE: ws1, HOME: home, TMPDIR: base, LONG_SESSION_MESSAGES: String(messageCount) };
            execFileSync(process.execPath, [join(scriptDir, 'long-session-browser.mjs')], { env, stdio: 'inherit', timeout: 120_000 });
            if (process.env.LONG_SESSION_SKIP_PTY !== '1') {
                execFileSync('python3', [join(repoDir, 'packages/agents/acceptance/long_session_pty.py'), cliBin], {
                    env: { ...env, TSDI_AGENT_BUNDLE: '0', TSDI_AGENT_TRANSPILER: 'swc' }, stdio: 'inherit', timeout: 240_000
                });
            }
            exitCode = 0;
            return;
        }
        await seedSessions(baseUrl);
        await seedAutomation(baseUrl);
        const smokeEnv = {
            ...process.env,
            TSDI_WEB_URL: baseUrl,
            SMOKE_BASELINE_DIR: baselineDir,
            SMOKE_PANEL_PREFS_FIXTURE: '1'
        };
        // The save check changes a project name, which would make later
        // breakpoint screenshots differ from the baseline. Baselines are
        // compared without it; run `smoke:web` directly to exercise saving.
        if (baselineDir) {
            delete smokeEnv.SMOKE_PROJECT_SAVE;
        }
        const smoke = spawn(process.execPath, [join(packageDir, 'scripts/web-smoke.mjs')], {
            cwd: packageDir,
            env: smokeEnv,
            stdio: 'inherit'
        });
        exitCode = await new Promise((resolveExit, reject) => {
            smoke.once('error', reject);
            smoke.once('exit', code => resolveExit(code ?? 1));
        });
    } catch (error) {
        console.error(String(error?.stack || error));
    } finally {
        modelCatalog.close();
        gateway.kill('SIGTERM');
        await new Promise(done => {
            const timer = setTimeout(done, 5000);
            gateway.once('exit', () => { clearTimeout(timer); done(); });
        });
        if (exitCode !== 0) {
            const lastLog = join(tmpdir(), 'tsdi-web-gate-last.log');
            writeFileSync(lastLog, Buffer.concat(log));
            console.error(`gateway log: ${lastLog} (exit ${gatewayExit ?? 'running'})`);
            console.error(Buffer.concat(log).toString('utf8').slice(-4000));
        }
        rmSync(base, { recursive: true, force: true });
    }
    process.exit(exitCode);
}

main();
