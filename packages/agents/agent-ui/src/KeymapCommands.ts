import {
    CONSOLE_GLOBAL_ACTIONS,
    GlobalAction,
    KeymapContext,
    isGlobalAction,
    isKeymapContext
} from './Keymap';
import { VIM_ACTION_NAMES, isConsoleVimAction } from './Vim';
import { formatUiNotice, formatKeymapActionLabel, formatPanelLabel as panelLabel, type UiTranslator } from './agent-ui.i18n';

export interface KeymapCommandHost {
    translator?: UiTranslator | null;
    state: any;
    globalKeymap: any;
    keymapRecording?: { context: KeymapContext; action: GlobalAction };
    persistGlobalKeymap(): Promise<void>;
    notify(message: string): void;
}

export function resolveKeymapContext(host: KeymapCommandHost): KeymapContext {
    if (host.state.focusLayers.hasApprovalFocus()) return 'approval';
    if (host.state.focusLayers.hasMessageFocus() || host.state.focusLayers.hasMessageDetailFocus() || host.state.hasTextOverlayFocus()) return 'pager';
    if (host.state.focusLayers.hasSessionFocus() || host.state.focusLayers.hasTaskFocus() || host.state.focusLayers.hasScheduledJobFocus()
        || host.state.focusLayers.hasToolFocus() || host.state.focusLayers.hasBlockingSelectMenu()) return 'list';
    if (host.state.inputFocused && !host.state.focusLayers.isAnyFocusActive()) return 'composer';
    return 'global';
}

/** A trailing context token (`set <key> <action> <context>`) or undefined. */
function resolveTrailingContext(value?: string): KeymapContext | undefined {
    const token = String(value || '').trim().toLowerCase();
    return token && isKeymapContext(token) ? token as KeymapContext : undefined;
}

export async function runKeymapCommand(host: KeymapCommandHost, args: string): Promise<void> {
    const rawTokens = String(args || '').trim().split(/\s+/).filter(Boolean);
    const first = (rawTokens[0] || '').toLowerCase();
    const isScopeToken = ['global', 'vim', 'composer', 'list', 'approval', 'pager'].includes(first);
    const scope = isScopeToken && (rawTokens.length > 1 || first !== 'list')
        ? rawTokens.shift()!.toLowerCase()
        : '';
    const context: KeymapContext = isKeymapContext(scope) ? scope : 'global';
    const tokens = rawTokens;
    const action = (tokens[0] || 'list').toLowerCase();
    if (action === 'list') {
        const globalEntries = Object.entries(host.globalKeymap!.effectiveBindings(context)).map(([key, value]) => `${key} -> ${formatKeymapActionLabel(host.translator, String(value))}`);
        const vimEntries = Object.entries(host.state.effectiveVimBindings).map(([key, value]) => `vim:${key} -> ${value}`);
        const entries = [...(scope === 'vim' ? [] : globalEntries), ...(scope === '' || scope === 'vim' ? vimEntries : [])];
        if (!entries.length) {
            host.notify(formatUiNotice(host.translator, 'keyBindings'));
            return;
        }
        host.state.openTextOverlay(scope
            ? panelLabel(host.translator, 'keymap', 'overlayTitleScope', 'Keymap {scope}', { scope })
            : panelLabel(host.translator, 'keymap', 'overlayTitle', 'Keymap'), entries);
        return;
    }
    if (action === 'set') {
        const key = tokens[1];
        const target = tokens[2];
        if (!key || !target) {
            host.notify(formatUiNotice(host.translator, 'keymapUsageSet'));
            return;
        }
        // The registry documents `set <key> <action> [context]`; the trailing
        // context used to be ignored, so a scoped binding silently went global.
        const setContext = resolveTrailingContext(tokens[3]) ?? context;
        if (scope !== 'vim' && isGlobalAction(target) && host.globalKeymap!.set(key, target, setContext)) {
            await host.persistGlobalKeymap();
            const conflicts = host.globalKeymap!.conflicts(key, target, setContext);
            const conflictText = conflicts.length
                ? panelLabel(host.translator, 'keymap', 'conflictsWith', '  conflicts with {list}', { list: conflicts.map(({ context: c, action: a }: any) => `${c}:${a}`).join(', ') })
                : '';
            host.notify(formatUiNotice(host.translator, 'keymapSetWithConflict', { key: key, target: formatKeymapActionLabel(host.translator, target), conflictText: conflictText }));
            return;
        }
        if ((scope === 'vim' || scope === '') && isConsoleVimAction(target) && host.state.setVimBinding(key, target)) {
            host.notify(formatUiNotice(host.translator, 'vimKeymapSet', { key: key, target: formatKeymapActionLabel(host.translator, target) }));
            return;
        }
        host.notify(formatUiNotice(host.translator, 'unknownKeymapActionInfo', { target: target, globalActions: CONSOLE_GLOBAL_ACTIONS.join(', '), vimActions: VIM_ACTION_NAMES.join(', ') }));
        return;
    }
    if (action === 'unset') {
        const key = tokens[1];
        if (!key) {
            host.notify(formatUiNotice(host.translator, 'keymapUsageUnset'));
            return;
        }
        const unsetContext = resolveTrailingContext(tokens[2]) ?? context;
        if (scope !== 'vim' && host.globalKeymap!.unset(key, unsetContext)) {
            await host.persistGlobalKeymap();
            host.notify(formatUiNotice(host.translator, 'contextKeymapUnset', { context: context === 'global' ? 'Global' : context, key: key }));
            return;
        }
        if ((scope === 'vim' || scope === '') && host.state.unsetVimBinding(key)) {
            host.notify(formatUiNotice(host.translator, 'vimKeymapUnset', { key: key }));
            return;
        }
        host.notify(formatUiNotice(host.translator, 'bindingKey', { key: key }));
        return;
    }
    if (action === 'reset') {
        if (scope === '' || scope === 'vim') host.state.resetVimBindings();
        if (scope === '' || scope === 'global' || isKeymapContext(scope)) {
            host.globalKeymap!.reset(scope === '' ? undefined : context);
            await host.persistGlobalKeymap();
        }
        host.notify(formatUiNotice(host.translator, 'keymapResetDefaults'));
        return;
    }
    if (action === 'record') {
        const target = tokens[1];
        if (!target) {
            host.notify(formatUiNotice(host.translator, 'keymapUsageRecord'));
            return;
        }
        if (scope === 'vim' || !isGlobalAction(target)) {
            host.notify(formatUiNotice(host.translator, 'unknownKeymapAction', { target: target, globalActions: CONSOLE_GLOBAL_ACTIONS.join(', ') }));
            return;
        }
        host.keymapRecording = { context, action: target };
        host.notify(formatUiNotice(host.translator, 'recordingKeyPress', { target: formatKeymapActionLabel(host.translator, target), context: context }));
        return;
    }
    host.notify(formatUiNotice(host.translator, 'keymapUsage'));
}
