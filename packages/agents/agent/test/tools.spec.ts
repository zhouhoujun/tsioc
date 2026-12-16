import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { RandomUuidGenerator } from '@tsdi/core';
import { MemoryStore } from '../src/memory/MemoryStore';
import { LocalToolRegistry } from '../src/tools/LocalToolRegistry';
import { AgentTool } from '../src/tools/AgentTool';
import { MemoryPutTool, MemorySearchTool } from '../src/tools/BuiltinTools';
import { ApprovalDecision, DefaultApprovalStrategy, ToolApprovalManager, classifyApprovalCategory } from '../src/tools/ToolApprovalManager';
import { ToolRegistry } from '../src/tools/ToolRegistry';
import { AgentToolsModule, withAgentToolsOptions } from '../../agent-tools/src';
import { MemoryDeleteTool, MemoryListTool } from '../../agent-tools/memory';
import { ScheduleTool } from '../../agent-tools/scheduling';
import { withHttpAgentTools } from '../../agent-tools/src/provider';
import { SpawnAgentAdapter } from '../../agent-tools/agent/spawn-agent.tool';
import { WeatherAdapter } from '../../agent-tools/utility/weather.tool';
import { LlmTaskAdapter } from '../../agent-tools/llm/llm-task.tool';
import { PipelineAdapter } from '../../agent-tools/pipeline/pipeline.tool';
import { resolveDefaultToolSandboxPolicy } from '../src/harness/ToolSandboxPolicy';
import { AuditSink, AgentAuditRecord } from '../src/harness/AuditSink';
import { SessionStore } from '../src/memory/SessionStore';
import { ToolActivationStore } from '../src/tools/ToolActivationStore';
import { AgentModule } from '../src/agent.module';
import { provideAgentOrm } from '../src/orm.module';
import { defaultAgentOptions } from '../src/options';

async function bootStores(): Promise<{ memoryStore: MemoryStore; sessionStore: SessionStore; activationStore: ToolActivationStore; auditSink: AuditSink }> {
    const ctx = await Application.run(AgentModule, { providers: provideAgentOrm({ type: 'sqljs' as any, autoLoadEntities: false as any, synchronize: true, autoSave: false, entities: [] } as any) } as any);
    return {
        memoryStore: ctx.get(MemoryStore),
        sessionStore: ctx.get(SessionStore),
        activationStore: ctx.get(ToolActivationStore),
        auditSink: ctx.get(AuditSink)
    };
}

class FakeApp {
    async publishEvent(): Promise<void> {
        return;
    }
}

class DescribedTool implements AgentTool {
    name = 'described';
    description = 'legacy description';
    inputSchema = { type: 'object' };
    toolset = 'custom';
    source = 'test';
    execution = { readOnly: true };

    getDefinition() {
        return {
            name: this.name,
            description: 'resolved description',
            inputSchema: this.inputSchema,
            toolset: this.toolset,
            source: this.source,
            execution: this.execution
        };
    }

    async invoke(input: any): Promise<any> {
        return input;
    }
}

class DeferredSchemaTool implements AgentTool {
    name = 'deferred_schema';
    description = 'deferred schema tool';
    inputSchema = { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] };
    toolset = 'filesystem';
    source = 'local';
    async invoke(input: any): Promise<any> { return input; }
}

/** Remote MCP server tool: deferred session activation + mcp provenance. */
class McpDeferredSchemaTool implements AgentTool {
    name = 'mcp.gate_hooks.echo';
    description = 'MCP echo tool';
    inputSchema = { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] };
    toolset = 'mcp';
    source = 'mcp';
    activation = { kind: 'deferred' as const, scope: 'session' as const };
    provenance = { origin: 'mcp' as const, providerId: '@tsdi/agent-tools/mcp', serverId: 'gate_hooks', sessionScoped: true };
    async invoke(input: any): Promise<any> { return input; }
}

class AlwaysTool implements AgentTool {
    name = 'always';
    description = 'always active';
    inputSchema = { type: 'object' };
    toolset = 'custom';
    source = 'test';

    getDefinition() {
        return {
            name: this.name,
            description: this.description,
            inputSchema: this.inputSchema,
            toolset: this.toolset,
            source: this.source,
            activation: { kind: 'always' as const, scope: 'global' as const }
        };
    }

    async invoke(input: any): Promise<any> { return input; }
}

class DeferredDefinitionTool implements AgentTool {
    name = 'heavy_tool';
    description = 'heavy schema tool';
    inputSchema = {
        type: 'object',
        properties: {
            value: { type: 'string' },
            count: { type: 'number' }
        },
        required: ['value']
    };
    outputSchema = {
        type: 'object',
        properties: {
            value: { type: 'string' },
            count: { type: 'number' }
        },
        required: ['value']
    };
    toolset = 'custom';
    source = 'test';
    execution = {
        readOnly: true,
        timeoutMs: 25,
        retryPolicy: { maxRetries: 1, delayMs: 1 },
        rateLimit: { maxCalls: 2, windowMs: 1000, scope: 'session' as const },
        redactOutput: true,
        auditEnabled: true
    };

    async invoke(input: any): Promise<any> {
        return input;
    }
}

class MetadataDefinitionTool implements AgentTool {
    name = 'metadata_tool';
    description = 'metadata aware tool';
    inputSchema = {
        type: 'object',
        properties: {
            value: { type: 'string' }
        },
        required: ['value']
    };
    toolset = 'custom';
    source = 'skill';
    execution = { readOnly: true };
    canonicalName = 'skill.demo.metadata_tool';
    aliases = ['demo-tool'];
    tags = ['skill', 'demo'];
    activation = { kind: 'deferred' as const, scope: 'session' as const };
    provenance = { origin: 'skill' as const, skillId: 'demo', sessionScoped: true };

    async invoke(input: any): Promise<any> {
        return input;
    }
}

class ContextRecordingTool implements AgentTool {
    name = 'context_recording';
    description = 'records the invocation context';
    inputSchema = { type: 'object', properties: {} };
    toolset = 'custom';
    source = 'test';
    execution = { readOnly: true };
    lastContext: any;

    async invoke(_input: any, context: any): Promise<any> {
        this.lastContext = context;
        return { ok: true };
    }
}

class RegistryDiscoveryTool implements AgentTool {
    name = 'tool_search';
    description = 'search tools';
    inputSchema = {
        type: 'object',
        properties: {
            query: { type: 'string' }
        }
    };
    toolset = 'registry';
    source = 'test';
    execution = { readOnly: true };

    async invoke(input: any): Promise<any> {
        return input;
    }
}

class ExplicitSandboxTool implements AgentTool {
    name = 'explicit_sandbox';
    description = 'tool with explicit sandbox';
    toolset = 'terminal';
    source = 'test';
    execution = {
        sideEffect: true,
        sandboxCapability: 'process_exec' as const,
        sandbox: {
            enabled: true,
            isolationLevel: 'container' as const,
            networkAccess: 'none' as const,
            workingDirectory: '/explicit'
        }
    };

    async invoke(input: any): Promise<any> {
        return input;
    }
}

@Suite('Agent builtin tools')
export class BuiltinToolsTest {
    @Test('memory put stores session memory')
    async memoryPutStoresRecord() {
        const store = (await bootStores()).memoryStore;
        const tool = new MemoryPutTool();
        await tool.invoke({ key: 'topic', value: 'router', scope: 'session' }, {
            sessionId: 's1',
            memory: store
        });
        const records = await store.getAll('s1');
        expect(records.length).toEqual(1);
        expect(records[0].key).toEqual('topic');
        expect(records[0].value).toEqual('router');
        expect(records[0].scope).toEqual('session');
    }

