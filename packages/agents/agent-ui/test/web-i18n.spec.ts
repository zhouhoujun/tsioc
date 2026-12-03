import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { createAgentWebTranslator, resolveAgentWebLocale } from '../web/web-i18n';
import { reactive, DefaultReactiveEffect } from '@tsdi/components';
import { openSettingsLanguage } from '../src/AgentConsoleSettingsLanguage';
import { AgentConsoleSessionState } from '../src/AgentConsoleSessionState';
import { restoreWebLocale } from '../web/shell-boot';

@Suite('web i18n shared catalog')
export class WebI18nTest {
    @Test('shell boot reads language from the settings.store.get JSON-RPC result')
    async restoreShellLocale(): Promise<void> {
        const original = globalThis.fetch;
        let request: any;
        globalThis.fetch = (async (_url: any, init: any) => {
            request = JSON.parse(init.body);
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: request.id, result: { language: 'zh-CN' } }));
        }) as typeof fetch;
        try {
            const restored = await restoreWebLocale({ baseUrl: 'http://localhost:3100', token: 'test' });
            expect(request.method).toEqual('settings.store.get');
            expect(request.params).toEqual({ name: 'settings.json' });
            expect(restored.locale).toEqual('zh-CN');
        } finally {
            globalThis.fetch = original;
        }
    }

    @Test('normalizes supported browser locales')
    locales(): void {
        expect(resolveAgentWebLocale('zh')).toEqual('zh-CN');
        expect(resolveAgentWebLocale('zh-TW')).toEqual('zh-CN');
        expect(resolveAgentWebLocale('en-US')).toEqual('en');
        expect(resolveAgentWebLocale('fr-FR')).toEqual('en');
    }

    @Test('settings language changes update translated bindings across applications')
    async runtime(): Promise<void> {
        const locale = { locale: 'en' };
        const shell = reactive({ translator: createAgentWebTranslator(locale) }, new DefaultReactiveEffect());
        const effect = new DefaultReactiveEffect();
        const teams = reactive({ translator: createAgentWebTranslator(locale) }, effect);
        let shellText = '';
        let teamsText = '';
        const shellEffect = new DefaultReactiveEffect();
        const shellView = reactive({ translator: createAgentWebTranslator(locale) }, shellEffect);
        shellEffect.run(() => { shellText = shellView.translator.text('newSession'); });
        effect.run(() => { teamsText = teams.translator.text('teams'); });
        const state = reactive(new AgentConsoleSessionState(), new DefaultReactiveEffect());
        state.localeState = locale;
        const persisted: any[] = [];
        await openSettingsLanguage({
            translator: { currentLocale: 'en', availableLocales: ['en', 'zh-CN'], setLocale() {} },
            select: async () => 'zh-CN', state,
            persistSettings: async (patch: any) => { persisted.push(patch); }, notify() {}
        } as any);
        expect(shellText).toEqual('新建会话');
        expect(teamsText).toEqual(shell.translator.text('teams'));
        expect(persisted).toEqual([{ language: 'zh-CN' }]);
    }

    @Test('uses the canonical agent-ui bundles for web copy and relative time')
    copy(): void {
        const en = createAgentWebTranslator('en-US');
        const zh = createAgentWebTranslator('zh-CN');
        expect(en.text('newSession')).toEqual('New session');
        expect(zh.text('newSession')).toEqual('新建会话');
        expect(en.text('messagesScanned', { messages: 2, sessions: 1 })).toEqual('2 messages · 1 sessions scanned');
        expect(zh.text('messagesScanned', { messages: 2, sessions: 1 })).toEqual('2 条消息 · 扫描 1 个会话');
        expect(zh.relativeTime(Date.now())).toEqual('刚刚');
    }
}
