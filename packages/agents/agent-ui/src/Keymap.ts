import { FileAdapter } from '@tsdi/common';
import { Injectable, Optional } from '@tsdi/ioc';
import { PathProvider, resolveDirectory, resolveStoreFile } from './PathProvider';

import { CONSOLE_GLOBAL_ACTIONS, CONSOLE_KEYMAP_CONTEXTS, isKeymapContext } from './KeymapValues';
import type { GlobalAction, KeymapContext } from './KeymapValues';

export * from './KeymapValues';

export const CONSOLE_PAGER_DEFAULT_KEYMAP: Record<string, GlobalAction> = {
    down: 'thread-child-first',
    right: 'thread-cycle-next',
    left: 'thread-cycle-prev',
    up: 'thread-parent',
    pageup: 'message-page-up',
    pagedown: 'message-page-down',
    home: 'message-first',
    end: 'message-last',
    'shift+g': 'message-last-user',
    /** Turn anchors: skip to the previous/next user prompt. */
    '[': 'message-prev-user',
    ']': 'message-next-user',
    'ctrl+u': 'message-half-page-up',
    'ctrl+d': 'message-half-page-down',
    'ctrl+n': 'message-line-up',
    'ctrl+b': 'message-line-down'
};

/** Opens transcript navigation from an empty composer. */
export const CONSOLE_COMPOSER_DEFAULT_KEYMAP: Record<string, GlobalAction> = {
    pageup: 'message-page-up',
    /** While a turn is running, Tab queues the composer draft as the next follow-up prompt. */
    tab: 'queue-follow-up',
    /** Empty composer Ctrl+L clears the visible scrollback without resetting the session. */
    'ctrl+l': 'clear-scrollback',
    /** Readline-style line clear. */
    'ctrl+u': 'clear-input'
};

export const CONSOLE_DEFAULT_KEYMAP: Record<string, GlobalAction> = {
    'ctrl+x n': 'new-session',
    'ctrl+x c': 'compact',
    'ctrl+x x': 'export',
    'ctrl+x u': 'undo',
    'ctrl+x r': 'redo',
    'ctrl+x l': 'sessions',
    /** opencode-style direct picker: opens the searchable session list. */
    'ctrl+o': 'sessions',
    'ctrl+x t': 'toggle-thinking',
    'ctrl+x shift+t': 'theme',
    'ctrl+x m': 'model',
    'ctrl+x a': 'archetypes',
    /** opencode parity: cycle agent profiles without opening the picker. */
    'shift+tab': 'archetype-cycle',
    'ctrl+x s': 'status',
    'ctrl+x shift+s': 'stash-draft',
    'ctrl+x shift+c': 'copy-draft',
    escape: 'interrupt-turn',
    'ctrl+p': 'command-palette',
    'ctrl+g': 'open-editor',
    /** opencode-style leader alias for the external editor. */
    'ctrl+x e': 'open-editor',
    'ctrl+f': 'model-favorite-toggle',
    f2: 'model-cycle-recent',
    'shift+f2': 'model-cycle-recent-back',
    'ctrl+t': 'model-variant-cycle',
    'ctrl+alt+k': 'which-key-toggle',
    'ctrl+x h': 'status-health',
    'ctrl+x g': 'timeline-mode',
    /** Keep this draft next in line without interrupting the running turn. */
    'ctrl+x enter': 'queue-priority',
    /** opencode-style tab navigation; Ctrl+Shift+T reopens the last closed tab. */
    'ctrl+tab': 'tab-next',
    'ctrl+shift+tab': 'tab-prev',
    'ctrl+shift+t': 'tab-reopen',
    /** opencode-style close for the active session tab. */
    'ctrl+x w': 'tab-close',
    // Browsers reserve Ctrl+Tab / Ctrl+Shift+T; these aliases keep the same
    // actions reachable from the web console.
    'alt+]': 'tab-next',
    'alt+[': 'tab-prev',
    'alt+shift+t': 'tab-reopen',
    /** opencode-style quick switch: the first nine tabs by strip order. */
    'alt+1': 'tab-select-1',
    'alt+2': 'tab-select-2',
    'alt+3': 'tab-select-3',
    'alt+4': 'tab-select-4',
    'alt+5': 'tab-select-5',
    'alt+6': 'tab-select-6',
    'alt+7': 'tab-select-7',
    'alt+8': 'tab-select-8',
    'alt+9': 'tab-select-9',
    /** Visit history for tabs; browsers do not reserve this combination. */
    'ctrl+alt+left': 'tab-history-back',
    'ctrl+alt+right': 'tab-history-forward'
};
export function normalizeKeySequence(value: string): string {
    return String(value || '').trim().toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ');
}

