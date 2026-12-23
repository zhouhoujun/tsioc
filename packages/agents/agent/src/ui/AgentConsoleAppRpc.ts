import type { Observable } from 'rxjs';
import { token } from '@tsdi/ioc';

export interface AgentConsoleAppRpc {
    request(method: string, params?: any, context?: any): Promise<any>;
    /** Cold Observable form of a unary request; optional for existing adapters. */
    request$?(method: string, params?: any, context?: any): Observable<any>;
    stream?(method: string, params?: any, context?: any): AsyncGenerator<any, void, void>;
}

export const AGENT_CONSOLE_APP_RPC = token<AgentConsoleAppRpc>('AGENT_CONSOLE_APP_RPC');
