import * as fs from 'node:fs';

const ENV_PREFIX = 'env:';
const FILE_PREFIX = 'file:';
const VAULT_PREFIX = 'vault:';

export type GatewaySecretResolver = (reference: string) => string | undefined;

/** True for explicit secret references (`env:`, `file:`, `vault:`). */
export function isSecretRef(value: unknown): value is string {
    return typeof value === 'string'
        && (value.startsWith(ENV_PREFIX) || value.startsWith(FILE_PREFIX) || value.startsWith(VAULT_PREFIX));
}

function readEnv(name: string): string {
    const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
    const value = env?.[name];
    if (value == null) {
        throw new Error(`Secret reference ${ENV_PREFIX}${name} is not set`);
    }
    return value;
}

function readFile(file: string): string {
    return fs.readFileSync(file, 'utf-8').replace(/\r?\n$/, '');
}

/** Resolve one explicit secret reference. */
export function resolveSecretRef(value: string, resolver?: GatewaySecretResolver): string {
    if (value.startsWith(ENV_PREFIX)) {
        return readEnv(value.slice(ENV_PREFIX.length));
    }
    if (value.startsWith(FILE_PREFIX)) {
        return readFile(value.slice(FILE_PREFIX.length));
    }
    if (value.startsWith(VAULT_PREFIX)) {
        if (!resolver) {
            throw new Error(`Secret reference ${value} requires GatewayOptions.secretResolver`);
        }
        const resolved = resolver(value);
        if (resolved == null) {
            throw new Error(`Secret reference ${value} was not resolved`);
        }
        return resolved;
    }
    return value;
}

/**
 * Deep-resolve explicit secret references in route/rule configuration.
 *
 * Only strings with an explicit prefix are touched; ordinary payload/header
 * values are preserved. Used at route-table compile time, never per request.
 */
export function resolveGatewaySecretRefs<T>(value: T, resolver?: GatewaySecretResolver): T {
    return resolveValue(value, resolver, new WeakMap()) as T;
}

function isPlainObject(value: any): value is Record<string, any> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return false;
    }
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

function resolveValue(value: any, resolver: GatewaySecretResolver | undefined, seen: WeakMap<object, any>): any {
    if (typeof value === 'string') {
        return isSecretRef(value) ? resolveSecretRef(value, resolver) : value;
    }
    if (Array.isArray(value)) {
        const cached = seen.get(value);
        if (cached) {
            return cached;
        }
        const next: any[] = [];
        seen.set(value, next);
        value.forEach(item => next.push(resolveValue(item, resolver, seen)));
        return next;
    }
    if (!isPlainObject(value)) {
        return value;
    }
    const cached = seen.get(value);
    if (cached) {
        return cached;
    }
    const next: Record<string, any> = {};
    seen.set(value, next);
    Object.entries(value).forEach(([key, current]) => {
        next[key] = resolveValue(current, resolver, seen);
    });
    return next;
}
