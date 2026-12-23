import { PassThrough } from 'node:stream';
import { Injectable, OnDestroy, Optional } from '@tsdi/ioc';
import { VisualWorkflowService } from '../src/visual/VisualWorkflowService';
import { WorkflowExecutionEvent, WorkflowExecutionSnapshot } from '../src/visual/types';

export interface WorkflowExecutionStreamFrame {
    id: string;
    eventType: string;
    workflowId: string;
    executionId: string;
    timestamp: number;
    snapshot: WorkflowExecutionSnapshot;
}

const MAX_FRAMES = 500;
const MAX_REPLAY_EXECUTIONS = 20;

function safeStringify(value: any): string {
    const seen = new WeakSet<object>();
    return JSON.stringify(value, (_key, current) => {
        if (typeof current === 'bigint') {
            return current.toString();
        }
        if (current && typeof current === 'object') {
            if (seen.has(current)) {
                return '[circular]';
            }
            seen.add(current);
        }
        return current;
    });
}

/**
 * In-process broadcaster for workflow execution events.
 *
 * Every server-side run (manual run, webhook, schedule, deployment/inbound
 * trigger) publishes its live snapshots here. The HTTP endpoint
 * `/api/executions/stream` exposes them as Server-Sent Events so the browser
 * designer can paint node/edge status and wire data flow without polling.
 */
@Injectable()
export class WorkflowExecutionHub implements OnDestroy {
    private readonly frames: WorkflowExecutionStreamFrame[] = [];
    private readonly listeners = new Set<(frame: WorkflowExecutionStreamFrame) => void>();
    private sequence = 0;
    private unsubscribe?: () => void;

    constructor(@Optional() service?: VisualWorkflowService) {
        if (service) {
            this.unsubscribe = service.onExecutionEvent(event => this.publish(event));
        }
    }

    publish(event: WorkflowExecutionEvent): WorkflowExecutionStreamFrame {
        const frame: WorkflowExecutionStreamFrame = {
            id: String(++this.sequence),
            eventType: event.type,
            workflowId: event.workflowId,
            executionId: event.executionId,
            timestamp: event.timestamp,
            snapshot: event.snapshot
        };
        this.frames.push(frame);
        if (this.frames.length > MAX_FRAMES) {
            this.frames.splice(0, this.frames.length - MAX_FRAMES);
        }
        this.listeners.forEach(listener => {
            try {
                listener(frame);
            } catch {
                // A dead subscriber must never break workflow execution.
            }
        });
        return frame;
    }

    recent(workflowId?: string): WorkflowExecutionStreamFrame[] {
        return this.frames.filter(frame => !workflowId || frame.workflowId === workflowId);
    }

    private latestPerExecution(workflowId?: string): WorkflowExecutionStreamFrame[] {
        const latest = new Map<string, WorkflowExecutionStreamFrame>();
        for (let index = this.frames.length - 1; index >= 0; index--) {
            const frame = this.frames[index];
            if (workflowId && frame.workflowId !== workflowId) {
                continue;
            }
            if (!latest.has(frame.executionId)) {
                latest.set(frame.executionId, frame);
                if (latest.size >= MAX_REPLAY_EXECUTIONS) {
                    break;
                }
            }
        }
        return Array.from(latest.values()).reverse();
    }

    /**
     * Open an SSE stream. The returned PassThrough is piped to the HTTP
     * response by the transport; closing the stream removes the listener.
     */
    open(
        headers: Record<string, any> | undefined,
        workflowId?: string
    ): { stream: PassThrough; close: () => void } {
        const stream = new PassThrough();
        const lastEventId = String(headers?.['last-event-id'] ?? headers?.['Last-Event-ID'] ?? '').trim();
        const write = (frame: WorkflowExecutionStreamFrame) => {
            if (workflowId && frame.workflowId !== workflowId) {
                return;
            }
            const payload = `id: ${frame.id}\nevent: execution\ndata: ${safeStringify(frame)}\n\n`;
            if (!stream.destroyed && !stream.writableEnded) {
                stream.write(payload);
            }
        };
        stream.write(`event: connected\ndata: ${JSON.stringify({ workflowId: workflowId || null })}\n\n`);
        if (lastEventId) {
            const index = this.frames.findIndex(frame => frame.id === lastEventId);
            const replay = index >= 0
                ? this.frames.slice(index + 1)
                : this.latestPerExecution(workflowId);
            replay.forEach(write);
        } else {
            this.latestPerExecution(workflowId).forEach(write);
        }
        this.listeners.add(write);
        let closed = false;
        const close = () => {
            if (closed) {
                return;
            }
            closed = true;
            this.listeners.delete(write);
            if (!stream.destroyed) {
                stream.end();
            }
        };
        stream.on('close', close);
        stream.on('error', close);
        return { stream, close };
    }

    onDestroy(): void {
        this.unsubscribe?.();
        this.unsubscribe = undefined;
        this.listeners.clear();
        this.frames.length = 0;
    }
}
