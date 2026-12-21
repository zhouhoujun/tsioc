import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AGENT_APP_RPC_METHODS, AgentAppRpcMethod, buildAgentAppRpcCapabilities } from '../src/app-rpc/capabilities';
import { AGENT_RPC_CONTRACTS, AGENT_RPC_CONTRACT_METHOD_IDS, buildAgentRpcContractSchemas, buildAgentRpcJsonSchema, resolveAgentRpcContract } from '../src/app-rpc/rpc-contracts';
import { getSessionMessages } from '../src/app-rpc/sessions-rpc';
import { getAppState } from '../src/app-rpc/bootstrap-rpc';
import { clearGoal, updateGoalStatus } from '../src/app-rpc/bootstrap-rpc';

@Suite('rpc descriptor contracts')
export class RpcContractsTest {
    @Test('contract ids are part of the capability list exactly once')
    capabilityParity() {
        for (const method of AGENT_RPC_CONTRACT_METHOD_IDS) {
            expect(AGENT_APP_RPC_METHODS.filter(item => item === method).length).toEqual(1);
            expect(resolveAgentRpcContract(method)?.description).toBeTruthy();
        }
        expect(AGENT_RPC_CONTRACTS.length).toEqual(AGENT_RPC_CONTRACT_METHOD_IDS.length);
        const typed: AgentAppRpcMethod = 'artifact.get';
        expect(typed).toEqual('artifact.get');
    }

    @Test('every advertised method has a contract handler')
    dispatchParity() {
        const streaming = new Set(['run.turn_stream']);
        const missing = AGENT_APP_RPC_METHODS.filter(method => !streaming.has(method) && !resolveAgentRpcContract(method));
        expect(missing).toEqual([]);
        expect(new Set(AGENT_APP_RPC_METHODS).size).toEqual(AGENT_APP_RPC_METHODS.length);
    }

    @Test('contract schemas are advertised with the capability payload')
    contractSchemas() {
        const schemas = buildAgentRpcContractSchemas();
        expect(schemas.contractVersion).toEqual(1);
        for (const contract of AGENT_RPC_CONTRACTS) {
            const entry = schemas.methods[contract.method];
            expect(entry).toBeTruthy();
            expect(entry.params.type).toEqual('object');
            expect(entry.result.type).toEqual('object');
            for (const required of contract.paramsSchema?.required ?? []) {
                expect(Object.keys(contract.paramsSchema?.properties ?? {})).toContain(required);
            }
        }
        const capabilities = buildAgentAppRpcCapabilities();
        expect(capabilities.protocolVersion).toEqual(1);
        expect(capabilities.contractSchemas.methods['session.revert.stage']).toBeTruthy();
        expect(capabilities.methods).toEqual(AGENT_APP_RPC_METHODS);

        const document = buildAgentRpcJsonSchema();
        expect(document.$schema).toContain('json-schema.org');
        expect(document.contractVersion).toEqual(1);
        expect(Object.keys(document.methods)).toEqual([...AGENT_RPC_CONTRACT_METHOD_IDS]);
        expect(document.methods['artifact.list'].params.required).toEqual(['sessionId']);
    }

    @Test('handlers tolerate unknown fields for forward compatibility')
    async unknownFields() {
        const contract = resolveAgentRpcContract('permission.rules.list')!;
        const result = await contract.handler({
            params: { sessionId: 's1', unknownFlag: true, nested: { a: 1 } },
            context: {} as any,
            runtime: { listPermissionRules: () => [] },
            authorize: async () => undefined
        });
        expect(result.rules).toEqual([]);
    }

