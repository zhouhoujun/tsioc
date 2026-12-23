import { batchReactiveUpdates } from '@tsdi/components';
import { dismissBackgroundPanels } from './DialogExclusivity';
import type { SelectMenu, SelectOption, AgentSessionState } from './AgentSessionState';
import { getCommandDefinition } from './CommandRegistry';
import { rankFuzzyOptions } from './Fuzzy';
import { applySuggestion, getArgumentRange, getInputTokenRange, getMentionCandidates, isSuggestionMenu } from './Suggestions';

export function selectAsync(state: AgentSessionState, title: string, options: SelectOption[], selectedIndex = 0, hint?: string, kind?: string, highlightAction?: (value: string) => void | (() => void)): Promise<string | undefined> {
        return new Promise(resolve => {
            state.openSelectMenu(title, options, selectedIndex, hint, kind, highlightAction);
            state.selectMenuAction = async (value: string | undefined) => {
                state.closeSelectMenu();
                resolve(value);
            };
        });
    }

export function openSelectMenu(state: AgentSessionState, title: string, options: SelectOption[], selectedIndex = 0, hint?: string, kind?: string, highlightAction?: (value: string) => void | (() => void)): void {
        batchReactiveUpdates(() => openSelectMenuNow(state, title, options, selectedIndex, hint, kind, highlightAction));
    }

function openSelectMenuNow(state: AgentSessionState, title: string, options: SelectOption[], selectedIndex = 0, hint?: string, kind?: string, highlightAction?: (value: string) => void | (() => void)): void {
        dismissBackgroundPanels(state);
        const currentMenu = state.selectMenu;
        const currentAction = state.selectMenuAction;

        state.selectMenu = {
            title,
            kind,
            hint: hint || state.consoleOptions.selectHint,
            options: options.slice(),
            allOptions: options.slice(),
            filter: '',
            selectedIndex: Math.max(0, Math.min(Math.max(options.length - 1, 0), selectedIndex)),
            parentMenu: currentMenu,
            parentMenuAction: currentAction,
            highlightAction,
            previewUndo: null,
            previewValue: ''
        };
        applySelectMenuPreview(state);
        state.syncDerivedInputFocus();
    }

function applySelectMenuPreview(state: AgentSessionState): void {
        const menu = state.selectMenu;
        if (!menu?.highlightAction || !menu.options.length) return;
        const value = String(menu.options[menu.selectedIndex]?.value || '');
        if (value === menu.previewValue) return;
        menu.previewUndo?.();
        menu.previewUndo = null;
        menu.previewValue = value;
        const undo = menu.highlightAction(value);
        menu.previewUndo = typeof undo === 'function' ? undo : null;
    }

function revertSelectMenuPreview(state: AgentSessionState): void {
        const menu = state.selectMenu;
        menu?.previewUndo?.();
        if (menu) {
            menu.previewUndo = null;
            menu.previewValue = '';
        }
    }

export function closeSelectMenu(state: AgentSessionState): void {
        revertSelectMenuPreview(state);
        batchReactiveUpdates(() => {
            state.selectMenu = undefined;
            state.selectMenuTouched = false;
            state.syncDerivedInputFocus();
        });
    }

export async function dismissSelectMenuLayer(state: AgentSessionState): Promise<void> {
        const currentMenu = state.selectMenu;
        const parentMenu = currentMenu?.parentMenu;
        if (!currentMenu) return;
        // Each palette keystroke reopens the menu, so its parent chain is the
        // query history, not a nested dialog. Esc closes it in one press.
        if (currentMenu.kind === 'palette') {
            await state.cancelSelectMenu();
            return;
        }
        if (parentMenu) {
            state.selectMenuAction = undefined;
            state.closeSelectMenu();
            state.selectMenu = parentMenu;
            state.selectMenuAction = currentMenu.parentMenuAction;
            state.syncDerivedInputFocus();
            return;
        }
        await state.cancelSelectMenu();
    }

export function setSelectMenuIndex(state: AgentSessionState, index: number): void {
        if (!state.selectMenu || !state.selectMenu.options.length) {
            return;
        }
        state.selectMenuTouched = true;
        state.selectMenu.selectedIndex = state.overlayController.clampIndex(index, state.selectMenu.options.length);
        applySelectMenuPreview(state);
    }

export function moveSelectMenu(state: AgentSessionState, delta: number): void {
        state.selectMenuTouched = true;
        if (!state.selectMenu || !state.selectMenu.options.length) {
            return;
        }
        state.selectMenu.selectedIndex = state.overlayController.moveIndex(
            state.selectMenu.selectedIndex,
            delta,
            state.selectMenu.options.length
        );
        applySelectMenuPreview(state);
    }