    @Test('memory put compensation removes only the records the call added')
    async memoryPutCompensationRestoresPriorState() {
        const store = (await bootStores()).memoryStore;
        const tool = new MemoryPutTool();
        await store.put({
            id: 'existing-1',
            sessionId: 's1',
            key: 'note',
            value: 'old-value',
            scope: 'session',
            createdAt: 1
        });

        const captured = await tool.captureCompensation({ key: 'note' }, {
            sessionId: 's1',
            memory: store
        });
        await tool.invoke({ key: 'note', value: 'new-1' }, {
            sessionId: 's1',
            memory: store
        });
        await tool.invoke({ key: 'note', value: 'new-2' }, {
            sessionId: 's1',
            memory: store
        });

        await tool.compensate(captured, {
            sessionId: 's1',
            memory: store
        });

        const records = await store.getAll('s1');
        expect(records.length).toEqual(1);
        expect(records[0].id).toEqual('existing-1');
        expect(records[0].value).toEqual('old-value');
    }

    @Test('memory search returns matching records')
    async memorySearchFindsRecord() {
        const store = (await bootStores()).memoryStore;
        const put = new MemoryPutTool();
        const search = new MemorySearchTool();
        await put.invoke({ key: 'device', value: 'router-shell' }, {
            sessionId: 's1',
            memory: store
        });
        await put.invoke({ key: 'device', value: 'other' }, {
            sessionId: 's2',
            memory: store
        });
        const results = await search.invoke({ query: 'router' }, {
            sessionId: 's1',
            memory: store
        });
        expect(results.length).toEqual(1);
        expect(results[0].value).toEqual('router-shell');
    }

