import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { normalizeLoadedMessages } from '../src/AgentConsoleMessageNormalization';
import { renderAgentConsoleMessageItem } from '../src/AgentConsoleMessageItemRenderer';
import { projectInlineDiff } from '../src/AgentConsoleInlineDiff';
import { resolveMessageRowOffset } from '../src/AgentConsoleTranscriptLayout';

const diff = '--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-old\n+new';

@Suite('inline tool diffs')
export class InlineDiffTest {
    @Test('replays older file edit results and respects tool output visibility')
    replay() {
        const [message] = normalizeLoadedMessages([{
            id: 'edit', role: 'tool', name: 'edit_file', createdAt: 1,
            content: JSON.stringify({ path: 'a.txt', diff })
        }]);
        const rows = renderAgentConsoleMessageItem(message).diffLines;
        expect(rows?.map(row => row.content)).toEqual(['a.txt +1 −1', '@@ -1 +1 @@', '-old', '+new']);
        expect(rows?.slice(2).map(row => row.tokens[0].tone)).toEqual(['diff-remove', 'diff-add']);
        expect(renderAgentConsoleMessageItem(message, { showToolOutput: false }).diffLines).toBeUndefined();
    }

    @Test('bounds the mounted rows and strips terminal controls')
    limits() {
        const rows = projectInlineDiff(`${diff}\n+\u001b[2J\n${'+line\n'.repeat(400)}`, 'edit')!;
        expect(rows).toHaveLength(161);
        expect(rows[4].content).toBe('+�[2J');
        expect(rows[160].content).toBe('…');
    }

    @Test('counts the disclosure and visible diff rows when revealing the next message')
    reveal() {
        const items = [
            { messageId: 'edit', lines: [{ messageId: 'edit' }], diffLines: projectInlineDiff(`${diff}\n context`, 'edit') },
            { lines: [{ messageId: 'next' }] }
        ];
        expect(resolveMessageRowOffset(items, 'next')).toBe(6);
        expect(resolveMessageRowOffset(items, 'next', id => id === 'edit')).toBe(7);
    }
}