export function isGlobalAction(value: string): value is GlobalAction {
    return CONSOLE_GLOBAL_ACTIONS.includes(value as GlobalAction);
}

export function isThreadNavigationAction(action: string): boolean {
    return action === 'thread-child-first' || action === 'thread-cycle-next'
        || action === 'thread-cycle-prev' || action === 'thread-parent';
}

export function isMessageNavigationAction(action: string): boolean {
    return action === 'message-page-up' || action === 'message-page-down'
        || action === 'message-half-page-up' || action === 'message-half-page-down'
        || action === 'message-line-up' || action === 'message-line-down'
        || action === 'message-first' || action === 'message-last'
        || action === 'message-last-user'
        || action === 'message-prev-user' || action === 'message-next-user';
}

export function fuzzyMatchCommand(command: string, query: string): boolean {
    const target = command.toLowerCase();
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    let index = 0;
    for (const char of target) {
        if (char === needle[index]) index += 1;
        if (index === needle.length) return true;
    }
    return false;
}

@Injectable()
export class Keymap {
    private overrides: Record<string, GlobalAction | null> = {};
    private contextOverrides: Partial<Record<KeymapContext, Record<string, GlobalAction | null>>> = {};

    configure(overrides?: Record<string, string | null>): void {
        this.overrides = {};
        Object.entries(overrides || {}).forEach(([sequence, action]) => {
            const normalized = normalizeKeySequence(sequence);
            if (normalized && (action === null || isGlobalAction(action))) {
                this.overrides[normalized] = action;
            }
        });
    }

    configureContext(context: KeymapContext, overrides?: Record<string, string | null>): void {
        const map: Record<string, GlobalAction | null> = {};
        Object.entries(overrides || {}).forEach(([sequence, action]) => {
            const normalized = normalizeKeySequence(sequence);
            if (normalized && (action === null || isGlobalAction(action))) {
                map[normalized] = action;
            }
        });
        this.contextOverrides = { ...this.contextOverrides, [context]: map };
    }

    get customBindings(): Record<string, GlobalAction | null> {
        return { ...this.overrides };
    }

    customBindingsFor(context: KeymapContext): Record<string, GlobalAction | null> {
        if (context === 'global') return this.customBindings;
        return { ...(this.contextOverrides[context] || {}) };
    }

    effectiveBindings(context: KeymapContext = 'global'): Record<string, GlobalAction> {
        const bindings: Record<string, GlobalAction> = {
            ...CONSOLE_DEFAULT_KEYMAP,
            ...(context === 'composer' ? CONSOLE_COMPOSER_DEFAULT_KEYMAP : {}),
            ...(context === 'pager' ? CONSOLE_PAGER_DEFAULT_KEYMAP : {})
        };
        Object.entries(this.overrides).forEach(([sequence, action]) => {
            if (action) bindings[sequence] = action;
            else delete bindings[sequence];
        });
        if (context !== 'global') {
            Object.entries(this.contextOverrides[context] || {}).forEach(([sequence, action]) => {
                if (action) bindings[sequence] = action;
                else delete bindings[sequence];
            });
        }
        return bindings;
    }

