import type {
    IVisualWorkflowNode,
    VisualWorkflowDefinition,
    WorkflowEnvVar,
    WorkflowGroup
} from './types';

/** Validation issue for one environment-variable row. */
export interface WorkflowEnvIssue {
    index: number;
    name: string;
    kind: 'name-required' | 'invalid-name' | 'duplicate-name';
    message: string;
}

const ENV_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const ENV_TOKEN = /\$\{([A-Za-z_$][A-Za-z0-9_$]*)\}/g;

function toEnvValue(value: any): string {
    if (value === undefined || value === null) {
        return '';
    }
    if (typeof value === 'string') {
        return value;
    }
    if (typeof value === 'object') {
        try {
            return JSON.stringify(value);
        } catch {
            return String(value);
        }
    }
    return String(value);
}

/** Raw rows (including blank drafts) in a uniform array shape. */
function rawEnvRows(input: unknown): Array<{ name: any; value: any }> {
    if (Array.isArray(input)) {
        return input.map(item => ({
            name: item && typeof item === 'object' ? (item as any).name : '',
            value: item && typeof item === 'object' ? (item as any).value : ''
        }));
    }
    if (input && typeof input === 'object') {
        return Object.keys(input as Record<string, any>).map(name => ({
            name,
            value: (input as Record<string, any>)[name]
        }));
    }
    return [];
}

/**
 * Normalize environment variables from either the ordered `{name, value}` list
 * stored in documents or a plain object map. Blank-name rows are dropped.
 */
export function normalizeWorkflowEnv(input: unknown): WorkflowEnvVar[] {
    const result: WorkflowEnvVar[] = [];
    for (const row of rawEnvRows(input)) {
        const name = String(row.name ?? '').trim();
        if (!name) {
            continue;
        }
        result.push({ name, value: toEnvValue(row.value) });
    }
    return result;
}

/** Validate names and duplicates before saving a list of rows. */
export function validateWorkflowEnv(input: unknown): WorkflowEnvIssue[] {
    const issues: WorkflowEnvIssue[] = [];
    const seen = new Set<string>();
    rawEnvRows(input).forEach((row, index) => {
        const name = String(row.name ?? '').trim();
        const value = String(row.value ?? '');
        if (!name && !value.trim()) {
            return;
        }
        if (!name) {
            issues.push({ index, name, kind: 'name-required', message: 'Environment variable needs a name.' });
            return;
        }
        if (!ENV_NAME.test(name)) {
            issues.push({
                index,
                name,
                kind: 'invalid-name',
                message: `Invalid variable name "${name}". Use letters, digits, _ or $, and do not start with a digit.`
            });
            return;
        }
        if (seen.has(name)) {
            issues.push({ index, name, kind: 'duplicate-name', message: `Duplicate variable name "${name}".` });
            return;
        }
        seen.add(name);
    });
    return issues;
}

/** Resolve `${NAME}` references against the current environment values. */
export function resolveWorkflowEnvValue(value: any, scope: Record<string, any>): any {
    if (typeof value !== 'string' || !value.includes('${')) {
        return value;
    }
    let text = value;
    for (let pass = 0; pass < 10; pass++) {
        let changed = false;
        text = text.replace(ENV_TOKEN, (match, name) => {
            if (Object.prototype.hasOwnProperty.call(scope, name)) {
                const resolved = scope[name];
                if (resolved !== undefined && resolved !== null) {
                    changed = true;
                    return typeof resolved === 'string' ? resolved : toEnvValue(resolved);
                }
            }
            return match;
        });
        if (!changed) {
            break;
        }
    }
    return text;
}

/** Merge raw typed values (global-config) while expanding string references. */
export function applyWorkflowEnvValues(
    base: Record<string, any>,
    values: Record<string, any>
): Record<string, any> {
    const result: Record<string, any> = { ...base };
    for (const key of Object.keys(values || {})) {
        result[key] = resolveWorkflowEnvValue(values[key], result);
    }
    return result;
}

/** Apply ordered env entries on top of `base`, expanding references per row. */
export function applyWorkflowEnvEntries(
    base: Record<string, any>,
    entries: unknown
): Record<string, any> {
    const values: Record<string, any> = { ...base };
    for (const entry of normalizeWorkflowEnv(entries)) {
        values[entry.name] = resolveWorkflowEnvValue(entry.value, values);
    }
    return values;
}

/** Environment scope with Node-RED style `get`/`has` helpers kept non-enumerable. */
export function createWorkflowEnvScope(values: Record<string, any>): Record<string, any> {
    const env: Record<string, any> = { ...values };
    Object.defineProperty(env, 'get', {
        value: (key: string) => env[key],
        enumerable: false
    });
    Object.defineProperty(env, 'has', {
        value: (key: string) => Object.prototype.hasOwnProperty.call(env, key),
        enumerable: false
    });
    return env;
}

/** Enumerable values from an existing env scope (drops `get`/`has`). */
export function workflowEnvValues(env: any): Record<string, any> {
    const values: Record<string, any> = {};
    if (!env || typeof env !== 'object') {
        return values;
    }
    Object.keys(env).forEach(key => {
        values[key] = env[key];
    });
    return values;
}

