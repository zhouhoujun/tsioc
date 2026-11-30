/**
 * Redact inline secrets before exposing gateway configuration through the
 * admin API, logs or diagnostics.
 *
 * The gateway still needs the real values at runtime; this helper is for
 * presentation/export only and never mutates the input.
 */
import { isSecretRef } from './secret-ref';

const SECRET_KEYS = new Set([
    'secret',
    'bearerToken',
    'accessToken',
    'refreshToken',
    'password',
    'clientSecret',
    'sessionSecret'
]);

const SECRET_HEADERS = new Set([
    'authorization',
    'proxy-authorization',
    'cookie',
    'set-cookie',
    'x-api-key'
]);

function isPlainObject(value: any): value is Record<string, any> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return false;
    }
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

function redactValue(value: any, seen: WeakMap<object, any>): any {
    if (Array.isArray(value)) {
        const cached = seen.get(value);
        if (cached) {
            return cached;
        }
        const next: any[] = [];
        seen.set(value, next);
        value.forEach(item => next.push(redactValue(item, seen)));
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
        if (SECRET_KEYS.has(key)) {
            next[key] = isSecretRef(current) ? current : '***';
            return;
        }
        if (key === 'apiKey' && isPlainObject(current)) {
            const apiKey = redactValue(current, seen);
            if (Array.isArray(current.keys)) {
                apiKey.keys = current.keys.map(keyValue => isSecretRef(keyValue) ? keyValue : '***');
            }
            next[key] = apiKey;
            return;
        }
        if (key === 'headers' && isPlainObject(current)) {
            const headers: Record<string, any> = {};
            Object.entries(current).forEach(([name, headerValue]) => {
                headers[name] = SECRET_HEADERS.has(name.toLowerCase()) && !isSecretRef(headerValue)
                    ? '***'
                    : redactValue(headerValue, seen);
            });
            next[key] = headers;
            return;
        }
        next[key] = redactValue(current, seen);
    });
    return next;
}

/**
 * Deep-copy `value` with inline credentials replaced by `***`.
 *
 * - `apiKey.keys` becomes `['***']`
 * - keys named `secret`/`bearerToken`/`accessToken`/... become `***`
 * - sensitive header values (`authorization`, `cookie`, ...) become `***`
 */
export function redactGatewaySecrets<T>(value: T): T {
    return redactValue(value, new WeakMap()) as T;
}
