import { WorkflowStatusModel, WorkflowToolbarModel } from '../types';

/** Stable empty logs list so `@Computed` getters do not allocate per read. */
export const EMPTY_LOGS: any[] = [];

/** Compare a model cache key without building a string per read. */
export function sameModelKey(previous: any[], next: any[]): boolean {
    if (previous === next) {
        return true;
    }
    if (!previous || !next || previous.length !== next.length) {
        return false;
    }
    for (let index = 0; index < next.length; index++) {
        if (previous[index] !== next[index]) {
            return false;
        }
    }
    return true;
}

/** Placeholder before the host binds the `designer` input. */
export function emptyToolbarModel(): WorkflowToolbarModel {
    return {
        name: '',
        nodeCount: 0,
        connectionCount: 0,
        hasSelection: false,
        canUndo: false,
        canRedo: false,
        canResume: false,
        running: false,
        zoomLabel: '100%',
        statusLabel: '',
        scheduling: false
    };
}

/** Placeholder before the host binds the `designer` input. */
export function emptyStatusModel(): WorkflowStatusModel {
    return {
        message: '',
        error: '',
        running: false,
        nodeCount: 0,
        selectedLabel: '',
        zoomLabel: '100%',
        executionLabel: '',
        progress: 0
    };
}