    @Test('goal pause, resume and clear contracts update and unlink the session goal')
    async goalContracts() {
        const calls: any[] = [];
        let linked: any = { id: 'g1', title: 'Release', status: 'active' };
        const runtime = {
            getSessionGoal: async () => linked,
            updateGoal: async (id: string, patch: any) => {
                calls.push({ id, ...patch });
                linked = { ...linked, ...patch };
                return linked;
            },
            linkSessionGoal: async (sessionId: string, goalId?: string) => {
                calls.push({ unlink: sessionId, goalId });
                linked = undefined;
            }
        };
        const host = {
            runtime,
            ensureSessionAccess: async () => undefined,
            updateGoalStatus: (params: any, context: any, status: any) => updateGoalStatus(host as any, params, context, status),
            clearGoal: (params: any, context: any) => clearGoal(host as any, params, context)
        };
        const paused = await resolveAgentRpcContract('goal.pause')!.handler({ params: { sessionId: 's1' }, context: {} as any, runtime: runtime as any, host, authorize: async () => undefined });
        expect(paused.status).toEqual('paused');
        expect(calls[0]).toEqual({ id: 'g1', status: 'paused' });
        const resumed = await resolveAgentRpcContract('goal.resume')!.handler({ params: { sessionId: 's1' }, context: {} as any, runtime: runtime as any, host, authorize: async () => undefined });
        expect(resumed.status).toEqual('active');
        const cleared = await resolveAgentRpcContract('goal.clear')!.handler({ params: { sessionId: 's1' }, context: {} as any, runtime: runtime as any, host, authorize: async () => undefined });
        expect(cleared.cleared).toEqual(true);
        expect(cleared.goalId).toEqual('g1');
        expect(calls[calls.length - 1]).toEqual({ unlink: 's1', goalId: undefined });
        expect(linked).toBeUndefined();
    }

    @Test('session inbox and approval contracts use the server host')
    async sessionContracts() {
        const authorized: string[] = [];
        const items = [{ itemId: 'i1', kind: 'queued', payload: { input: 'hello' } }];
        const manager: any = {
            rules: [] as any[],
            setSessionRules(_id: string, rules: any[]) { manager.rules = rules; },
            getSessionRules(): any[] { return manager.rules; }
        };
        const runtime = { approvalManager: manager };
        const host = {
            sessions: {
                listInbox: async () => items,
                replaceInbox: async (_id: string, next: any[]) => next,
                appendInboxItem: async (_id: string, item: any) => item
            },
            runtime,
            ensureSessionAccess: async (id: string) => { authorized.push(id); }
        };
        const inbox = await resolveAgentRpcContract('session.inbox.get')!.handler({ params: { sessionId: 's1' }, context: {} as any, runtime: runtime as any, host, authorize: async () => undefined });
        expect(inbox.items).toEqual(items);
        const rules = await resolveAgentRpcContract('session.approval_rules.set')!.handler({
            params: { sessionId: 's1', rules: [{ category: 'fs', action: 'allow' }] },
            context: {} as any, runtime: runtime as any, host, authorize: async () => undefined
        });
        expect(rules.rules.length).toEqual(1);
        expect(authorized).toEqual(['s1', 's1']);
    }

    @Test('session event contracts list and project durable events')
    async eventContracts() {
        const events = [
            { id: 1, sessionId: 's1', type: 'execution.started', payload: { ownerId: 'o1' }, createdAt: 1 },
            { id: 2, sessionId: 's1', type: 'message.appended', payload: { messageId: 'm1', role: 'user' }, createdAt: 2 }
        ];
        const host = {
            sessions: {
                listSessionEvents: async () => events,
                get: async () => ({ messages: [{ id: 'm1', role: 'user' }] })
            }
        };
        const listed = await resolveAgentRpcContract('session.events.list')!.handler({ params: { sessionId: 's1' }, context: {} as any, runtime: {} as any, host, authorize: async () => undefined });
        expect(listed.events.length).toEqual(2);
        const state = await resolveAgentRpcContract('session.events.state')!.handler({ params: { sessionId: 's1' }, context: {} as any, runtime: {} as any, host, authorize: async () => undefined });
        expect(state.projection.messageCount).toEqual(1);
        expect(state.projection.execution.state).toEqual('started');
        expect(state.verification).toBeUndefined();
        const verified = await resolveAgentRpcContract('session.events.state')!.handler({ params: { sessionId: 's1', verify: true }, context: {} as any, runtime: {} as any, host, authorize: async () => undefined });
        expect(verified.verification.matches).toEqual(true);
        expect(verified.verification.actual.messageCount).toEqual(1);
    }

