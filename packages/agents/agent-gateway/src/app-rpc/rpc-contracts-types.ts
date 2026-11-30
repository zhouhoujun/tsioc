import type { AppRpcRequestContext } from '../contracts/AppRpc';

/** Narrow runtime surface used by descriptor handlers (no `any` ctx bag). */
export interface AgentRpcRuntime {
    listPermissionRules?(sessionId?: string): any[];
    inspectPermission?(toolName: string, input: any, sessionId?: string): any;
    listArtifacts?(sessionId: string): Promise<any[]>;
    getArtifact?(sessionId: string, id: string): Promise<any>;
    stageSessionRevert?(sessionId: string, messageId: string, paths?: string[]): any;
    clearStagedSessionRevert?(sessionId: string): any;
    commitStagedSessionRevert?(sessionId: string): any;
    plugins?: { list?(): any[]; setEnabled?(id: string, enabled: boolean): Promise<boolean> };
}

export interface AgentRpcContractContext {
    params: any;
    context: AppRpcRequestContext;
    runtime: AgentRpcRuntime;
    /** Server host for contracts that need session access/inbox/approval surfaces. */
    host?: any;
    authorize(sessionId: string): Promise<void>;
}

export interface AgentRpcSchema {
    type: 'object';
    properties?: Record<string, { type: string; description?: string }>;
    required?: string[];
}

export interface AgentRpcContract {
    method: string;
    /** Short description for capabilities/inspection. */
    description: string;
    /** P3.2: machine-readable params/result schemas (generated into app.capabilities). */
    paramsSchema?: AgentRpcSchema;
    resultSchema?: AgentRpcSchema;
    handler(input: AgentRpcContractContext): Promise<any> | any;
}
