import { RNode } from '../renderer/Node';

/**
 * Root nodes produced by a component's own host view.
 *
 * A component can render synchronously while its host element is still being
 * bound by the parent view (notably with precompiled/AOT templates, where no
 * compilation await happens first). Those nodes belong to the component view
 * and are bound with the component instance; the parent view must not walk
 * into them, otherwise parent-scope bindings are registered on component
 * internals (for example a tab row binding an inner input handler).
 */
const COMPONENT_VIEW_CONTENT = new WeakSet<object>();

export function markComponentViewContent(nodes: RNode[]): void {
    nodes.forEach(node => {
        if (node && typeof node === 'object') {
            COMPONENT_VIEW_CONTENT.add(node as object);
        }
    });
}

export function isComponentViewContent(node: RNode): boolean {
    return !!node && typeof node === 'object' && COMPONENT_VIEW_CONTENT.has(node as object);
}
