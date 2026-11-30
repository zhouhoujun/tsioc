import { GatewayRouteOptions } from '@tsdi/gateway';
import type { VisualWorkflowDefinition } from '@tsdi/activities';

const REDACTED = '***';

function routeKey(route: GatewayRouteOptions): string {
    return `${route.path}:${route.service ?? ''}`;
}

function isPlainObject(value: any): value is Record<string, any> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return false;
    }
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

export function mergeRedactedSecrets<T>(
    next: T,
    previous: T | undefined,
    label = 'secret'
): { value: T; errors: string[] } {
    const errors: string[] = [];
    const value = restoreValue(next, previous, label, errors) as T;
    return { value, errors };
}

function restoreValue(next: any, previous: any, path: string, errors: string[]): any {
    if (next === REDACTED) {
        if (previous === undefined || previous === null) {
            errors.push(`redacted ${path} has no existing value`);
            return next;
        }
        return previous;
    }
    if (Array.isArray(next)) {
        if (next.length === 1 && next[0] === REDACTED) {
            if (!Array.isArray(previous)) {
                errors.push(`redacted ${path} has no existing value`);
                return next;
            }
            return previous;
        }
        return next.map((item, index) => restoreValue(item, previous?.[index], `${path}[${index}]`, errors));
    }
    if (isPlainObject(next)) {
        const result: Record<string, any> = {};
        Object.entries(next).forEach(([key, value]) => {
            result[key] = restoreValue(value, previous?.[key], `${path}.${key}`, errors);
        });
        return result;
    }
    return next;
}

/**
 * The admin UI edits the redacted route table returned by `/state`. Restore
 * `***` placeholders from the live table before applying, so a normal edit
 * cannot overwrite real API keys/signatures/headers with the redaction marker.
 *
 * New routes that still contain a placeholder are rejected: the operator must
 * provide the real secret (or a future `SecretRef`).
 */
export function mergeRedactedRouteSecrets(
    routes: GatewayRouteOptions[],
    current: GatewayRouteOptions[]
): { routes: GatewayRouteOptions[]; errors: string[] } {
    const existing = new Map(current.map(route => [routeKey(route), route]));
    const errors: string[] = [];
    const merged = routes.map(route => {
        const previous = existing.get(routeKey(route));
        return restoreValue(route, previous, routeKey(route), errors);
    });
    return { routes: merged, errors };
}


/**
 * Restore redacted secrets in a visual rule workflow by node id. UI edits keep
 * node ids stable, so a normal edit cannot overwrite a real header/credential
 * with `***`.
 */
export function mergeRedactedRuleDefinition(
    next: VisualWorkflowDefinition,
    previous: VisualWorkflowDefinition | undefined
): { definition: VisualWorkflowDefinition; errors: string[] } {
    const errors: string[] = [];
    const nodes = (next.nodes ?? []).map(node => {
        if (!node.config) {
            return node;
        }
        const before = previous?.nodes?.find(item => item.id === node.id);
        const merged = mergeRedactedSecrets(node.config, before?.config, `nodes.${node.id}.config`);
        errors.push(...merged.errors);
        return { ...node, config: merged.value };
    });
    return { definition: { ...next, nodes }, errors };
}
