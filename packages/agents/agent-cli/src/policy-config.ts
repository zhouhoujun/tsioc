import * as fs from 'fs';
import * as path from 'path';
import type { PermissionRule } from '@tsdi/agent';

/**
 * Organization/global policy rules. They live outside project configuration so
 * a repository cannot allow what an operator denied. `policies.json` accepts
 * either an array or `{ "policies": [...] }` / `{ "permissions": [...] }`.
 *
 * Policy rules are deny-only: an `allow` or `ask` from this file is coerced to
 * `deny` so the file can never grant access by mistake.
 */
export function sanitizePolicyRules(value: unknown): PermissionRule[] {
    const source = Array.isArray(value)
        ? value
        : Array.isArray((value as any)?.policies)
            ? (value as any).policies
            : Array.isArray((value as any)?.permissions)
                ? (value as any).permissions
                : [];
    const rules: PermissionRule[] = [];
    for (const entry of source) {
        if (!entry || typeof entry !== 'object') {
            continue;
        }
        const action = String((entry as any).action || '').trim();
        if (!action) {
            continue;
        }
        const resource = String((entry as any).resource ?? '*').trim() || '*';
        rules.push({ action, resource, effect: 'deny', from: 'policy' });
    }
    return rules;
}

function readPolicyFile(file: string): PermissionRule[] {
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        return sanitizePolicyRules(parsed);
    } catch {
        // A missing or malformed policy file means "no global policy".
        return [];
    }
}

/**
 * Load policy rules from the agent root and workspace. Workspace rules come
 * last; since every rule is a deny, order only affects inspection output.
 */
export function resolvePolicyRules(workspace?: string, root?: string): PermissionRule[] {
    const files: string[] = [];
    const agentRoot = String(root || '').trim();
    if (agentRoot) {
        files.push(path.join(path.resolve(agentRoot), 'policies.json'));
    }
    const dir = String(workspace || '').trim();
    if (dir) {
        files.push(path.join(path.resolve(dir), '.tsdi-agent', 'policies.json'));
    }
    return files.flatMap(readPolicyFile);
}
