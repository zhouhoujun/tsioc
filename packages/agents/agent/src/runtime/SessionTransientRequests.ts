import type { ModelRequest } from '../model/ModelRequest';
import type { ModelResponse } from '../model/ModelResponse';

export interface SessionTransientRequestHost {
    buildRequest(sessionId: string, query: string): Promise<ModelRequest>;
    complete(request: ModelRequest): Promise<ModelResponse>;
}

/**
 * Model requests that reuse the session context without adding turns to the
 * persisted conversation (side questions and warming keep-alives).
 */
export class SessionTransientRequests {
    constructor(private readonly host: SessionTransientRequestHost) {
    }

    async askSideQuestion(sessionId: string, question: string): Promise<string> {
        const text = String(question || '').trim();
        if (!text) {
            return '';
        }
        const request = await this.build(sessionId, text);
        const response = await this.host.complete(request);
        return String(response.message || '').trim();
    }

    async warm(sessionId: string, prompt: string): Promise<ModelResponse> {
        const request = await this.build(sessionId, String(prompt || '').trim() || 'OK');
        return this.host.complete(request);
    }

    /** Context without tools; the transient message never enters history. */
    private async build(sessionId: string, text: string): Promise<ModelRequest> {
        const request = await this.host.buildRequest(sessionId, text);
        request.tools = [];
        request.messages = [
            ...request.messages,
            {
                id: `transient-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
                role: 'user',
                content: text,
                createdAt: Date.now()
            }
        ];
        return request;
    }
}
