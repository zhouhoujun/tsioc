import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { rankFuzzyOptions, scoreFuzzyMatch } from '../common/fuzzy';
import { COMMON_INPUT_HISTORY_LIMIT, DefaultInputHistoryController } from '../common/input/history';
import { captureTextInputUndo, clearTextInputUndo, redoTextInput, undoTextInput } from '../common/input/undo';
import { detectPasteInsertion, expandPastedTextPlaceholders, shouldCompressPastedText } from '../common/paste-text';
import { fillTemplate, truncateByDisplayWidth } from '../common/text/template';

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



    @Test('template interpolation keeps missing placeholders visible')
    template(): void {
        expect(fillTemplate('Hello {name}', { name: 'Ada' })).toBe('Hello Ada');
        expect(fillTemplate('Hello {name}', {})).toBe('Hello {name}');
        expect(truncateByDisplayWidth('abcdef', 4)).toBe('abc…');
        expect(truncateByDisplayWidth('中文中文', 5)).toBe('中文…');
    }

    @Test('text-input undo/redo restores drafts and paste parts')
    undoRedo(): void {
        const state: any = {
            input: 'one',
            inputCursor: 3,
            pastedTextParts: [],
            inputUndoStack: [],
            inputRedoStack: [],
            setInput(value: string, cursor?: number) { state.input = value; state.inputCursor = cursor ?? value.length; }
        };
        captureTextInputUndo(state);
        state.setInput('two', 3);
        expect(undoTextInput(state)).toBe(true);
        expect(state.input).toBe('one');
        expect(redoTextInput(state)).toBe(true);
        expect(state.input).toBe('two');
        clearTextInputUndo(state);
        expect(undoTextInput(state)).toBe(false);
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
