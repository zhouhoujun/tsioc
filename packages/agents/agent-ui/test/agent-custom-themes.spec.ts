import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { buildAgentConsoleThemeCatalog } from '../src/AgentConsoleCustomThemes';

@Suite('agent console custom themes')
export class AgentConsoleCustomThemesTest {
    @Test('registers valid JSON themes and builds console palettes')
    themeCatalog() {
        const catalog = buildAgentConsoleThemeCatalog({
            themes: [
                { name: 'ocean', anchors: { bg: '#001122', fg: '#ddeeff', accent: '#33aaff' } },
                { name: 'bad name', anchors: { bg: 'red', fg: '#fff', accent: '#fff' } }
            ]
        });
        expect(catalog.names).toEqual(['ocean']);
        expect(!!catalog.themes.ocean).toEqual(true);
        expect(catalog.anchors.ocean.accent).toEqual('#33aaff');
        expect(catalog.errors.length).toBeGreaterThan(0);
    }

    @Test('extends a built-in theme for omitted anchors')
    extendsBuiltIn() {
        const catalog = buildAgentConsoleThemeCatalog([
            { name: 'moss', extends: 'dark', anchors: { accent: '#66cc88' } }
        ]);
        expect(catalog.names).toEqual(['moss']);
        expect(catalog.anchors.moss.bg).toMatch(/^#[0-9a-f]{6}$/);
        expect(catalog.anchors.moss.accent).toEqual('#66cc88');
        expect(catalog.themes.moss.sessionsAccent).toContain('#66cc88');
    }

    @Test('ignores malformed catalogues instead of throwing')
    malformed() {
        expect(buildAgentConsoleThemeCatalog(null).names).toEqual([]);
        expect(buildAgentConsoleThemeCatalog([null, 42, {}]).names).toEqual([]);
    }
}