    set(sequence: string, action: string, context: KeymapContext = 'global'): boolean {
        const normalized = normalizeKeySequence(sequence);
        if (!normalized || !isGlobalAction(action)) return false;
        if (context === 'global') {
            this.overrides = { ...this.overrides, [normalized]: action };
        } else {
            this.contextOverrides = {
                ...this.contextOverrides,
                [context]: { ...(this.contextOverrides[context] || {}), [normalized]: action }
            };
        }
        return true;
    }

    unset(sequence: string, context: KeymapContext = 'global'): boolean {
        const normalized = normalizeKeySequence(sequence);
        if (!normalized || !this.effectiveBindings(context)[normalized]) return false;
        if (context === 'global') {
            this.overrides = { ...this.overrides, [normalized]: null };
        } else {
            this.contextOverrides = {
                ...this.contextOverrides,
                [context]: { ...(this.contextOverrides[context] || {}), [normalized]: null }
            };
        }
        return true;
    }

    reset(context?: KeymapContext): void {
        if (!context || context === 'global') {
            this.overrides = {};
            if (!context) this.contextOverrides = {};
            return;
        }
        this.contextOverrides = { ...this.contextOverrides, [context]: {} };
    }

    resolve(sequence: string, context: KeymapContext = 'global'): GlobalAction | undefined {
        return this.effectiveBindings(context)[normalizeKeySequence(sequence)];
    }

    conflicts(sequence: string, action: GlobalAction, context: KeymapContext): Array<{ context: KeymapContext; action: GlobalAction }> {
        const normalized = normalizeKeySequence(sequence);
        const found: Array<{ context: KeymapContext; action: GlobalAction }> = [];
        CONSOLE_KEYMAP_CONTEXTS.forEach(other => {
            if (other === context) return;
            const existing = this.effectiveBindings(other)[normalized];
            if (existing && existing !== action) found.push({ context: other, action: existing });
        });
        return found;
    }
}

@Injectable()
export class KeymapStore {
    constructor(@Optional() private fileAdapter?: FileAdapter | null, @Optional() private paths?: PathProvider | null) {}

    async load(workspace: string): Promise<Record<string, string | null>> {
        const parsed = await this.read(workspace);
        return parsed?.bindings && typeof parsed.bindings === 'object'
            ? parsed.bindings as Record<string, string | null>
            : {};
    }

    async loadContexts(workspace: string): Promise<Partial<Record<KeymapContext, Record<string, string | null>>>> {
        const parsed = await this.read(workspace);
        if (!parsed?.contexts || typeof parsed.contexts !== 'object') return {};
        const result: Partial<Record<KeymapContext, Record<string, string | null>>> = {};
        Object.entries(parsed.contexts).forEach(([context, bindings]) => {
            if (isKeymapContext(context) && bindings && typeof bindings === 'object') {
                result[context] = bindings as Record<string, string | null>;
            }
        });
        return result;
    }

    async save(
        workspace: string,
        bindings: Record<string, string | null>,
        contexts?: Partial<Record<KeymapContext, Record<string, string | null>>>
    ): Promise<void> {
        if (!workspace || !this.fileAdapter) return;
        const directory = this.paths?.dotDirectory(workspace) || resolveDirectory(this.fileAdapter, workspace);
        await this.fileAdapter.mkdir(directory, { recursive: true });
        await this.fileAdapter.writeText(this.path(workspace), JSON.stringify({ version: 2, bindings, contexts: contexts || {} }, null, 2));
    }

    private async read(workspace: string): Promise<{ version?: number; bindings?: unknown; contexts?: unknown } | undefined> {
        if (!workspace || !this.fileAdapter) return undefined;
        try {
            return JSON.parse(await this.fileAdapter.readText(this.path(workspace)));
        } catch {
            return undefined;
        }
    }

    private path(workspace: string): string {
        return this.paths?.storeFile(workspace, 'keymap.json') || resolveStoreFile(this.fileAdapter!, workspace, 'keymap.json');
    }
}
