import type { WorkflowDesigner } from '../workflow-designer';

export interface WorkflowDocumentTab {
    id: string;
    designer: WorkflowDesigner;
    /** Whether the document exists in the backing store. */
    persisted: boolean;
}

export function resolveWorkflowTabOrder(tabs: WorkflowDocumentTab[], ids: string[]): WorkflowDocumentTab[] {
    if (ids.length !== tabs.length || new Set(ids).size !== tabs.length) {
        return tabs;
    }
    const byId = new Map(tabs.map(tab => [tab.id, tab]));
    const ordered = ids.map(id => byId.get(id));
    return ordered.every(tab => tab !== undefined) ? ordered : tabs;
}
