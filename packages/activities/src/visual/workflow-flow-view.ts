import { Translator } from '@tsdi/i18n';
import { ActivityResult } from '../activities/Activity';
import {
    EdgeExecutionStatus,
    NodeConnection,
    WorkflowDebugItem,
    WorkflowFlowItem
} from './types';
import { WorkflowLocale, WorkflowNodeRegistry } from './node-registry';
import { nodeStatusLabel } from './workflow-node-status';
import { translateWorkflow } from './i18n';
import type { WorkflowDesigner } from './workflow-designer';

function formatDuration(start?: number, end?: number): string {
    if (!start || !end || end < start) {
        return '';
    }
    const ms = end - start;
    if (ms < 1000) {
        return `${ms} ms`;
    }
    return `${(ms / 1000).toFixed(1)} s`;
}

function formatClock(timestamp?: number): string {
    if (!timestamp) {
        return '';
    }
    const date = new Date(timestamp);
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Per-node outputs of the selected execution for the debug panel. */
export function buildWorkflowDebugItems(
    designer: WorkflowDesigner,
    registry: WorkflowNodeRegistry,
    locale: WorkflowLocale = 'zh-CN',
    translator?: Translator
): WorkflowDebugItem[] {
    const states = designer.execution?.nodeStates;
    if (!states) {
        return [];
    }
    let runtimeStates: Record<string, Record<string, any>> = {};
    try {
        runtimeStates = designer.service?.getNodeRuntimeState(designer.definition.id) || {};
    } catch {
        runtimeStates = {};
    }
    return designer.nodes
        .filter(node => {
            const status = states[node.id]?.status;
            return status === 'success' || status === 'failed' || status === 'cancelled';
        })
        .map(node => {
            const state = states[node.id];
            let resultText = '';
            try {
                resultText = JSON.stringify(state.result?.data ?? state.result ?? null, null, 2);
            } catch {
                resultText = String(state.result?.data ?? '');
            }
            return {
                nodeId: node.id,
                name: node.name,
                typeLabel: registry.nodeLabel(node.type, locale, translator),
                status: state.status,
                statusLabel: nodeStatusLabel(state.status, locale, translator),
                durationLabel: formatDuration(state.startedAt, state.finishedAt),
                resultText,
                errorText: state.error || '',
                stateText: runtimeStates[node.id] && Object.keys(runtimeStates[node.id]).length
                    ? JSON.stringify(runtimeStates[node.id], null, 2)
                    : ''
            };
        });
}

/** Extract the message carried across a wire (Node-RED msg.payload shape). */
export function extractFlowPayload(result?: ActivityResult): { value: any; topic: string } {
    const data = result?.data;
    if (data && typeof data === 'object') {
        const message = (data as any).msg ?? (data as any).message;
        if (message && typeof message === 'object') {
            return {
                value: message.payload !== undefined ? message.payload : message,
                topic: String(message.topic ?? (data as any).topic ?? '')
            };
        }
        if ((data as any).payload !== undefined) {
            return { value: (data as any).payload, topic: String((data as any).topic ?? '') };
        }
        if ((data as any).output !== undefined) {
            return { value: (data as any).output, topic: String((data as any).topic ?? '') };
        }
        if ((data as any).value !== undefined) {
            return { value: (data as any).value, topic: String((data as any).topic ?? '') };
        }
    }
    return { value: data, topic: '' };
}

export function formatFlowPayload(value: any, maxLength = 48): string {
    if (value === undefined || value === null || value === '') {
        return '';
    }
    let text: string;
    if (typeof value === 'string') {
        text = value;
    } else {
        try {
            text = JSON.stringify(value);
        } catch {
            text = String(value);
        }
    }
    text = text.replace(/\s+/g, ' ').trim();
    if (!text) {
        return '';
    }
    return text.length > maxLength ? `${text.slice(0, Math.max(1, maxLength - 1))}…` : text;
}

function flowStatusLabel(
    status: EdgeExecutionStatus,
    locale: WorkflowLocale,
    translator?: Translator
): string {
    const fallback: Record<EdgeExecutionStatus, string> = {
        idle: 'Idle',
        active: 'Flowing',
        traversed: 'Passed',
        skipped: 'Skipped'
    };
    return translateWorkflow(translator, locale, `workflow.flow.${status}`, fallback[status] || status);
}

export interface WorkflowEdgeFlowInput {
    connection: NodeConnection;
    status: EdgeExecutionStatus;
    count: number;
    d: string;
    midX: number;
    midY: number;
    result?: ActivityResult;
    locale: WorkflowLocale;
    translator?: Translator;
}

/** Presentation fields the canvas uses to draw live message flow on one wire. */
export interface WorkflowEdgeFlowView {
    count: number;
    flowLabel: string;
    flowTitle: string;
    flowLabelAttrs: Record<string, string>;
    flowAttrs: Record<string, string>;
    signature: string;
}

export function buildWorkflowEdgeFlow(input: WorkflowEdgeFlowInput): WorkflowEdgeFlowView {
    const { connection, status, count, d, midX, midY, result, locale, translator } = input;
    const extracted = extractFlowPayload(result);
    const preview = formatFlowPayload(extracted.value, 28);
    const statusLabel = flowStatusLabel(status, locale, translator);
    const flowLabel = status === 'traversed' || status === 'active'
        ? (preview ? (count > 1 ? `${preview} ×${count}` : preview) : (count > 1 ? `×${count}` : ''))
        : '';
    let fullPayload = '';
    try {
        fullPayload = extracted.value === undefined ? '' : JSON.stringify(extracted.value, null, 2);
    } catch {
        fullPayload = String(extracted.value ?? '');
    }
    const flowTitle = [
        `${connection.sourceNodeId} → ${connection.targetNodeId}`,
        statusLabel,
        count > 1 ? `×${count}` : '',
        extracted.topic ? `topic: ${extracted.topic}` : '',
        fullPayload
    ].filter(Boolean).join('\n');
    const flowAttrs: Record<string, string> = {
        class: `workflow-edge-flow workflow-edge-flow-${status}`,
        'data-edge-id': connection.id,
        'data-status': status,
        d
    };
    const flowLabelAttrs: Record<string, string> = {
        class: 'workflow-edge-flow-label',
        'data-edge-id': connection.id,
        'data-flow': flowLabel,
        x: String(midX),
        y: String(midY + 12),
        'text-anchor': 'middle'
    };
    const signature = [
        connection.id, d, status, count, flowLabel, extracted.topic, fullPayload
    ].join('\u0001');
    return { count, flowLabel, flowTitle, flowLabelAttrs, flowAttrs, signature };
}

/** Per-wire data flow list for the Node-RED style debug/messages panel. */
export function buildWorkflowFlowItems(
    designer: WorkflowDesigner,
    registry: WorkflowNodeRegistry | undefined,
    locale: WorkflowLocale = 'zh-CN',
    translator?: Translator
): WorkflowFlowItem[] {
    const execution = designer?.execution;
    const edgeStates = execution?.edgeStates;
    if (!execution || !edgeStates) {
        return [];
    }
    const nodes = new Map((designer.nodes || []).map(node => [node.id, node]));
    const connections = designer.connections || designer.definition?.connections || [];
    const items: WorkflowFlowItem[] = [];
    connections.forEach(connection => {
        const state = edgeStates[connection.id];
        if (!state || state.status === 'idle') {
            return;
        }
        const source = nodes.get(connection.sourceNodeId);
        const target = nodes.get(connection.targetNodeId);
        const sourceState = execution.nodeStates?.[connection.sourceNodeId];
        const extracted = extractFlowPayload(sourceState?.result);
        const preview = formatFlowPayload(extracted.value, 120);
        let payloadText = '';
        if (extracted.value !== undefined && extracted.value !== null) {
            try {
                payloadText = JSON.stringify(extracted.value, null, 2);
            } catch {
                payloadText = String(extracted.value);
            }
        }
        const status = state.status;
        items.push({
            connectionId: connection.id,
            sourceNodeId: connection.sourceNodeId,
            targetNodeId: connection.targetNodeId,
            sourceName: source?.name || connection.sourceNodeId,
            targetName: target?.name || connection.targetNodeId,
            sourceTypeLabel: source && registry ? registry.nodeLabel(source.type, locale, translator) : (source?.type || ''),
            targetTypeLabel: target && registry ? registry.nodeLabel(target.type, locale, translator) : (target?.type || ''),
            status,
            statusLabel: flowStatusLabel(status, locale, translator),
            count: Math.max(0, Number(state.count) || 0),
            topic: extracted.topic,
            payloadText,
            payloadPreview: preview,
            timeLabel: formatClock(state.traversedAt),
            timestamp: state.traversedAt || 0
        });
    });
    return items.sort((left, right) =>
        (left.timestamp || 0) - (right.timestamp || 0)
        || left.connectionId.localeCompare(right.connectionId)
    );
}