    @Test('session events replay reconstructs and verifies the transcript')
    async eventReplay() {
        const message = { id: 'm1', role: 'user', content: 'hello', createdAt: 1 };
        const events = [
            { id: 1, sessionId: 's1', type: 'message.appended', payload: { messageId: 'm1', role: 'user', message }, createdAt: 1 }
        ];
        const host = { sessions: { listSessionEvents: async () => events, get: async () => ({ messages: [message] }) } };
        const replay = await resolveAgentRpcContract('session.events.replay')!.handler({ params: { sessionId: 's1' }, context: {} as any, runtime: {} as any, host, authorize: async () => undefined });
        expect(replay.messages.map((item: any) => item.content)).toEqual(['hello']);
        expect(replay.verification.matches).toEqual(true);
    }

    @Test('session event replay pages through a long event log')
    async eventReplayPaging() {
        const events = Array.from({ length: 2500 }, (_, index) => ({
            id: index + 1,
            sessionId: 's1',
            type: 'message.appended',
            payload: {
                messageId: `m${index + 1}`,
                role: 'user',
                message: { id: `m${index + 1}`, role: 'user', content: String(index + 1), createdAt: index + 1 }
            },
            createdAt: index + 1
        }));
        const host = {
            sessions: {
                listSessionEvents: async (_sessionId: string, afterId = 0, limit = 500) => events.filter(event => event.id > afterId).slice(0, limit),
                get: async () => ({ messages: events.map(event => event.payload.message) })
            }
        };
        const replay = await resolveAgentRpcContract('session.events.replay')!.handler({ params: { sessionId: 's1' }, context: {} as any, runtime: {} as any, host, authorize: async () => undefined });
        expect(replay.messages.length).toEqual(2500);
        expect(replay.verification.matches).toEqual(true);
    }

    @Test('app.state includes execution state when the runtime exposes it')
    async appStateExecution() {
        const host = {
            uuid: { generate: () => 'id' },
            options: { ui: { title: 'Console', console: { workspace: '/tmp/ws' } }, model: { provider: 'p', model: 'm' } },
            sessions: { get: async () => ({ createdAt: 1, updatedAt: 2 }) },
            sessionHandler: { track: () => undefined },
            runtime: { getSessionExecutionState: async (sessionId: string) => ({ sessionId, active: true, pending: 1 }) },
            ensureSessionAccess: async () => undefined,
            setSessionWorkspace: async () => undefined,
            resolveWorkspace: () => '/tmp/ws'
        };
        const state = await getAppState(host as any, { sessionId: 's1' }, {} as any);
        expect(state.execution).toEqual({ sessionId: 's1', active: true, pending: 1 });
    }

    @Test('session execution state contract authorizes and forwards runtime state')
    async executionStateContract() {
        const authorized: string[] = [];
        const host = {
            ensureSessionAccess: async (id: string) => { authorized.push(id); },
            runtime: {
                getSessionExecutionState: async (sessionId: string) => ({
                    sessionId,
                    active: true,
                    pending: 2,
                    running: { ownerId: 'owner-a', state: 'running', startedAt: 1, updatedAt: 2 }
                })
            }
        };
        const state = await resolveAgentRpcContract('session.execution.state')!.handler({ params: { sessionId: 's1' }, context: {} as any, runtime: host.runtime as any, host, authorize: async () => undefined });
        expect(authorized).toEqual(['s1']);
        expect(state).toMatchObject({ sessionId: 's1', active: true, pending: 2, running: { state: 'running' } });
    }

    @Test('session event compaction contract authorizes and forwards keepLast')
    async eventCompactContract() {
        const calls: Array<[string, number]> = [];
        const host = {
            ensureSessionAccess: async (id: string) => { calls.push(['auth', 0]); },
            sessions: {
                compactSessionEvents: async (sessionId: string, keepLast: number) => {
                    calls.push([sessionId, keepLast]);
                    return { removed: 4, snapshotId: 9 };
                }
            }
        };
        const result = await resolveAgentRpcContract('session.events.compact')!.handler({ params: { sessionId: 's1', keepLast: 20 }, context: {} as any, runtime: {} as any, host, authorize: async () => undefined });
        expect(result.removed).toEqual(4);
        expect(calls).toEqual([['auth', 0], ['s1', 20]]);
    }

