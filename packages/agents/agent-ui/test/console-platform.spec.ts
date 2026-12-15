import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { buildConsoleAgentOptions, resolveExplicitSessionId } from '@tsdi/agent-ui/console';
import { AgentUiResolvedConfig } from '@tsdi/agent-ui';

@Suite('Agent console platform policy')
export class AgentConsolePlatformPolicyTest {
    @Test('forces compact working presentation in the shell TUI')
    compactWorkingPresentation() {
        const resolved = {
            root: '/root',
            workspace: '/work',
            hooks: {},
            model: { provider: 'echo', model: 'echo' },
            tui: {}
        } as AgentUiResolvedConfig;
        const options = buildConsoleAgentOptions(resolved, {}, {
            ui: { console: { workingPresentation: 'dashboard' } }
        });
        expect(options.ui.console.workingPresentation).toEqual('compact');
        // The host must not force the status rail off; defaults turn it on.
        expect(options.ui.console.showStatusline).not.toEqual(false);
        expect(options.ui.console.showMessageTimestamps).toEqual(false);
        expect(options.ui.console.messageToggleInteraction).toEqual('enter');
        // Gateway trust RPCs read the same CLI config root as hooks.
        expect(options.hooksRoot).toEqual('/root');
        expect(options.trustedProjectsRoot).toEqual('/root');
    }

    @Test('buildConsoleAgentOptions leaves resume selection to the host and defaults to viewport')
    plainChatStartsFreshViewport() {
        const resolved = { workspace: '/work', hooks: {}, model: { provider: 'echo', model: 'echo' }, tui: {} } as AgentUiResolvedConfig;
        const options = buildConsoleAgentOptions(resolved, {}, {});
        expect(resolveExplicitSessionId({}, {})).toEqual(undefined);
        expect(options.bootstrapTurn.enabled).toEqual(false);
        expect(options.bootstrapTurn.sessionId).toEqual('');
        expect(options.ui.console.messageLayout).toEqual('viewport');
    }

    @Test('explicit session is preserved for transcript resume')
    explicitSessionIsResumeOnly() {
        const resolved = { workspace: '/work', hooks: {}, model: { provider: 'echo', model: 'echo' }, tui: {} } as AgentUiResolvedConfig;
        const options = buildConsoleAgentOptions(resolved, { session: 'chat0123456789abcdef0123456789abcdef' }, {});
        expect(resolveExplicitSessionId({ session: 'chat0123456789abcdef0123456789abcdef' }, {})).toEqual('chat0123456789abcdef0123456789abcdef');
        expect(options.bootstrapTurn.sessionId).toEqual('chat0123456789abcdef0123456789abcdef');
        expect(options.ui.console.messageLayout).toEqual('viewport');
    }

    @Test('propagates resolved global instruction docs into agent options')
    instructionDocsFlowIntoAgentOptions() {
        const resolved = {
            workspace: '/work',
            hooks: {},
            instructionDocs: ['/root/AGENTS.md'],
            model: { provider: 'echo', model: 'echo' },
            tui: {}
        } as AgentUiResolvedConfig;
        const options = buildConsoleAgentOptions(resolved, {}, {});
        expect(options.instructionDocs).toEqual(['/root/AGENTS.md']);

        const callOverride = buildConsoleAgentOptions(resolved, {}, { instructionDocs: ['/custom.md'] });
        expect(callOverride.instructionDocs).toEqual(['/custom.md']);
    }
}