export function moveSelectMenuToEdge(state: AgentSessionState, edge: 'start' | 'end'): void {
        state.selectMenuTouched = true;
        if (!state.selectMenu || !state.selectMenu.options.length) {
            return;
        }
        state.selectMenu.selectedIndex = edge === 'start'
            ? state.overlayController.homeIndex(state.selectMenu.options.length)
            : state.overlayController.endIndex(state.selectMenu.options.length);
        applySelectMenuPreview(state);
    }

export function moveSelectMenuPage(state: AgentSessionState, direction: 1 | -1): void {
        state.selectMenuTouched = true;
        if (!state.selectMenu || !state.selectMenu.options.length) {
            return;
        }
        state.selectMenu.selectedIndex = state.overlayController.pageIndex(
            state.selectMenu.selectedIndex,
            direction,
            state.selectMenu.options.length
        );
        applySelectMenuPreview(state);
    }

export function isArgumentSuggestionMenu(state: AgentSessionState, menu: SelectMenu | undefined): boolean {
        if (!menu || !isSuggestionMenu(menu) || !state.submitAction) {
            return false;
        }
        return !!getArgumentRange(state.input, state.inputCursor);
    }

export function shouldSubmitConfirmedSelectMenuValue(state: AgentSessionState, menu: SelectMenu | undefined, value?: string): boolean {
        if (!menu || !state.submitAction) {
            return false;
        }
        const resolved = String(value || '').trim();
        if (!resolved) {
            return false;
        }
        if (resolved.startsWith('/')) {
            const def = getCommandDefinition(resolved);
            return !def || !def.needsArgs;
        }
        if (!isSuggestionMenu(menu) || !resolved.startsWith('@')) {
            return false;
        }
        // Only submit for known mention candidates (@workspace, @model, @tools, @session, @toolName).
        // Workspace file/directory path suggestions should insert into input without submitting.
        const mentionCandidates = getMentionCandidates(state.tools);
        return mentionCandidates.includes(resolved);
    }



/** Recompute the visible options for a blocking menu from its full list. */
export function setSelectMenuFilter(state: AgentSessionState, filter: string): void {
        const menu = state.selectMenu;
        if (!menu) return;
        const source = (menu.allOptions || menu.options).slice();
        const value = String(filter || '').toLowerCase();
        menu.allOptions = source;
        menu.filter = value;
        // Fuzzy search instead of substring matching: `drk` finds `dark`, and a
        // title hit ranks above a description-only hit. Equal scores keep the
        // original order so the highlight never jumps between equivalent rows.
        menu.options = value ? rankFuzzyOptions(source, value) : source.slice();
        menu.selectedIndex = 0;
        state.selectMenuTouched = true;
        applySelectMenuPreview(state);
        state.syncDerivedInputFocus();
    }

/**
 * Type-to-filter for blocking select menus.
 *
 * Digits keep their numbered-selection meaning while the filter is empty; once
 * the user has typed a filter they become part of the query (model names such
 * as `gpt-4o`). `q` keeps its dismiss meaning only for an empty filter.
 */
export function applySelectMenuFilterInput(state: AgentSessionState, text: string): boolean {
        const menu = state.selectMenu;
        const raw = String(text || '');
        if (!menu || !raw || /[\r\n\t]/.test(raw)
            || isSuggestionMenu(menu) || menu.kind === 'palette') return false;
        if (/[\u0000-\u001f\u007f]/.test(raw)) return false;
        if (!menu.filter) {
            if (/^[0-9]$/.test(raw)) return false;
            if (/^q$/i.test(raw)) return false;
        }
        setSelectMenuFilter(state, `${menu.filter || ''}${raw}`);
        return true;
    }

export function backspaceSelectMenuFilter(state: AgentSessionState): boolean {
        const menu = state.selectMenu;
        if (!menu || menu.kind === 'palette' || !menu.filter) return false;
        setSelectMenuFilter(state, menu.filter.slice(0, -1));
        return true;
    }

/**
 * Keyboard routing for the open select menu: blocking dialogs take typed text
 * as a filter, then the overlay decides movement/confirm/dismiss. Suggestion
 * and palette menus keep their own query handling.
 */
export function handleSelectMenuInput(state: AgentSessionState, key: string, text: string): boolean {
        const menu = state.selectMenu;
        if (!menu) return false;
        if (!isSuggestionMenu(menu) && menu.kind !== 'palette') {
            if (key === 'backspace' || text === '\b' || text === '\u007f') {
                if (backspaceSelectMenuFilter(state)) return true;
            } else if (applySelectMenuFilterInput(state, text)) {
                return true;
            }
        }
        const decision = state.overlayController.resolveMenuKey(key, text, menu.options.length);
        switch (decision.action) {
            case 'move': moveSelectMenu(state, decision.delta); return true;
            case 'home': moveSelectMenuToEdge(state, 'start'); return true;
            case 'end': moveSelectMenuToEdge(state, 'end'); return true;
            case 'page': moveSelectMenuPage(state, decision.direction); return true;
            case 'accept': void acceptSelectMenu(state); return true;
            case 'complete': void completeSelectMenu(state); return true;
            case 'choose': setSelectMenuIndex(state, decision.index); void acceptSelectMenu(state); return true;
            case 'digit-consume': return true;
            case 'cancel':
                state.setSuppressSuggestionMenu(true);
                void cancelSelectMenu(state);
                return false;
            case 'escape': void dismissSelectMenuLayer(state); return true;
            default: return false;
        }
    }

