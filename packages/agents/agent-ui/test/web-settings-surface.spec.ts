import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { restoreAgentWebConsoleDocumentTitle } from '../web-console/settings-surface';

@Suite('web settings surface')
export class AgentWebSettingsSurfaceTest {
    @Test('restores the console session title after the settings page closes')
    async restoresSessionTitle() {
        const doc = { title: 'Settings · TSDI Agent' };
        restoreAgentWebConsoleDocumentTitle(doc as any, { formatTerminalTitle: () => '/ws · idle · s1 · model · /ws · tsdi-agent' });
        expect(doc.title).toEqual('/ws · idle · s1 · model · /ws · tsdi-agent');
        // A host without a terminal title formatter leaves the title untouched.
        doc.title = 'Settings · TSDI Agent';
        restoreAgentWebConsoleDocumentTitle(doc as any, {});
        expect(doc.title).toEqual('Settings · TSDI Agent');
    }
}
