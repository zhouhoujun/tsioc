import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { rankFuzzyOptions, scoreFuzzyMatch } from '../src/fuzzy';
import { COMMON_INPUT_HISTORY_LIMIT, DefaultInputHistoryController } from '../src/input/history';
import { detectPasteInsertion, expandPastedTextPlaceholders, shouldCompressPastedText } from '../src/paste-text';

@Suite('generic text input helpers')
export class GenericTextInputSpec {
    @Test('fuzzy scoring prefers exact, prefix and subsequence matches')
    fuzzy(): void {
        expect(scoreFuzzyMatch('dark', 'dark')).toBe(0);
        expect(scoreFuzzyMatch('dark mode', 'dark')).toBeLessThan(scoreFuzzyMatch('drink', 'drk')!);
        expect(scoreFuzzyMatch('dark', 'drk')).toBeGreaterThan(0);
        expect(scoreFuzzyMatch('light', 'drk')).toBeUndefined();
        expect(rankFuzzyOptions([
            { label: 'Sessions' },
            { label: 'Session settings' },
            { label: 'Workspace' }
        ], 'sess').map(option => option.label)).toEqual(['Sessions', 'Session settings']);
    }

    @Test('compresses large pastes and expands duplicate placeholders in draft order')
    paste(): void {
        expect(shouldCompressPastedText('a\nb')).toBe(false);
        expect(shouldCompressPastedText('a\nb\nc')).toBe(true);
        expect(detectPasteInsertion('one two', 'one X two')).toEqual({ start: 4, removed: 0, text: 'X ' });

        const placeholder = '[Pasted ~3 lines]';
        const parts = [
            { placeholder, text: 'first', start: 20 },
            { placeholder, text: 'second', start: 0 }
        ];
        expect(expandPastedTextPlaceholders(`${placeholder} and ${placeholder}`, parts))
            .toBe('second and first');
    }

    @Test('history navigates newest to oldest and restores the original draft')
    history(): void {
        const state = { input: 'draft', inputHistoryEntries: ['two', 'one'], inputHistoryIndex: -1, inputHistoryDraft: '', setInput(value: string) { state.input = value; } };
        const history = new DefaultInputHistoryController(state);

        expect(history.navigate(-1)).toBe(true);
        expect(state.input).toBe('two');
        expect(history.navigate(-1)).toBe(true);
        expect(state.input).toBe('one');
        expect(history.navigate(1)).toBe(true);
        expect(history.navigate(1)).toBe(true);
        expect(state.input).toBe('draft');
        expect(history.entries()).toEqual(['two', 'one']);
        expect(COMMON_INPUT_HISTORY_LIMIT).toBe(200);
    }
}
