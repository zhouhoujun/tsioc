import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { ReferencesSection } from '../src/prompt/SystemPromptBuilder';

function context(references: Record<string, any>): any {
    return { sessionId: 's1', tools: [], memory: '', dateTime: '', extra: { references } };
}

@Suite('reference prompt guidance')
export class ReferencesPromptTest {
    @Test('advertises references with descriptions and hides hidden/undescribed ones')
    renders() {
        const text = new ReferencesSection().render(context({
            docs: { path: '/repo/docs', description: 'Product terminology' },
            hidden: { path: '/repo/internal', description: 'Secret', hidden: true },
            bare: { path: '/repo/bare' }
        }));
        expect(text).toContain('## References');
        expect(text).toContain('docs (/repo/docs): Product terminology');
        expect(text).toContain('ref://<alias>/<path>');
        expect(text).not.toContain('Secret');
        expect(text).not.toContain('/repo/bare');
    }

    @Test('renders nothing without described references')
    empty() {
        expect(new ReferencesSection().render(context({}))).toEqual('');
        expect(new ReferencesSection().render(context({ bare: { path: '/x' } }) as any)).toEqual('');
    }
}
