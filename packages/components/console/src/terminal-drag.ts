import { ConsoleElement, ConsoleNode } from './console';

export function findDragTarget(node: ConsoleNode | undefined, starting: boolean): ConsoleElement | undefined {
    for (let current = node; current; current = current.parentNode ?? undefined) {
        if (!(current instanceof ConsoleElement)) { continue; }
        if (starting && current.matches('[data-no-drag], input, textarea')) { return undefined; }
        if (current.getAttribute('draggable') === 'true' && current.hasEventListener('dragstart')) {
            return current;
        }
    }
    return undefined;
}

export function dispatchDrag(node: ConsoleElement, type: string, relatedTarget?: ConsoleElement): boolean {
    let accepted = false;
    node.dispatchEvent({
        type, target: node, currentTarget: node, relatedTarget,
        preventDefault: () => { accepted = true; }
    } as unknown as Event);
    return accepted;
}
