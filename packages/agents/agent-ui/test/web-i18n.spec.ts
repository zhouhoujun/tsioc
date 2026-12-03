import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { createAgentWebTranslator, resolveAgentWebLocale } from '../web/web-i18n';

@Suite('web i18n shared catalog')
export class WebI18nTest {
    @Test('normalizes supported browser locales')
    locales(): void {
        expect(resolveAgentWebLocale('zh')).toEqual('zh-CN');
        expect(resolveAgentWebLocale('zh-TW')).toEqual('zh-CN');
        expect(resolveAgentWebLocale('en-US')).toEqual('en');
        expect(resolveAgentWebLocale('fr-FR')).toEqual('en');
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