export async function confirmSelectMenu(state: AgentSessionState, value?: string): Promise<string | undefined> {
        // A filter can leave zero options; Enter must keep the dialog open
        // instead of closing it with an undefined answer.
        if (value === undefined && state.selectMenu && !state.selectMenu.options.length) {
            return undefined;
        }
        const resolved = value ?? state.selectedSelectMenuOption?.value;
        const action = state.selectMenuAction;
        state.selectMenuAction = undefined;
        state.closeSelectMenu();
        await action?.(resolved);
        return resolved;
    }

export async function confirmSelectMenuAndKeepOpen(state: AgentSessionState, value?: string): Promise<string | undefined> {
        const resolved = value ?? state.selectedSelectMenuOption?.value;
        const action = state.selectMenuAction;
        state.selectMenuAction = undefined;
        await action?.(resolved);
        return resolved;
    }

export async function completeSelectMenu(state: AgentSessionState, value?: string): Promise<string | undefined> {
        return state.confirmSelectMenu(value);
    }

export async function acceptSelectMenu(state: AgentSessionState, value?: string): Promise<{ value: string | undefined; submitted: boolean }> {
        const menu = state.selectMenu;
        // Enter executes. A subcommand/enum-argument suggestion (`/statusline
        // list`) restores the word the user already typed, so confirming it
        // must also submit the command; otherwise the first Enter silently
        // closed the menu and only a second Enter ran the command.
        const argumentCompletion = state.isArgumentSuggestionMenu(menu);
        const resolved = await state.confirmSelectMenu(value);
        const submitted = argumentCompletion || state.shouldSubmitConfirmedSelectMenuValue(menu, resolved);
        if (submitted && resolved) {
            if (isSuggestionMenu(menu)) {
                const next = applySuggestion(state.input, state.inputCursor, resolved);
                state.setInput(next.value, next.cursor);
            } else {
                const valueWithSpace = resolved + ' ';
                state.setInput(valueWithSpace, valueWithSpace.length);
            }
            await state.submitAction?.();
        }
        return {
            value: resolved,
            submitted
        };
    }

export async function acceptSelectMenuIndex(state: AgentSessionState, index: number): Promise<{ value: string | undefined; submitted: boolean }> {
        if (!state.selectMenu || !state.selectMenu.options.length) {
            return {
                value: undefined,
                submitted: false
            };
        }
        state.setSelectMenuIndex(index);
        return state.acceptSelectMenu(state.selectedSelectMenuOption?.value);
    }

export async function chooseSelectMenuIndex(state: AgentSessionState, index: number): Promise<void> {
        if (!state.selectMenu || !state.selectMenu.options.length) {
            return;
        }
        state.setSelectMenuIndex(index);
        await state.confirmSelectMenu(state.selectedSelectMenuOption?.value);
    }

export async function cancelSelectMenu(state: AgentSessionState): Promise<void> {
        const action = state.selectMenuAction;
        state.selectMenuAction = undefined;
        state.closeSelectMenu();
        await action?.(undefined);
    }

export async function openSubSelectMenu(state: AgentSessionState, title: string, options: SelectOption[], selectedIndex = 0, hint?: string): Promise<void> {
        dismissBackgroundPanels(state);
        const currentMenu = state.selectMenu;
        const currentAction = state.selectMenuAction;

        state.selectMenu = {
            title,
            hint: hint || state.consoleOptions.selectHint,
            options: options.slice(),
            allOptions: options.slice(),
            filter: '',
            selectedIndex: Math.max(0, Math.min(Math.max(options.length - 1, 0), selectedIndex)),
            parentMenu: currentMenu,
            parentMenuAction: currentAction
        };
        state.syncDerivedInputFocus();
    }

export async function resolveSelectMenu(state: AgentSessionState, value: string | undefined): Promise<void> {
        const action = state.selectMenuAction;
        state.selectMenuAction = undefined;
        state.closeSelectMenu();
        await action?.(value);
    }

export function resolveSelectedSelectMenuOption(state: AgentSessionState): SelectOption | undefined {
        if (!state.selectMenu) {
            return undefined;
        }
        return state.selectMenu.options[state.selectMenu.selectedIndex];
    }