    @Test('approval manager exposes real pending requests')
    async approvalManagerReturnsPendingMetadata() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec']),
            { defaultTimeoutMs: 1000 }
        );

        const pendingPromise = approvals.requireApproval('shell.exec', { cmd: 'ls' }, 's1');
        await new Promise(resolve => setTimeout(resolve, 10));

        const pending = approvals.getPending();
        expect(pending.length).toEqual(1);
        expect(pending[0].toolName).toEqual('shell.exec');
        expect(pending[0].sessionId).toEqual('s1');
        expect(pending[0].hasInput).toEqual(true);
        expect(pending[0].inputSummary).toContain('ls');
        expect((pending[0] as any).input).toEqual(undefined);
        expect(pending[0].reason).toContain('shell.exec');
        expect(pending[0].summary).toContain('shell.exec');

        approvals.approve(pending[0].id);
        expect(await pendingPromise).toEqual(true);
        expect(approvals.getPending()).toEqual([]);
    }

    @Test('approval manager returns rich decisions')
    async approvalManagerReturnsDecisionStates() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec']),
            { defaultTimeoutMs: 1000 }
        );

        expect((await approvals.checkApproval('echo', { value: 'ok' }, 's1')).decision).toEqual(ApprovalDecision.NOT_REQUIRED);

        const pendingPromise = approvals.checkApproval('shell.exec', { cmd: 'ls' }, 's1');
        await new Promise(resolve => setTimeout(resolve, 10));
        const pending = approvals.getPending();
        approvals.reject(pending[0].id);
        expect((await pendingPromise).decision).toEqual(ApprovalDecision.DENIED);
    }

    @Test('auto-deny hosts reject gated calls immediately without a pending request')
    async approvalManagerAutoDeny() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec']),
            { defaultTimeoutMs: 30000, autoDeny: true }
        );
        const started = Date.now();
        const result = await approvals.checkApproval('shell.exec', { cmd: 'ls' }, 's1');
        expect(result.decision).toEqual(ApprovalDecision.DENIED);
        expect(approvals.getPending().length).toEqual(0);
        expect(Date.now() - started).toBeLessThan(1000);
    }

    @Test('approval manager exposes a structured reason for localization')
    async approvalManagerExposesReasonDetail() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec']),
            { defaultTimeoutMs: 1000 }
        );
        const pendingPromise = approvals.checkApproval('shell.exec', { cmd: 'ls' }, 's1');
        await new Promise(resolve => setTimeout(resolve, 10));
        const pending = approvals.getPending();
        const detail = (pending[0] as any).reasonDetail;
        expect(detail?.code).toEqual('tool-requires-approval');
        expect(detail?.params?.tool).toEqual('shell.exec');
        expect(pending[0].reason).toContain('requires approval');
        approvals.reject(pending[0].id);
        await pendingPromise;
    }

    @Test('approval manager snapshots pending input')
    async approvalManagerSnapshotsPendingInput() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec']),
            { defaultTimeoutMs: 1000 }
        );
        const input = { cmd: 'ls', options: { recursive: false } };

        const pendingPromise = approvals.checkApproval('shell.exec', input, 's1');
        await new Promise(resolve => setTimeout(resolve, 10));
        input.options.recursive = true;

        const pending = approvals.getPending();
        expect(pending[0].hasInput).toEqual(true);
        expect(pending[0].inputSummary).toContain('recursive');
        expect(pending[0].inputSummary).toContain('false');
        expect(pending[0].inputSummary).not.toContain('true');
        approvals.reject(pending[0].id);
        expect((await pendingPromise).decision).toEqual(ApprovalDecision.DENIED);
    }

    @Test('approval manager denies requests above pending limit')
    async approvalManagerDeniesRequestsAbovePendingLimit() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec']),
            { defaultTimeoutMs: 1000, maxPendingApprovals: 1 }
        );

        const firstPending = approvals.checkApproval('shell.exec', { cmd: 'ls' }, 's1');
        await new Promise(resolve => setTimeout(resolve, 10));
        const second = await approvals.checkApproval('shell.exec', { cmd: 'pwd' }, 's1');

        expect(second.decision).toEqual(ApprovalDecision.DENIED);
        expect(approvals.getPending().length).toEqual(1);
        approvals.reject(approvals.getPending()[0].id);
        expect((await firstPending).decision).toEqual(ApprovalDecision.DENIED);
    }

    @Test('approval manager caps timeout')
    async approvalManagerCapsTimeout() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec']),
            { defaultTimeoutMs: 5000, maxTimeoutMs: 1000 }
        );

        const pendingPromise = approvals.checkApproval('shell.exec', { cmd: 'ls' }, 's1');
        await new Promise(resolve => setTimeout(resolve, 10));
        const pending = approvals.getPending();
        expect(pending[0].timeoutMs).toEqual(1000);
        approvals.reject(pending[0].id);
        expect((await pendingPromise).decision).toEqual(ApprovalDecision.DENIED);
    }

    @Test('approval manager applies an updated default timeout to new requests')
    async approvalManagerSetDefaultTimeout() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec']),
            { defaultTimeoutMs: 5000 }
        );
        approvals.setDefaultTimeout(60000);
        const pendingPromise = approvals.checkApproval('shell.exec', { cmd: 'ls' }, 's1');
        await new Promise(resolve => setTimeout(resolve, 10));
        const pending = approvals.getPending();
        expect(pending[0].timeoutMs).toEqual(60000);
        approvals.reject(pending[0].id);
        await pendingPromise;

        // Values below one second are clamped instead of creating instant timeouts.
        approvals.setDefaultTimeout(1);
        const quick = approvals.checkApproval('shell.exec', { cmd: 'ls' }, 's1');
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(approvals.getPending()[0].timeoutMs).toEqual(1000);
        approvals.reject(approvals.getPending()[0].id);
        await quick;
    }

    @Test('approval decisions are written to the audit sink')
    async approvalDecisionsWrittenToAuditSink() {
        const sink = (await bootStores()).auditSink;
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec']),
            { defaultTimeoutMs: 1000 },
            sink
        );

        const approvedPending = approvals.checkApproval('shell.exec', { cmd: 'ls' }, 's1');
        await new Promise(resolve => setTimeout(resolve, 10));
        approvals.approve(approvals.getPending()[0].id);
        expect((await approvedPending).decision).toEqual(ApprovalDecision.APPROVED);

        const deniedPending = approvals.checkApproval('shell.exec', { cmd: 'pwd' }, 's1');
        await new Promise(resolve => setTimeout(resolve, 10));
        approvals.reject(approvals.getPending()[0].id);
        expect((await deniedPending).decision).toEqual(ApprovalDecision.DENIED);

        const records = await sink.list('s1');
        expect(records.length).toEqual(2);
        const approved = records.find(record => record.status === 'success')!;
        expect(approved.toolName).toEqual('shell.exec');
        expect(approved.toolCallId).toContain('approval:');
        expect(approved.metadata?.kind).toEqual('approval');
        expect(approved.metadata?.decision).toEqual('approved');
        expect(approved.metadata?.expiresAt).toBeGreaterThanOrEqual(approved.createdAt);

        const denied = records.find(record => record.status === 'skipped')!;
        expect(denied.metadata?.decision).toEqual('denied');
        expect(denied.error).toBeUndefined();
    }

    @Test('approval pending list is ordered oldest first')
    async approvalManagerOrdersPendingFifo() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec']),
            { defaultTimeoutMs: 1000 }
        );

        const first = approvals.checkApproval('shell.exec', { cmd: 'ls' }, 's1');
        await new Promise(resolve => setTimeout(resolve, 5));
        const second = approvals.checkApproval('shell.exec', { cmd: 'pwd' }, 's1');
        await new Promise(resolve => setTimeout(resolve, 5));

        const pending = approvals.getPending();
        expect(pending.length).toEqual(2);
        expect(pending[0].inputSummary).toContain('ls');
        expect(pending[1].inputSummary).toContain('pwd');

        approvals.approve(pending[0].id);
        approvals.approve(pending[1].id);
        expect((await first).decision).toEqual(ApprovalDecision.APPROVED);
        expect((await second).decision).toEqual(ApprovalDecision.APPROVED);
    }

    @Test('approval manager defensively sweeps requests that expired while the loop was blocked')
    async approvalManagerSweepsExpiredRequests() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec']),
            { defaultTimeoutMs: 20, maxTimeoutMs: 20 }
        );

        const pendingPromise = approvals.checkApproval('shell.exec', { cmd: 'ls' }, 's1');

        // Block the event loop past expiresAt so the per-request timer cannot
        // run; sweepExpired is the only path that can clear the request.
        const end = Date.now() + 80;
        while (Date.now() < end) {
            /* busy wait */
        }

        expect(approvals.getPending()).toEqual([]);
        const result = await pendingPromise;
        expect(result.decision).toEqual(ApprovalDecision.TIMEOUT);
        expect(approvals.getPending()).toEqual([]);
    }

    @Test('default approval strategy blocks playwright browser automation')
    defaultApprovalStrategyBlocksPlaywrightBrowser() {
        const strategy = new DefaultApprovalStrategy();
        expect(strategy.requires('playwright_browser', {})).toEqual(true);
        expect(defaultAgentOptions.tools?.requireApproval).toContain('playwright_browser');
    }

    @Test('approval reviewer auto-approves when enabled')
    async approvalReviewerAutoApproves() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec'], true),
            { defaultTimeoutMs: 1000, autoReview: true },
            undefined,
            { review: () => 'approve' } as any
        );

        const result = await approvals.checkApproval('shell.exec', { cmd: 'ls' }, 's1');
        expect(result.decision).toEqual(ApprovalDecision.APPROVED);
        expect(approvals.getPending().length).toEqual(0);
    }

    @Test('approval reviewer auto-denies when enabled')
    async approvalReviewerAutoDenies() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec'], true),
            { defaultTimeoutMs: 1000, autoReview: true },
            undefined,
            { review: () => 'deny' } as any
        );

        const result = await approvals.checkApproval('shell.exec', { cmd: 'rm -rf /' }, 's1');
        expect(result.decision).toEqual(ApprovalDecision.DENIED);
        expect(approvals.getPending().length).toEqual(0);
    }

    @Test('approval reviewer needs-human falls back to pending flow')
    async approvalReviewerNeedsHumanFallsBack() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec'], true),
            { defaultTimeoutMs: 1000, autoReview: true },
            undefined,
            { review: () => 'needs-human' } as any
        );

        const pendingPromise = approvals.checkApproval('shell.exec', { cmd: 'ls' }, 's1');
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(approvals.getPending().length).toEqual(1);
        approvals.approve(approvals.getPending()[0].id);
        expect((await pendingPromise).decision).toEqual(ApprovalDecision.APPROVED);
    }

    @Test('approval reviewer failure falls back to pending flow')
    async approvalReviewerFailureFallsBack() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec'], true),
            { defaultTimeoutMs: 1000, autoReview: true },
            undefined,
            { review: () => { throw new Error('reviewer unavailable'); } } as any
        );

        const pendingPromise = approvals.checkApproval('shell.exec', { cmd: 'ls' }, 's1');
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(approvals.getPending().length).toEqual(1);
        approvals.approve(approvals.getPending()[0].id);
        expect((await pendingPromise).decision).toEqual(ApprovalDecision.APPROVED);
    }

    @Test('approval reviewer is ignored when auto review is disabled')
    async approvalReviewerIgnoredWhenDisabled() {
        const approvals = new ToolApprovalManager(
            new FakeApp() as any,
            new RandomUuidGenerator(),
            new DefaultApprovalStrategy(['shell.exec']),
            { defaultTimeoutMs: 1000 },
            undefined,
            { review: () => 'approve' } as any
        );

        const pendingPromise = approvals.checkApproval('shell.exec', { cmd: 'ls' }, 's1');
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(approvals.getPending().length).toEqual(1);
        approvals.approve(approvals.getPending()[0].id);
        expect((await pendingPromise).decision).toEqual(ApprovalDecision.APPROVED);
    }

    @Test('granular category rule requires approval for matching tools only')
    granularCategoryRuleRequiresMatchingTools() {
        const strategy = new DefaultApprovalStrategy([{ category: 'network', names: ['web_search'] }]);

        expect(strategy.requires('web_search', {})).toEqual(true);
        expect(strategy.requires('http_fetch', {})).toEqual(false);
        expect(strategy.requires('terminal', {})).toEqual(false);
    }

    @Test('granular category rule auto-denies in auto-deny mode')
    granularCategoryRuleAutoDenies() {
        const strategy = new DefaultApprovalStrategy([
            { category: 'network', names: ['web_search'], mode: 'auto-deny' }
        ]);

        expect(strategy.autoDenies('web_search', {})).toEqual(true);
        expect(strategy.autoDenies('http_fetch', {})).toEqual(false);
        expect(strategy.autoDenies('web_extract', {})).toEqual(false);
        expect(strategy.requires('web_search', {})).toEqual(true);
    }

    @Test('ordered approval rules use the last matching action')
    orderedRulesLastMatchWins() {
        const allowThenAsk = new DefaultApprovalStrategy([
            { category: 'sandbox', action: 'allow' },
            { category: 'sandbox', names: ['terminal'], action: 'ask' }
        ]);
        expect(allowThenAsk.requires('terminal', {})).toEqual(true);
        expect(allowThenAsk.autoDenies('terminal', {})).toEqual(false);

        const askThenAllow = new DefaultApprovalStrategy([
            { category: 'sandbox', names: ['terminal'], action: 'ask' },
            { category: 'sandbox', action: 'allow' }
        ]);
        expect(askThenAllow.requires('terminal', {})).toEqual(false);

        const allowThenDeny = new DefaultApprovalStrategy([
            { category: 'sandbox', action: 'allow' },
            { category: 'sandbox', names: ['terminal'], action: 'deny' }
        ]);
        expect(allowThenDeny.requires('terminal', {})).toEqual(true);
        expect(allowThenDeny.autoDenies('terminal', {})).toEqual(true);

        const denyThenAllow = new DefaultApprovalStrategy([
            { category: 'sandbox', names: ['terminal'], action: 'deny' },
            { category: 'sandbox', action: 'allow' }
        ]);
        expect(denyThenAllow.requires('terminal', {})).toEqual(false);
        expect(denyThenAllow.autoDenies('terminal', {})).toEqual(false);
    }

    @Test('session rules override ask but never a workspace deny')
    sessionRules() {
        const strategy = new DefaultApprovalStrategy(['shell.exec']);
        strategy.setSessionRules('s1', [{ category: 'sandbox', action: 'allow' }]);
        expect(strategy.requires('terminal', {}, 's1')).toEqual(false);
        expect(strategy.requires('terminal', {}, 's2')).toEqual(true);
        expect(strategy.getSessionRules('s1')).toEqual([{ category: 'sandbox', action: 'allow' }]);

        const deny = new DefaultApprovalStrategy([{ category: 'sandbox', action: 'deny' }]);
        deny.setSessionRules('s1', [{ category: 'sandbox', action: 'allow' }]);
        expect(deny.requires('terminal', {}, 's1')).toEqual(true);
        expect(deny.autoDenies('terminal', {}, 's1')).toEqual(true);
        deny.setSessionRules('s1', []);
        expect(deny.getSessionRules('s1')).toEqual([]);
    }

    @Test('a later string rule still asks after an earlier allow')
    orderedStringRuleAsks() {
        const strategy = new DefaultApprovalStrategy([
            { category: 'network', names: ['web_search'], action: 'allow' },
            'web_search'
        ]);
        expect(strategy.requires('web_search', {})).toEqual(true);
        expect(strategy.autoDenies('web_search', {})).toEqual(false);
    }

    @Test('resource patterns scope deny rules to matching inputs')
    resourceScopedRules() {
        const strategy = new DefaultApprovalStrategy([
            { category: 'fs', names: ['write_file'], resource: '.env', action: 'deny' }
        ]);
        expect(strategy.requires('write_file', { filePath: '/app/.env' })).toEqual(true);
        expect(strategy.autoDenies('write_file', { filePath: '/app/.env' })).toEqual(true);
        expect(strategy.requires('write_file', { filePath: '/app/src/config.ts' })).toEqual(false);
        expect(strategy.requires('write_file', { filePath: '/app/.env.local' })).toEqual(false);

        const wildcard = new DefaultApprovalStrategy([
            { category: 'sandbox', resource: 'git *', action: 'deny' }
        ]);
        expect(wildcard.autoDenies('terminal', { command: 'git push origin main' })).toEqual(true);
        expect(wildcard.autoDenies('terminal', { command: 'npm test' })).toEqual(false);
    }

    @Test('category classifier resolves tools by names and prefixes')
    categoryClassifierResolvesTools() {
        expect(classifyApprovalCategory('web_search')).toEqual('network');
        expect(classifyApprovalCategory('web_extract')).toEqual('network');
        expect(classifyApprovalCategory('http_fetch')).toEqual('network');
        expect(classifyApprovalCategory('mcp.call_tool')).toEqual('mcp');
        expect(classifyApprovalCategory('mcp.list_tools')).toEqual('mcp');
        expect(classifyApprovalCategory('terminal')).toEqual('sandbox');
        expect(classifyApprovalCategory('process.start')).toEqual('sandbox');
        expect(classifyApprovalCategory('echo')).toBeUndefined();
        expect(classifyApprovalCategory('memory.put')).toBeUndefined();
    }

    @Test('deferToolSchemas omits unactivated deferred schemas while tool_search can still return them')
    async deferToolSchemas() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([new DeferredSchemaTool()], memoryStore, sessionStore, activationStore, {
            tools: { deferToolSchemas: true }
        } as any);

        const compact = registry.getCallableToolDefinitions('s1')[0];
        expect(compact.name).toEqual('deferred_schema');
        expect(compact.inputSchema).toBeUndefined();
        expect(compact.description).toContain('[schema via tool_search]');
        expect(compact.activation?.kind).toEqual('deferred');
        // Discovery (no session id) still returns the full schema.
        expect(registry.getToolDefinitions().find(item => item.name === 'deferred_schema')?.inputSchema).toBeDefined();

        await activationStore.activate('s1', 'deferred_schema');
        const activated = registry.getCallableToolDefinitions('s1')[0];
        expect(activated.inputSchema).toBeDefined();
    }

    @Test('deferred MCP tool schemas are compacted by default while local tools keep theirs')
    async deferMcpSchemasByDefault() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([new DeferredSchemaTool(), new McpDeferredSchemaTool()], memoryStore, sessionStore, activationStore);

        const callable = registry.getCallableToolDefinitions('s1');
        const mcp = callable.find(item => item.name === 'mcp.gate_hooks.echo');
        expect(mcp?.inputSchema).toBeUndefined();
        expect(mcp?.description).toContain('[schema via tool_search]');
        expect(mcp?.activation?.kind).toEqual('deferred');
        // Core local tools are not compacted without an explicit opt-in.
        expect(callable.find(item => item.name === 'deferred_schema')?.inputSchema).toBeDefined();
        // Discovery (what `tool_search` returns) still carries the full schema.
        expect(registry.getToolDefinition('mcp.gate_hooks.echo')?.inputSchema).toBeDefined();
        // Session-scoped listing stays compact until the tool is activated.
        expect(registry.getToolDefinition('mcp.gate_hooks.echo', 's1')?.inputSchema).toBeUndefined();

        await activationStore.activate('s1', 'mcp.gate_hooks.echo');
        expect(registry.getCallableToolDefinitions('s1').find(item => item.name === 'mcp.gate_hooks.echo')?.inputSchema).toBeDefined();
    }

    @Test('deferToolSchemas: false keeps MCP schemas and true compacts local ones')
    async deferMcpSchemasOptOut() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const kept = new LocalToolRegistry([new McpDeferredSchemaTool()], memoryStore, sessionStore, activationStore, {
            tools: { deferToolSchemas: false }
        } as any);
        expect(kept.getCallableToolDefinitions('s1').find(item => item.name === 'mcp.gate_hooks.echo')?.inputSchema).toBeDefined();

        const all = new LocalToolRegistry([new DeferredSchemaTool()], memoryStore, sessionStore, activationStore, {
            tools: { deferToolSchemas: true }
        } as any);
        expect(all.getCallableToolDefinitions('s1')[0].inputSchema).toBeUndefined();
    }

    @Test('schema budget counts callable definitions and compacted deferred schemas')
    async callableSchemaBudget() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([new DeferredSchemaTool(), new McpDeferredSchemaTool()], memoryStore, sessionStore, activationStore);

        // Default compaction: only the MCP deferred tool omits its input schema.
        const compact = registry.getCallableToolSchemaBudget('s1');
        expect(compact.total).toEqual(2);
        expect(compact.count).toEqual(2);
        expect(compact.compacted).toEqual(1);
        expect(compact.chars).toBeGreaterThan(0);
        expect(compact.estimatedTokens).toEqual(Math.ceil(compact.chars / 4));

        // Session-less callers only see always-active tools (no deferred schemas).
        const full = registry.getCallableToolSchemaBudget();
        expect(full.total).toEqual(2);
        expect(full.count).toEqual(0);
        expect(full.compacted).toEqual(0);
        expect(full.chars).toEqual(0);

        // Activating the deferred MCP tool restores its schema in the request.
        await activationStore.activate('s1', 'mcp.gate_hooks.echo');
        const activated = registry.getCallableToolSchemaBudget('s1');
        expect(activated.compacted).toEqual(0);
        expect(activated.chars).toBeGreaterThan(compact.chars);

        // Explicit opt-in compacts the local deferred tool too.
        const all = new LocalToolRegistry([new DeferredSchemaTool(), new McpDeferredSchemaTool()], memoryStore, sessionStore, activationStore, {
            tools: { deferToolSchemas: true }
        } as any);
        expect(all.getCallableToolSchemaBudget('s2').compacted).toEqual(2);

        // Opting out keeps every schema.
        const none = new LocalToolRegistry([new DeferredSchemaTool(), new McpDeferredSchemaTool()], memoryStore, sessionStore, activationStore, {
            tools: { deferToolSchemas: false }
        } as any);
        expect(none.getCallableToolSchemaBudget('s2').compacted).toEqual(0);
    }

    @Test('compactToolsets opts individual deferred toolsets into schema compaction')
    async compactToolsetsOption() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([new DeferredSchemaTool(), new McpDeferredSchemaTool()], memoryStore, sessionStore, activationStore);

        // Default keeps the local filesystem schema native while compacting MCP.
        expect(registry.getCallableToolDefinitions('s1').find(item => item.name === 'deferred_schema')?.inputSchema).toBeDefined();
        const optedIn = new LocalToolRegistry([new DeferredSchemaTool(), new McpDeferredSchemaTool()], memoryStore, sessionStore, activationStore, {
            tools: { compactToolsets: ['filesystem'] }
        } as any);
        const callable = optedIn.getCallableToolDefinitions('s2');
        expect(callable.find(item => item.name === 'deferred_schema')?.inputSchema).toBeUndefined();
        expect(callable.find(item => item.name === 'deferred_schema')?.description).toContain('[schema via tool_search]');
        expect(optedIn.getCallableToolSchemaBudget('s2').compacted).toEqual(2);

        // An unrelated toolset leaves it native; deferToolSchemas:false wins over the list.
        const unrelated = new LocalToolRegistry([new DeferredSchemaTool()], memoryStore, sessionStore, activationStore, {
            tools: { compactToolsets: ['web'] }
        } as any);
        expect(unrelated.getCallableToolDefinitions('s3').find(item => item.name === 'deferred_schema')?.inputSchema).toBeDefined();
        const disabled = new LocalToolRegistry([new DeferredSchemaTool(), new McpDeferredSchemaTool()], memoryStore, sessionStore, activationStore, {
            tools: { deferToolSchemas: false, compactToolsets: ['filesystem'] }
        } as any);
        expect(disabled.getCallableToolDefinitions('s4').every(item => !!item.inputSchema)).toEqual(true);
    }

    @Test('compactTools opts individual deferred tools into schema compaction')
    async compactToolsOption() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([new DeferredSchemaTool(), new McpDeferredSchemaTool()], memoryStore, sessionStore, activationStore, {
            tools: { compactTools: ['deferred_schema'] }
        } as any);
        const callable = registry.getCallableToolDefinitions('s1');
        expect(callable.find(item => item.name === 'deferred_schema')?.inputSchema).toBeUndefined();
        expect(callable.find(item => item.name === 'deferred_schema')?.description).toContain('[schema via tool_search]');
        expect(registry.getCallableToolSchemaBudget('s1').compacted).toEqual(2);

        const unrelated = new LocalToolRegistry([new DeferredSchemaTool()], memoryStore, sessionStore, activationStore, {
            tools: { compactTools: ['other_tool'] }
        } as any);
        expect(unrelated.getCallableToolDefinitions('s2').find(item => item.name === 'deferred_schema')?.inputSchema).toBeDefined();

        const disabled = new LocalToolRegistry([new DeferredSchemaTool(), new McpDeferredSchemaTool()], memoryStore, sessionStore, activationStore, {
            tools: { deferToolSchemas: false, compactTools: ['deferred_schema'] }
        } as any);
        expect(disabled.getCallableToolDefinitions('s3').every(item => !!item.inputSchema)).toEqual(true);
    }

    @Test('P2.3: tool transforms add, hide, rename and namespace exposed tools')
    async toolTransforms() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([new DescribedTool()], memoryStore, sessionStore, activationStore);
        const revision = registry.transform(editor => {
            editor.add(new AlwaysTool());
            editor.rename('described', 'docs.described');
            editor.namespace('plug', ['always']);
        });
        expect(revision).toEqual(1);
        expect(registry.transformRevision).toEqual(1);
        expect(registry.getToolDefinition('docs.described')?.name).toEqual('docs.described');
        expect(registry.getToolDefinition('described')?.name).toEqual('docs.described');
        expect(registry.getToolDefinition('plug.always')?.name).toEqual('plug.always');
        expect(registry.getCallableToolDefinitions('s1').map(item => item.name)).toContain('plug.always');
        expect(await registry.invoke('plug.always', { ok: 1 }, 's1')).toEqual({ ok: 1 });

        registry.transform(editor => editor.hide('described'));
        expect(registry.getToolDefinition('docs.described')).toBeUndefined();
        expect(registry.transformRevision).toEqual(2);
    }

    @Test('A3: category classifier prefers tool metadata over name heuristics')
    categoryClassifierPrefersMetadata() {
        expect(classifyApprovalCategory('echo', { origin: 'skill' })).toEqual('skill');
        expect(classifyApprovalCategory('echo', { origin: 'mcp' })).toEqual('mcp');
        expect(classifyApprovalCategory('echo', { sandboxCapability: 'process_exec' })).toEqual('sandbox');
        expect(classifyApprovalCategory('echo', { sandboxCapability: 'network_fetch' })).toEqual('network');
        expect(classifyApprovalCategory('web_search', { origin: 'mcp' })).toEqual('mcp');
        expect(classifyApprovalCategory('terminal', { origin: 'builtin' })).toEqual('sandbox');
        expect(classifyApprovalCategory('terminal', { origin: 'builtin', sandboxCapability: 'readonly_fs' })).toEqual('sandbox');
        expect(classifyApprovalCategory('memory.put', { origin: 'builtin', sandboxCapability: 'workspace_write' })).toBeUndefined();
        expect(classifyApprovalCategory('web_search', { origin: 'builtin', sandboxCapability: 'workspace_write' })).toEqual('network');
    }

    @Test('local tool registry returns resolved definitions with compatibility metadata')
    async localToolRegistryReturnsResolvedDefinitions() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([new DescribedTool()], memoryStore, sessionStore, activationStore);

        expect(registry.getTools().length).toEqual(1);
        expect(registry.getTool('described')?.description).toEqual('legacy description');
        expect(registry.getToolDefinition('described')).toEqual({
            name: 'described',
            description: 'resolved description',
            inputSchema: { type: 'object' },
            outputSchema: undefined,
            toolset: 'custom',
            source: 'test',
            execution: { readOnly: true }
        });
        expect(registry.getToolDefinitions()).toEqual([{
            name: 'described',
            description: 'resolved description',
            inputSchema: { type: 'object' },
            outputSchema: undefined,
            toolset: 'custom',
            source: 'test',
            execution: { readOnly: true }
        }]);
    }

    @Test('local tool registry invokes tools with session context')
    async localToolRegistryInvokesToolsWithContext() {
        const { memoryStore: store, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([new MemoryPutTool()], store, sessionStore, activationStore);

        await registry.activateTool('s1', 'memory.put');
        const result = await registry.invoke('memory.put', { key: 'topic', value: 'router' }, 's1');
        expect(result.stored).toEqual(true);
        expect((await store.getAll('s1')).length).toEqual(1);
    }

    @Test('local tool registry forwards the turn abort signal into the tool context')
    async localToolRegistryForwardsAbortSignal() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const tool = new ContextRecordingTool();
        const registry = new LocalToolRegistry([tool], memoryStore, sessionStore, activationStore);
        const controller = new AbortController();

        await registry.activateTool('s1', 'context_recording');
        await registry.invoke('context_recording', {}, 's1', 'local-system', undefined, controller.signal);

        expect(tool.lastContext?.signal).toBe(controller.signal);
    }

    @Test('local tool registry returns lightweight stubs by default except registry tools')
    async localToolRegistryReturnsDeferredDefinitions() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([
            new RegistryDiscoveryTool(),
            new DeferredDefinitionTool()
        ], memoryStore, sessionStore, activationStore);

        expect(registry.getToolDefinition('tool_search', 's1')).toEqual({
            name: 'tool_search',
            description: 'search tools',
            inputSchema: {
                type: 'object',
                properties: {
                    query: { type: 'string' }
                }
            },
            outputSchema: undefined,
            toolset: 'registry',
            source: 'test',
            execution: { readOnly: true }
        });
        expect(registry.getToolDefinition('heavy_tool', 's1')).toEqual({
            name: 'heavy_tool',
            description: 'heavy schema tool',
            toolset: 'custom',
            source: 'test',
            execution: {
                readOnly: true,
                timeoutMs: 25,
                retryPolicy: { maxRetries: 1, delayMs: 1 },
                rateLimit: { maxCalls: 2, windowMs: 1000, scope: 'session' },
                redactOutput: true,
                auditEnabled: true
            },
            canonicalName: undefined,
            aliases: undefined,
            tags: undefined,
            activation: undefined,
            provenance: undefined
        });
    }

    @Test('local tool registry exposes full schema only after session activation')
    async localToolRegistryActivatesDefinitionsPerSession() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([
            new RegistryDiscoveryTool(),
            new DeferredDefinitionTool()
        ], memoryStore, sessionStore, activationStore);

        expect(registry.getToolDefinition('heavy_tool', 's1')?.inputSchema).toEqual(undefined);
        await registry.activateTool('s1', 'heavy_tool');
        expect(registry.getToolDefinition('heavy_tool', 's1')?.inputSchema).toEqual({
            type: 'object',
            properties: {
                value: { type: 'string' },
                count: { type: 'number' }
            },
            required: ['value']
        });
        expect(registry.getToolDefinition('heavy_tool', 's1')?.outputSchema).toEqual({
            type: 'object',
            properties: {
                value: { type: 'string' },
                count: { type: 'number' }
            },
            required: ['value']
        });
        expect(registry.getToolDefinition('heavy_tool', 's2')?.inputSchema).toEqual(undefined);
    }

    @Test('local tool registry exposes deferred schemas through callable definitions before activation')
    async localToolRegistryExposesDeferredCallableDefinitions() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([
            new RegistryDiscoveryTool(),
            new MetadataDefinitionTool()
        ], memoryStore, sessionStore, activationStore);

        const lightweight = registry.getToolDefinition('metadata_tool', 's1');
        const callable = registry.getCallableToolDefinitions('s1').find(tool => tool.name === 'metadata_tool');

        expect(lightweight?.inputSchema).toEqual(undefined);
        expect(callable?.inputSchema).toEqual({
            type: 'object',
            properties: {
                value: { type: 'string' }
            },
            required: ['value']
        });
        expect(callable?.activation).toEqual({ kind: 'deferred', scope: 'session', activated: false });
    }

    @Test('local tool registry preserves provenance and activation metadata on lightweight and activated definitions')
    async localToolRegistryPreservesMetadataAcrossActivationStates() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([
            new RegistryDiscoveryTool(),
            new MetadataDefinitionTool()
        ], memoryStore, sessionStore, activationStore);

        expect(registry.getToolDefinition('metadata_tool', 's1')).toEqual({
            name: 'metadata_tool',
            description: 'metadata aware tool',
            outputSchema: undefined,
            toolset: 'custom',
            source: 'skill',
            execution: { readOnly: true },
            canonicalName: 'skill.demo.metadata_tool',
            aliases: ['demo-tool'],
            tags: ['skill', 'demo'],
            activation: { kind: 'deferred', scope: 'session', activated: false },
            provenance: { origin: 'skill', skillId: 'demo', sessionScoped: true }
        });

        await registry.activateTool('s1', 'metadata_tool');
        expect(registry.getToolDefinition('metadata_tool', 's1')).toEqual({
            name: 'metadata_tool',
            description: 'metadata aware tool',
            inputSchema: {
                type: 'object',
                properties: {
                    value: { type: 'string' }
                },
                required: ['value']
            },
            toolset: 'custom',
            source: 'skill',
            execution: { readOnly: true },
            canonicalName: 'skill.demo.metadata_tool',
            aliases: ['demo-tool'],
            tags: ['skill', 'demo'],
            activation: { kind: 'deferred', scope: 'session', activated: true },
            provenance: { origin: 'skill', skillId: 'demo', sessionScoped: true }
        });

        expect(registry.getToolDefinition('metadata_tool', 's2')).toEqual({
            name: 'metadata_tool',
            description: 'metadata aware tool',
            outputSchema: undefined,
            toolset: 'custom',
            source: 'skill',
            execution: { readOnly: true },
            canonicalName: 'skill.demo.metadata_tool',
            aliases: ['demo-tool'],
            tags: ['skill', 'demo'],
            activation: { kind: 'deferred', scope: 'session', activated: false },
            provenance: { origin: 'skill', skillId: 'demo', sessionScoped: true }
        });
    }

    @Test('local tool registry rejects invoke before activation and allows it after activation')
    async localToolRegistryRequiresActivationForDeferredTools() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([
            new RegistryDiscoveryTool(),
            new DeferredDefinitionTool()
        ], memoryStore, sessionStore, activationStore);

        const search = await registry.invoke('tool_search', { query: 'heavy' }, 's1');
        expect(search.query).toEqual('heavy');

        let error: Error | undefined;
        try {
            await registry.invoke('heavy_tool', { value: 'x' }, 's1');
        } catch (err) {
            error = err as Error;
        }
        expect(error?.message).toContain('heavy_tool');
        expect(error?.message).toContain('activate');
        expect(error?.message).not.toContain('tool_inspect');

        await registry.activateTool('s1', 'heavy_tool');
        const result = await registry.invoke('heavy_tool', { value: 'x' }, 's1');
        expect(result).toEqual({ value: 'x' });
    }

    @Test('agent tools module registers tool definitions into registry')
    async agentToolsModuleRegistersDefinitions() {
        const ctx = await Application.run(AgentToolsModule, {
            providers: [
                ...withAgentToolsOptions({
                    web: {
                        search: {
                            async search(query: string) {
                                return [{ title: query, url: 'https://example.com' }];
                            }
                        }
                    }
                }),
                ...withToolTestAdapters()
            ]
        });
        try {
            const registry = ctx.get(ToolRegistry);
            const definitions = registry.getToolDefinitions();
            expect(definitions.some(tool => tool.name === 'read_file')).toEqual(true);
            expect(definitions.some(tool => tool.name === 'web_search')).toEqual(true);
            expect(definitions.find(tool => tool.name === 'calculator')?.execution?.readOnly).toEqual(true);
        } finally {
            await ctx.close();
        }
    }

    @Test('default sandbox policy resolves capability-specific runtime defaults')
    defaultSandboxPolicyResolvesCapabilityDefaults() {
        const codeExec = resolveDefaultToolSandboxPolicy('code_exec', '/workspace');
        expect(codeExec?.enabled).toEqual(true);
        expect(codeExec?.isolationLevel).toEqual('process');
        expect(codeExec?.networkAccess).toEqual('none');
        expect(codeExec?.workingDirectory).toEqual('/workspace');
        expect(codeExec?.allowedWritePaths).toContain('/workspace');

        const processExec = resolveDefaultToolSandboxPolicy('process_exec', '/workspace');
        expect(processExec?.enabled).toEqual(true);
        expect(processExec?.networkAccess).toEqual('full');
        expect(processExec?.workingDirectory).toEqual('/workspace');

        expect(resolveDefaultToolSandboxPolicy('readonly_fs', '/workspace')).toEqual(null);
    }

    @Test('agent tools module assigns default sandbox metadata by toolset')
    async agentToolsModuleAssignsDefaultSandboxMetadata() {
        const ctx = await Application.run(AgentToolsModule, {
            providers: [
                ...withAgentToolsOptions({
                    registration: {
                        groups: {
                            terminal: true,
                            process: true,
                            git: true,
                            code_execution: true,
                            ai_cli: true
                        }
                    },
                    web: {
                        search: {
                            async search(query: string) {
                                return [{ title: query, url: 'https://example.com' }];
                            }
                        }
                    }
                }),
                ...withToolTestAdapters()
            ]
        });
        try {
            const registry = ctx.get(ToolRegistry);
            const terminal = registry.getToolDefinition('terminal');
            const processStart = registry.getToolDefinition('process.start');
            const git = registry.getToolDefinition('git_operations');
            const executeCode = registry.getToolDefinition('execute_code');
            const aiCli = registry.getToolDefinition('ai_cli');

            expect(terminal?.execution?.sandboxCapability).toEqual('process_exec');
            expect(terminal?.execution?.sandbox?.enabled).toEqual(true);
            expect(terminal?.execution?.sandbox?.isolationLevel).toEqual('process');

            expect(processStart?.execution?.sandboxCapability).toEqual('process_exec');
            expect(processStart?.execution?.sandbox?.enabled).toEqual(true);

            expect(git?.execution?.sandboxCapability).toEqual('vcs_exec');
            expect(git?.execution?.sandbox?.enabled).toEqual(true);

            expect(executeCode?.execution?.sandboxCapability).toEqual('code_exec');
            expect(executeCode?.execution?.sandbox?.networkAccess).toEqual('none');
            expect(executeCode?.execution?.sandbox?.allowedWritePaths?.length).toBeGreaterThan(0);

            expect(aiCli?.execution?.sandboxCapability).toEqual('process_exec');
            expect(aiCli?.execution?.sandbox?.enabled).toEqual(true);
        } finally {
            await ctx.close();
        }
    }

    @Test('local tool registry preserves explicit sandbox overrides over inferred defaults')
    async localToolRegistryPreservesExplicitSandboxOverrides() {
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([new ExplicitSandboxTool()], memoryStore, sessionStore, activationStore);
        const definition = registry.getToolDefinition('explicit_sandbox');

        expect(definition?.execution?.sandboxCapability).toEqual('process_exec');
        expect(definition?.execution?.sandbox).toEqual({
            enabled: true,
            isolationLevel: 'container',
            networkAccess: 'none',
            workingDirectory: '/explicit'
        });
    }

    @Test('agent tools module supports runtime registry invocation')
    async agentToolsModuleInvokesRegisteredTool() {
        const ctx = await Application.run(AgentToolsModule, {
            providers: [
                ...withAgentToolsOptions({
                    web: {
                        search: {
                            async search(query: string, limit?: number) {
                                return [{ title: `${query}:${limit}`, url: 'https://example.com', snippet: 'ok' }];
                            }
                        }
                    }
                }),
                ...withToolTestAdapters(),
                ...provideAgentOrm({ type: 'sqljs' as any, autoLoadEntities: false as any, synchronize: true, autoSave: false, entities: [] } as any)
            ]
        });
        try {
            const registry = ctx.get(ToolRegistry);
            await registry.activateTool('s1', 'web_search');
            const result = await registry.invoke('web_search', { query: 'router', limit: 2 }, 's1');
            expect(result.results.length).toEqual(1);
            expect(result.results[0].title).toEqual('router:2');
        } finally {
            await ctx.close();
        }
    }

    @Test('agent tools module keeps http and terminal opt-in while exposing registry tools')
    async agentToolsModuleKeepsHttpAndTerminalOptInWhileExposingRegistryTools() {
        const ctx = await Application.run(AgentToolsModule, {
            providers: [...withToolTestAdapters()]
        });
        try {
            const registry = ctx.get(ToolRegistry);
            const definitions = registry.getToolDefinitions();
            expect(definitions.some(tool => tool.name === 'memory.list')).toEqual(true);
            expect(definitions.some(tool => tool.name === 'memory.delete')).toEqual(true);
            expect(definitions.some(tool => tool.name === 'http_fetch')).toEqual(false);
            expect(definitions.some(tool => tool.name === 'http_request')).toEqual(false);
            expect(definitions.some(tool => tool.name === 'tool_search')).toEqual(true);
            expect(definitions.some(tool => tool.name === 'tool_inspect')).toEqual(true);
            expect(definitions.some(tool => tool.name === 'terminal')).toEqual(false);
        } finally {
            await ctx.close();
        }
    }

    @Test('http tools are available when explicitly enabled')
    async httpToolsAreAvailableWhenExplicitlyEnabled() {
        const fetchCalls: Array<{ url: string; init?: any; }> = [];
        const ctx = await Application.run(AgentToolsModule, {
            providers: [
                ...withAgentToolsOptions({
                    http: {
                        fetch: (async (url: string, init?: any) => {
                            fetchCalls.push({ url, init });
                            return {
                                ok: true,
                                status: 200,
                                headers: { forEach() { return; } },
                                text: async () => 'ok'
                            };
                        }) as any
                    }
                } as any),
                ...withHttpAgentTools(),
                ...withToolTestAdapters(),
                ...provideAgentOrm({ type: 'sqljs' as any, autoLoadEntities: false as any, synchronize: true, autoSave: false, entities: [] } as any)
            ]
        });
        try {
            const registry = ctx.get(ToolRegistry);
            expect(registry.getToolDefinitions().some(tool => tool.name === 'http_fetch')).toEqual(true);
            expect(registry.getToolDefinitions().some(tool => tool.name === 'http_request')).toEqual(true);

            await registry.activateTool('s1', 'http_fetch');
            const fetched = await registry.invoke('http_fetch', { url: 'https://example.com/http' }, 's1');
            expect(fetched.status).toEqual(200);
            expect(fetchCalls[0].url).toEqual('https://example.com/http');

            const inspected = await registry.invoke('tool_inspect', { name: 'memory.list' }, 's1');
            expect(inspected.tool.name).toEqual('memory.list');
        } finally {
            await ctx.close();
        }
    }

    @Test('agent tools module registers memory tools but keeps terminal opt-in')
    async agentToolsModuleRegistersMemoryToolsButKeepsTerminalOptIn() {
        const ctx = await Application.run(AgentToolsModule, {
            providers: [...withToolTestAdapters()]
        });
        try {
            const registry = ctx.get(ToolRegistry);
            const definitions = registry.getToolDefinitions();
            expect(definitions.some(tool => tool.name === 'memory.list')).toEqual(true);
            expect(definitions.some(tool => tool.name === 'memory.delete')).toEqual(true);
            expect(definitions.some(tool => tool.name === 'terminal')).toEqual(false);
        } finally {
            await ctx.close();
        }
    }

    @Test('memory tools operate through the registry with session visibility')
    async memoryToolsOperateThroughRegistry() {
        const { memoryStore: store, sessionStore, activationStore } = await bootStores();
        await store.put({ id: 's1-note', sessionId: 's1', key: 'topic', value: 'router', scope: 'session', createdAt: 1 });
        await store.put({ id: 's2-note', sessionId: 's2', key: 'topic', value: 'switch', scope: 'session', createdAt: 2 });
        await store.put({ id: 'global-note', key: 'shared', value: 'policy', scope: 'global', createdAt: 3 });
        const registry = new LocalToolRegistry([new MemoryListTool(), new MemoryDeleteTool()], store, sessionStore, activationStore);

        await registry.activateTool('s1', 'memory.list');
        await registry.activateTool('s1', 'memory.delete');
        const listed = await registry.invoke('memory.list', undefined, 's1');
        expect(listed.records.map((record: any) => record.id)).toEqual(['s1-note', 'global-note']);

        const deleted = await registry.invoke('memory.delete', { id: 's1-note' }, 's1');
        expect(deleted.deleted).toEqual(true);
        expect((await store.getAll('s1')).map(record => record.id)).toEqual(['global-note']);
    }

    @Test('local tool registry invokes activated tools with extended execution metadata')
    async localToolRegistryInvokesActivatedToolsWithExtendedExecutionMetadata() {
        class StrictTool extends DeferredDefinitionTool {
            invocations = 0;
            async invoke(input: any): Promise<any> {
                this.invocations++;
                return input;
            }
        }

        const tool = new StrictTool();
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([new RegistryDiscoveryTool(), tool], memoryStore, sessionStore, activationStore);
        await registry.activateTool('s1', 'heavy_tool');

        const result = await registry.invoke('heavy_tool', { count: 1, value: 'ok' }, 's1');

        expect(result).toEqual({ count: 1, value: 'ok' });
        expect(tool.invocations).toEqual(1);
    }

    @Test('local tool registry passes scheduler into schedule tool context')
    async localToolRegistryPassesSchedulerIntoScheduleToolContext() {
        class FakeScheduler {
            tasks: any[] = [];
            async start() { return; }
            async stop() { return; }
            async schedule(task: any) {
                this.tasks.push(task);
                return task;
            }
            async cancel() { return; }
            getTasks() {
                return this.tasks;
            }
        }

        const scheduler = new FakeScheduler();
        const { memoryStore, sessionStore, activationStore } = await bootStores();
        const registry = new LocalToolRegistry([new ScheduleTool(new RandomUuidGenerator(), { get: () => scheduler } as any)], memoryStore, sessionStore, activationStore);
        await registry.activateTool('session-reg', 'schedule');
        await registry.invoke('schedule', { action: 'create', prompt: 'hello' }, 'session-reg');
        expect(scheduler.tasks.length).toEqual(1);
        expect(scheduler.tasks[0].sessionId).toEqual('session-reg');
    }
}

