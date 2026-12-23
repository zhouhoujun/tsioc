/**
 * Web Worker entry for off-main-thread markdown parsing.
 *
 * Receives `{ id, content, options }` messages and posts back
 * `{ id, lines }` with the parsed MarkdownLine[] result.
 *
 * This worker bundles the pure regex-based markdown parser from
 * AgentMarkdown.ts — no DOM dependencies, safe for Worker scope.
 */

import {
    renderMarkdownLines,
    MarkdownRenderOptions,
    MarkdownLine
} from './Markdown';

/** Incoming message shape from the main thread. */
export interface MarkdownWorkerRequest {
    id: string;
    content: string;
    options?: MarkdownRenderOptions;
}

/** Outgoing message shape back to the main thread. */
export interface MarkdownWorkerResponse {
    id: string;
    lines: MarkdownLine[];
}

// Worker global scope (browser Web Worker API)
declare const self: Worker & typeof globalThis;

self.onmessage = (event: MessageEvent<MarkdownWorkerRequest>): void => {
    const { id, content, options } = event.data;
    try {
        const lines = renderMarkdownLines(content, options);
        const response: MarkdownWorkerResponse = { id, lines };
        self.postMessage(response);
    } catch (err) {
        // Post back empty lines on error so the main thread can fall back to sync
        const response: MarkdownWorkerResponse = { id, lines: [] };
        self.postMessage(response);
    }
};
