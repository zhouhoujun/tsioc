import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectWidgetCatalog } from '../catalog/collect';

const ROOT = join(__dirname, '..');
const nodeFs = {
    listDirectories: (root: string): string[] => readdirSync(root, { withFileTypes: true })
        .filter(entry => entry.isDirectory())
        .map(entry => entry.name),
    listFiles: (root: string): string[] => readdirSync(root, { withFileTypes: true })
        .filter(entry => entry.isFile())
        .map(entry => entry.name),
    exists: (path: string): boolean => existsSync(path),
    readText: (path: string): string => readFileSync(path, 'utf8')
};

/**
 * Callback-shaped inputs that are *decisions*, not events: the caller returns
 * a value that changes what the widget does next. Everything else that reports
 * "something happened" must be an `EventEmitter` output so hosts subscribe
 * instead of assigning callbacks.
 */
const DECISION_ACTIONS = new Set([
    'beforeCloseAction',
    'beforeLeaveAction',
    'editValidateAction',
    'keyDownAction',
    'highlightAction'
]);

@Suite('common widget event outputs')
export class CommonWidgetEventOutputsTest {
    @Test('event-named attributes are EventEmitter outputs, never callbacks')
    eventOutputs() {
        const entries = collectWidgetCatalog(nodeFs as any, ROOT);
        const offenders: string[] = [];
        for (const entry of entries) {
            for (const attribute of entry.attributes) {
                if (!/Action$/.test(attribute.name)) {
                    continue;
                }
                const isEmitter = String(attribute.default || '').includes('EventEmitter');
                if (isEmitter || DECISION_ACTIONS.has(attribute.name)) {
                    continue;
                }
                // A boolean/string attribute may legitimately end in "Action"
                // (for example `showActions`); only function types are events.
                if (String(attribute.type || '').includes('=>')) {
                    offenders.push(`${entry.name}.${attribute.name} (${attribute.type})`);
                }
            }
        }
        expect(offenders).toEqual([]);
    }

    @Test('decision callbacks stay a closed allowlist')
    decisionCallbacks() {
        const entries = collectWidgetCatalog(nodeFs as any, ROOT);
        const seen = new Set<string>();
        for (const entry of entries) {
            for (const attribute of entry.attributes) {
                if (DECISION_ACTIONS.has(attribute.name)) {
                    seen.add(attribute.name);
                }
            }
        }
        expect([...seen].sort()).toEqual([...DECISION_ACTIONS].sort());
    }
}
