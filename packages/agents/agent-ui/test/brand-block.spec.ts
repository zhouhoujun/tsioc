import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { buildAgentConsoleBrandBlock } from '../src/AgentConsoleBrand';
import { getDisplayWidth } from '../src/AgentConsoleTextWidth';

@Suite('console brand card')
export class ConsoleBrandCardTest {
    @Test('lays out semantic title, rule and meta rows')
    brandCard() {
        const lines = buildAgentConsoleBrandBlock(100, 'TSDI-AGENT', 'deepseek-flash', '/tmp/ws');
        expect(lines.map(line => line.role)).toEqual(['title', 'meta', 'rule', 'meta', 'hint', 'hint']);
        expect(lines[0].text).toContain('T S D I');
        expect(lines[1].text).toEqual('AI coding agent');
        expect(lines[2].text).toEqual('· · ·');
        expect(lines[3].text).toContain('deepseek-flash');
        expect(lines[3].text).toContain('/tmp/ws');
        expect(lines[4].text).toContain('/ commands');
    }

    @Test('clips the meta line instead of overflowing a narrow terminal')
    narrowBrandCard() {
        const lines = buildAgentConsoleBrandBlock(40, 'TSDI-AGENT', 'deepseek-flash', '/home/zhouyou/workspace/sleep-mlt');
        const meta = lines.filter(line => line.role === 'meta').at(-1)!;
        expect(getDisplayWidth(meta.text)).toBeLessThanOrEqual(34);
        expect(meta.text.includes('…')).toEqual(true);
    }
}