/** Values declared by `global-config` nodes for the requested scope. */
export function workflowGlobalConfigValues(
    definition: VisualWorkflowDefinition | undefined,
    scope: 'env' | 'global'
): Record<string, any> {
    const values: Record<string, any> = {};
    (definition?.nodes || []).forEach(node => {
        if (node.type !== 'global-config') {
            return;
        }
        const config = node.config || {};
        if (String(config.scope || 'env') !== scope) {
            return;
        }
        const declared = config.values;
        if (declared && typeof declared === 'object' && !Array.isArray(declared)) {
            Object.assign(values, declared);
        }
    });
    return values;
}

/** Base `env` scope for an execution: host < global-config < flow env. */
export function workflowEnvironmentScope(
    options: { hostEnv?: Record<string, any>; contextEnv?: Record<string, any>; definition?: VisualWorkflowDefinition }
): Record<string, any> {
    let values: Record<string, any> = {
        ...(options.hostEnv || {}),
        ...(options.contextEnv || {})
    };
    values = applyWorkflowEnvValues(values, workflowGlobalConfigValues(options.definition, 'env'));
    values = applyWorkflowEnvEntries(values, options.definition?.env);
    return createWorkflowEnvScope(values);
}

/**
 * Merge group and node-level env entries over the run env for one node.
 * Flows keep a shared scope; only nodes that actually declare overrides pay
 * for a derived scope.
 */
export function withNodeWorkflowEnv(
    context: Record<string, any>,
    definition: VisualWorkflowDefinition | undefined,
    node: IVisualWorkflowNode
): Record<string, any> {
    const groups = (definition?.groups || []).filter(group => (group.nodeIds || []).includes(node.id));
    const nodeEnv = node?.config?.env;
    const hasGroupEnv = groups.some(group => normalizeWorkflowEnv(group.env).length > 0);
    const hasNodeEnv = normalizeWorkflowEnv(nodeEnv).length > 0;
    if (!hasGroupEnv && !hasNodeEnv) {
        return context;
    }
    let values = workflowEnvValues(context?.env);
    for (const group of groups) {
        values = applyWorkflowEnvEntries(values, group.env);
    }
    if (hasNodeEnv) {
        values = applyWorkflowEnvEntries(values, nodeEnv);
    }
    const env = createWorkflowEnvScope(values);
    // Proxy keeps writes (msg/payload/initialize) on the shared context while
    // exposing the derived env only to this node.
    return new Proxy(context, {
        get(target, key) {
            return key === 'env' ? env : Reflect.get(target, key, target);
        },
        set(target, key, value) {
            return Reflect.set(target, key, value, target);
        }
    });
}

/**
 * Apply a subflow instance's env overrides over the child definition's own env
 * entries. Existing names keep their position; new names are appended.
 */
export function withWorkflowEnvOverride(
    definition: VisualWorkflowDefinition,
    override: unknown
): VisualWorkflowDefinition {
    const overrides = normalizeWorkflowEnv(override);
    if (!overrides.length) {
        return definition;
    }
    const merged: WorkflowEnvVar[] = normalizeWorkflowEnv(definition.env);
    for (const entry of overrides) {
        const index = merged.findIndex(item => item.name === entry.name);
        if (index >= 0) {
            merged[index] = entry;
        } else {
            merged.push(entry);
        }
    }
    return { ...definition, env: merged };
}

function envIssuesFor(input: unknown): WorkflowEnvIssue[] {
    return validateWorkflowEnv(input);
}

/**
 * Validation messages for flow, group and node env entries, shaped for
 * `WorkflowDesigner.validate()`.
 */
export function workflowEnvValidationErrors(definition: VisualWorkflowDefinition): string[] {
    const errors: string[] = [];
    const prefix = (message: string) => `Environment variables · ${message}`;
    for (const issue of envIssuesFor(definition.env)) {
        errors.push(`${prefix('Workflow')} · ${issue.message}`);
    }
    for (const group of definition.groups || []) {
        for (const issue of envIssuesFor(group.env)) {
            errors.push(`${prefix(`Group "${group.name || group.id}"`)} · ${issue.message}`);
        }
    }
    for (const node of definition.nodes || []) {
        const env = (node.config as Record<string, any> | undefined)?.env;
        if (env === undefined) {
            continue;
        }
        for (const issue of envIssuesFor(env)) {
            errors.push(`${prefix(node.name || node.id)} · ${issue.message}`);
        }
    }
    return errors;
}

/** Normalize all flow/group env declarations on a document. */
export function normalizeWorkflowDefinitionEnv(
    definition: VisualWorkflowDefinition
): { env?: WorkflowEnvVar[]; groups?: WorkflowGroup[] } {
    const env = normalizeWorkflowEnv(definition.env);
    const hasGroups = Array.isArray(definition.groups);
    const groups = hasGroups
        ? definition.groups!.map(group => {
            const groupEnv = normalizeWorkflowEnv(group.env);
            const { env: _previous, ...rest } = group;
            return groupEnv.length ? { ...rest, env: groupEnv } : rest;
        })
        : undefined;
    return {
        ...(env.length ? { env } : {}),
        ...(hasGroups ? { groups } : {})
    };
}