    @Test('session messages projection is opt-in and verifies the transcript')
    async sessionMessagesProjection() {
        const events = [
            { id: 1, sessionId: 's1', type: 'message.appended', payload: { messageId: 'm1', role: 'user' }, createdAt: 1 }
        ];
        const messages = [{ id: 'm1', role: 'user' }];
        const host = {
            sessions: {
                listMessagesPage: async () => ({ messages, nextCursor: undefined, hasMore: false }),
                listSections: async () => [],
                listSessionEvents: async () => events,
                get: async () => ({ messages })
            },
            ensureSessionAccess: async () => undefined,
            runtime: {}
        };
        const plain = await getSessionMessages(host as any, { sessionId: 's1' }, {} as any);
        expect(plain.projection).toBeUndefined();
        const shadow = await getSessionMessages(host as any, { sessionId: 's1', projection: true }, {} as any);
        expect(shadow.projection.messageCount).toEqual(1);
        expect(shadow.verification.matches).toEqual(true);
    }

    @Test('permission contract returns rules from the runtime')
    async permissionRules() {
        const contract = resolveAgentRpcContract('permission.rules.list');
        const runtime = { listPermissionRules: (sessionId: string) => [{ action: 'tool', effect: 'deny', layer: 'workspace', sessionId }] };
        const result = await contract!.handler({ params: { sessionId: 's1' }, context: {} as any, runtime, authorize: async () => undefined });
        expect(result.rules.length).toEqual(1);
    }

    @Test('artifact contracts authorize the session and return manifests')
    async artifactList() {
        const authorized: string[] = [];
        const runtime = { listArtifacts: async (sessionId: string) => [{ id: 'a1', sessionId }] };
        const input = {
            params: { sessionId: 's1' },
            context: {} as any,
            runtime,
            authorize: async (sessionId: string) => { authorized.push(sessionId); }
        };
        const listed = await resolveAgentRpcContract('artifact.list')!.handler(input);
        expect(listed.artifacts[0].id).toEqual('a1');
        expect(authorized).toEqual(['s1']);

        const got = await resolveAgentRpcContract('artifact.get')!.handler({
            ...input,
            params: { sessionId: 's1', id: 'a1' },
            runtime: { getArtifact: async () => ({ id: 'a1' }) }
        });
        expect(got.artifact.id).toEqual('a1');
        expect(authorized).toEqual(['s1', 's1']);
    }

    @Test('revert contracts stage, clear and commit through the runtime')
    async revertContracts() {
        const authorized: string[] = [];
        const calls: string[] = [];
        const runtime = {
            stageSessionRevert: async (sessionId: string, messageId: string) => { calls.push(`stage:${sessionId}:${messageId}`); return { messageId, files: ['a.txt'], restoreOrder: 'reverse' }; },
            clearStagedSessionRevert: async (sessionId: string) => { calls.push(`clear:${sessionId}`); return true; },
            commitStagedSessionRevert: async (sessionId: string) => { calls.push(`commit:${sessionId}`); return { reverted: true, restoredFiles: 1 }; }
        };
        const input = { params: { sessionId: 's1', messageId: 'm1' }, context: {} as any, runtime, authorize: async (id: string) => { authorized.push(id); } };
        const staged = await resolveAgentRpcContract('session.revert.stage')!.handler(input);
        expect(staged.staged.files).toEqual(['a.txt']);
        expect((await resolveAgentRpcContract('session.revert.clear')!.handler(input)).cleared).toEqual(true);
        expect((await resolveAgentRpcContract('session.revert.commit')!.handler(input)).result.reverted).toEqual(true);
        expect(calls).toEqual(['stage:s1:m1', 'clear:s1', 'commit:s1']);
        expect(authorized).toEqual(['s1', 's1', 's1']);
    }
}
