import { token, HandlerLike } from '@tsdi/ioc';
import { FilterLike, GuardLike, InterceptorLike, RunContext } from '@tsdi/core';
import { AgentOptions } from './options';
import { AgentCapabilityBundle, AgentTool } from './tools/AgentTool';
import { AgentTurnResult } from './runtime/AgentTurnResult';
import { AgentTurnInput } from './runtime/AgentTurnInput';

export const AGENT_OPTIONS = token<AgentOptions>('AGENT_OPTIONS');
export const AGENT_TOOLS = token<AgentTool[]>('AGENT_TOOLS');
export const AGENT_TURN_BACKENDS = token<HandlerLike<AgentTurnInput, Promise<AgentTurnResult>, RunContext>[]>('AGENT_TURN_BACKENDS');
export const AGENT_TURN_GUARDS = token<GuardLike<AgentTurnInput, RunContext>[]>('AGENT_TURN_GUARDS');
export const AGENT_TURN_INTERCEPTORS = token<InterceptorLike<AgentTurnInput, Promise<AgentTurnResult>, RunContext>[]>('AGENT_TURN_INTERCEPTORS');
export const AGENT_TURN_FILTERS = token<FilterLike<AgentTurnInput, Promise<AgentTurnResult>, RunContext>[]>('AGENT_TURN_FILTERS');
export const AGENT_PROMPT_SECTIONS = token<import('./prompt/PromptSection').PromptSection[]>('AGENT_PROMPT_SECTIONS');
export const AGENT_TOOL_BUNDLES = token<AgentCapabilityBundle[]>('AGENT_TOOL_BUNDLES');
export const AGENT_SANDBOX_RUNTIME = token<import('./harness/sandbox-exec').SandboxRuntimeContext>('AGENT_SANDBOX_RUNTIME');

/** G88: Optional provider of MCP server instructions captured from `initialize` responses. */
export const MCP_SERVER_INSTRUCTIONS = token<Array<{ serverId: string; instructions: string }>>('MCP_SERVER_INSTRUCTIONS');

/**
 * Optional workspace-trust resolver. When an application provides it, mutating
 * tools are denied for workspaces that are not trusted, so `doctor`'s
 * "untrusted workspaces run read-only" contract is actually enforced.
 */
export interface AgentWorkspaceTrustResolver {
    isTrusted(workspace: string): boolean;
    trust?(workspace: string): void;
    untrust?(workspace: string): boolean;
}
export const AGENT_WORKSPACE_TRUST = token<AgentWorkspaceTrustResolver>('AGENT_WORKSPACE_TRUST');

import type { AgentTelemetry } from './harness/AgentTelemetry';
export const AGENT_TELEMETRY = token<AgentTelemetry>('AGENT_TELEMETRY');

/** P3.3: host-provided workspace environment (local/remote). */
export const AGENT_ENVIRONMENT = token<import('./environment/AgentEnvironment').AgentEnvironment>('AGENT_ENVIRONMENT');

/** P2.2: optional provider-native compaction implementation. */
export const AGENT_NATIVE_COMPACTION = token<import('./context/NativeCompactionProvider').AgentNativeCompactionProvider>('AGENT_NATIVE_COMPACTION');

/**
 * Optional bridge to the MCP runtime (provided by `@tsdi/agent-tools`).
 *
 * The agent package cannot import the MCP client registry (it lives in the
 * tools layer), so the runtime reaches live MCP control through this token:
 * reconnect resets client/tool caches, replaceServers applies edited server
 * configs and reports whether static manifest tools (which require an app
 * restart to re-register) changed.
 */
export interface AgentMcpServerApplyResult {
    added: string[];
    removed: string[];
    changed: string[];
    staticToolsChanged: boolean;
}

export interface AgentMcpControl {
    getServers?(): any[];
    reconnect(serverId?: string): number;
    replaceServers?(servers: any[]): AgentMcpServerApplyResult;
}
export const AGENT_MCP_CONTROL = token<AgentMcpControl>('AGENT_MCP_CONTROL');
