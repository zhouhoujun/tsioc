import { Translator } from '@tsdi/i18n';
import { translateWorkflow } from './i18n';
import type { IVisualWorkflowNode, NodeConnection, VisualWorkflowDefinition } from './types';
import type { WorkflowLocale, WorkflowNodeRegistry } from './node-registry';

/**
 * Build the default editor document: start → task → condition → branches → end.
 * Generated through the same public designer API so it is a valid user flow.
 */
export function createDefaultWorkflowDefinition(
    registry: WorkflowNodeRegistry,
    locale: WorkflowLocale = 'zh-CN',
    translator?: Translator
): VisualWorkflowDefinition {
    const t = (key: string, fallback: string): string =>
        translateWorkflow(translator, locale, `workflow.demo.${key}`, fallback);
    const make = (type: IVisualWorkflowNode['type'], id: string, name: string, x: number, y: number, config?: Record<string, any>) =>
        registry.createNode(type, { x, y }, { id, name, config });

    const start = make('start', 'start_1', t('start', 'Start'), 80, 220);
    const fetch = make('task', 'task_1', t('loadInput', 'Load input'), 330, 220, {
        action: 'loadInput',
        result: { approved: true }
    });
    const condition = make('condition', 'condition_1', t('approved', 'Approved?'), 590, 220, {
        field: 'approved',
        operator: 'truthy'
    });
    const approve = make('task', 'task_2', t('approve', 'Approve'), 850, 120, {
        result: { approved: true }
    });
    const reject = make('task', 'task_3', t('reject', 'Reject'), 850, 320, {
        result: { approved: false }
    });
    const end = make('end', 'end_1', t('end', 'End'), 1110, 220);

    const connection = (id: string, source: string, sourcePort: string, target: string): NodeConnection => ({
        id,
        sourceNodeId: source,
        sourcePort,
        targetNodeId: target,
        targetPort: 'in'
    });

    return {
        id: 'workflow_demo',
        name: t('name', 'Approval workflow'),
        description: t('description', 'Drag nodes, connect ports, run it, and inspect the live path.'),
        version: '1.0.0',
        nodes: [start, fetch, condition, approve, reject, end],
        connections: [
            connection('conn_1', 'start_1', 'out', 'task_1'),
            connection('conn_2', 'task_1', 'out', 'condition_1'),
            connection('conn_3', 'condition_1', 'true', 'task_2'),
            connection('conn_4', 'condition_1', 'false', 'task_3'),
            connection('conn_5', 'task_2', 'out', 'end_1'),
            connection('conn_6', 'task_3', 'out', 'end_1')
        ],
        metadata: {
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        }
    };
}

/**
 * Blank document used by the tab bar's `+` action. Unlike the starter example
 * it contains no nodes or connections, so the canvas shows the onboarding hint
 * until the user adds the first node.
 */
export function createBlankWorkflowDefinition(
    locale: WorkflowLocale = 'zh-CN',
    name?: string
): VisualWorkflowDefinition {
    const now = new Date().toISOString();
    return {
        id: 'workflow_new',
        name: name || 'New workflow',
        description: '',
        version: '1.0.0',
        nodes: [],
        connections: [],
        metadata: {
            createdAt: now,
            updatedAt: now
        }
    };
}