function withToolTestAdapters(): any[] {
    const mockSpawn = { spawn: async () => ({ output: '', turnCount: 0, toolCalls: 0 }) };
    const mockWeather = { getCurrentWeather: async () => ({}), getForecast: async () => ({}) };
    const mockLlm = { execute: async () => ({ content: '' }) };
    const mockPipeline = { list: async () => [], define: async () => ({}), execute: async () => ({}), get: async () => null, delete: async () => true };
    return [
        { provide: SpawnAgentAdapter, useValue: mockSpawn },
        { provide: WeatherAdapter, useValue: mockWeather },
        { provide: LlmTaskAdapter, useValue: mockLlm },
        { provide: PipelineAdapter, useValue: mockPipeline },
    ];
}

import { NodeChildProcessSandboxExecutor, NoopSandboxExecutor, restrictedSandboxPolicy, createSandboxPolicy } from '../src/harness/SandboxExecutor';

@Suite('Sandbox executor')
export class SandboxExecutorTest {
    @Test('NodeChildProcessSandboxExecutor is supported')
    nodeChildProcessSandboxIsSupported() {
        const executor = new NodeChildProcessSandboxExecutor();
        expect(executor.isSupported()).toEqual(true);
    }

    @Test('NoopSandboxExecutor is supported')
    noopSandboxIsSupported() {
        const executor = new NoopSandboxExecutor();
        expect(executor.isSupported()).toEqual(true);
    }

