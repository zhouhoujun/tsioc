import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentConsoleSessionState } from '../src';

/**
 * P318: the console's built-in label sets (`timelineLabels`,
 * `messageStatusLabels`) were hardcoded Chinese, so an en-locale host showed
 * `正在执行` / Chinese timeline sentences while the i18n catalog rendered
 * English. `EN_TIMELINE_LABELS` existed but was only referenced by tests.
 */
@Suite('console default labels follow the locale (P318)')
export class LocaleDefaultsTest {
    private translator(locale: string) {
        return { currentLocale: locale, translate: (key: string) => key } as any;
    }

    @Test('an en locale uses the English timeline/status labels')
    async englishDefaults() {
        const state = new AgentConsoleSessionState(undefined, this.translator('en'));
        expect(state.consoleOptions.timelineLabels.footerDone).toBe('Done');
        expect(state.consoleOptions.timelineLabels.collapsedTurn).toBe('turn {index}');
        expect(state.consoleOptions.messageStatusLabels.success).toBe('Success');
        expect(state.consoleOptions.selectCloseHint).toContain('enter close');
        expect(state.consoleOptions.selectHint).toContain('enter confirm');
        expect(state.consoleOptions.suggestionsHint).toContain('enter 执行');
        expect(state.consoleOptions.approvalsHint).toContain('always allow (session)');
    }

    @Test('a zh locale keeps the Chinese defaults')
    async chineseDefaults() {
        const state = new AgentConsoleSessionState(undefined, this.translator('zh-CN'));
        expect(state.consoleOptions.timelineLabels.footerDone).toBe('完成');
        expect(state.consoleOptions.messageStatusLabels.success).toBe('成功');
        expect(state.consoleOptions.selectCloseHint).toContain('回车 关闭');
        expect(state.consoleOptions.selectHint).toContain('回车 确认');
        expect(state.consoleOptions.suggestionsHint).toContain('回车 执行');
        expect(state.consoleOptions.approvalsHint).toContain('a 允许');
        // `A` disables approval for every gated tool in the session; the hint
        // must not read like a per-tool switch.
        expect(state.consoleOptions.approvalsHint).toContain('本会话始终允许');
    }

    @Test('the status footer reflects execution state from app.state')
    async executionFooter() {
        const state = new AgentConsoleSessionState(undefined, this.translator('en'));
        state.configure({ sessionId: 's1', execution: { active: false, pending: 1, running: { state: 'running' } } });
        expect(state.formatStatusFooter('m', 'p', 'w')).toContain('running in another process');
        state.configure({ sessionId: 's1', execution: { active: true, pending: 3 } });
        expect(state.formatStatusFooter('m', 'p', 'w')).toContain('3 turn(s) pending');
        state.configure({ sessionId: 's2' });
        expect(state.executionState).toBeUndefined();
    }

    @Test('without a translator the built-in defaults stay')
    async noTranslator() {
        const state = new AgentConsoleSessionState();
        expect(state.consoleOptions.timelineLabels.footerDone).toBe('完成');
        expect(state.consoleOptions.messageStatusLabels.success).toBe('成功');
    }
}
