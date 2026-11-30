#!/usr/bin/env node
/**
 * Real-PTY TUI golden gate.
 *
 * Runs the deterministic console renderer under `/usr/bin/script`, strips SGR
 * escape sequences and compares the plain text layout with a committed golden.
 * Set UPDATE_TUI_GOLDEN=1 to refresh the baseline intentionally.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const golden = join(root, 'scripts', 'tui-pty.golden.txt');
const command = 'node -r ts-node/register -r tsconfig-paths/register scripts/pty-golden-runner.ts';
const capture = spawnSync('script', ['-qefc', command, '/dev/null'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
});

if (capture.error) {
    console.error('[TUI-PTY-FAIL] could not spawn `script`:', capture.error.message);
    process.exit(1);
}
if (capture.status !== 0) {
    console.error('[TUI-PTY-FAIL] runner exited with', capture.status);
    console.error(`${capture.stdout || ''}\n${capture.stderr || ''}`.trim());
    process.exit(1);
}

const normalize = value => String(value || '')
    .replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/^\n+|\n+$/g, '') + '\n';

const actual = normalize(capture.stdout);
if (process.env.UPDATE_TUI_GOLDEN === '1' || !existsSync(golden)) {
    writeFileSync(golden, actual, 'utf8');
    console.log(`[TUI-PTY-GOLDEN] wrote ${golden}`);
    process.exit(0);
}
const expected = normalize(readFileSync(golden, 'utf8'));
if (actual !== expected) {
    console.error('[TUI-PTY-FAIL] output drifted from golden');
    const actualLines = actual.split('\n');
    const expectedLines = expected.split('\n');
    const max = Math.max(actualLines.length, expectedLines.length);
    for (let index = 0; index < max; index += 1) {
        if (actualLines[index] !== expectedLines[index]) {
            console.error(`  ${index + 1}: expected ${JSON.stringify(expectedLines[index] ?? '')}`);
            console.error(`  ${index + 1}: received ${JSON.stringify(actualLines[index] ?? '')}`);
        }
    }
    process.exit(1);
}
console.log('[TUI-PTY-OK]');