    @Test('restrictedSandboxPolicy has correct defaults')
    restrictedPolicyDefaults() {
        expect(restrictedSandboxPolicy.enabled).toEqual(true);
        expect(restrictedSandboxPolicy.isolationLevel).toEqual('process');
        expect(restrictedSandboxPolicy.resourceLimits?.wallTimeMs).toEqual(60000);
        expect(restrictedSandboxPolicy.resourceLimits?.memoryBytes).toEqual(256 * 1024 * 1024);
        expect(restrictedSandboxPolicy.networkAccess).toEqual('none');
    }

    @Test('createSandboxPolicy merges overrides')
    createSandboxPolicyMerges() {
        const policy = createSandboxPolicy({
            enabled: true,
            isolationLevel: 'container',
            networkAccess: 'outbound'
        });
        expect(policy.enabled).toEqual(true);
        expect(policy.isolationLevel).toEqual('container');
        expect(policy.networkAccess).toEqual('outbound');
    }

    @Test('NodeChildProcessSandboxExecutor executes command')
    async nodeChildProcessExecutesCommand() {
        const executor = new NodeChildProcessSandboxExecutor();
        const result = await executor.execute('echo', ['hello'], {
            policy: { enabled: true, isolationLevel: 'process', workingDirectory: '/tmp' }
        });
        expect(result.exitCode).toEqual(0);
        expect(result.stdout.trim()).toEqual('hello');
        expect(result.wallTimeMs).toBeGreaterThanOrEqual(0);
    }

    @Test('NodeChildProcessSandboxExecutor handles non-zero exit code')
    async nodeChildProcessHandlesNonZeroExit() {
        const executor = new NodeChildProcessSandboxExecutor();
        const result = await executor.execute('ls', ['/nonexistent_path_12345'], {
            policy: { enabled: true, isolationLevel: 'process', workingDirectory: '/tmp' }
        });
        expect(result.exitCode).not.toEqual(0);
        expect(result.stderr).toContain('No such file');
    }

    @Test('NodeChildProcessSandboxExecutor respects wall time limit')
    async nodeChildProcessRespectsWallTimeLimit() {
        const executor = new NodeChildProcessSandboxExecutor();
        const result = await executor.execute('sleep', ['10'], {
            policy: {
                enabled: true,
                isolationLevel: 'process',
                resourceLimits: { wallTimeMs: 100 }
            },
            timeoutMs: 100
        });
        expect(result.killedByLimits).toEqual(true);
    }
}
