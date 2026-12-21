import type { ReactiveEffect } from '@tsdi/components';
import type { AgentConsoleSessionState } from '../src/AgentConsoleSessionState';
import type { AgentWebSettingsPageHandle } from './settings-page';
import { formatAgentUiLabel } from '../src/agent-ui.i18n';
import { formatAgentWebDocumentTitle } from './document-title';

export interface AgentWebSettingsSurfaceOptions {
    document: Document;
    /** Raw console state; the settings page proxies it with its own effect. */
    state: AgentConsoleSessionState;
    /** Proxy observed by this binding so `settingsPageOpen` writes are tracked. */
    observe: AgentConsoleSessionState;
    /** Lazy mount target: route host, shell body, or console root fallback. */
    mount?: HTMLElement | null | (() => HTMLElement | null | undefined);
    effect: ReactiveEffect;
}

export interface AgentWebSettingsSurfaceHandle {
    dispose(): Promise<void>;
}

/** Restore the console's dynamic session title when the settings page closes. */
export function restoreAgentWebConsoleDocumentTitle(doc: Document | null | undefined, state: { formatTerminalTitle?: () => string } | null | undefined): void {
    if (!doc || typeof state?.formatTerminalTitle !== 'function') {
        return;
    }
    const title = String(state.formatTerminalTitle() || '').trim();
    if (title) {
        doc.title = title;
    }
}

/**
 * Mounts the browser settings route page from shared state.
 *
 * `settingsPageOpen` is the event: the route or `/settings` only writes it,
 * and this reactive binding lazily mounts the page once. No caller has to
 * invoke a mount callback after a console it does not own has bootstrapped.
 */
export function bindAgentWebSettingsSurface(options: AgentWebSettingsSurfaceOptions): AgentWebSettingsSurfaceHandle {
    const { document: doc, state, observe, mount, effect } = options;
    let page: AgentWebSettingsPageHandle | null = null;
    let requested: Promise<void> | null = null;
    let wasOpen = false;
    const ensure = async (): Promise<void> => {
        if (page) {
            return;
        }
        // P4 lazy chunk: the settings page (dynamic form + dialog chrome) is
        // loaded on first `/settings`, keeping it out of the initial bundle.
        const { mountAgentWebSettingsPage } = await import('./settings-page');
        const target = typeof mount === 'function' ? mount() : mount;
        page = await mountAgentWebSettingsPage({ document: doc, state, mount: target });
    };
    effect.run(() => {
        if (observe.settingsPageOpen !== true) {
            if (wasOpen) {
                wasOpen = false;
                restoreAgentWebConsoleDocumentTitle(doc, state);
            }
            return;
        }
        wasOpen = true;
        // Keep the tab title in sync with the console locale while the page is
        // open (the console skips document.title writes on this surface).
        observe.localeRevision;
        observe.localeState?.locale;
        doc.title = formatAgentWebDocumentTitle(
            formatAgentUiLabel(state.translator, 'agent.menu.settings.title', 'Settings')
        );
        if (requested) {
            return;
        }
        requested = ensure().catch(() => undefined);
    });
    return {
        async dispose() {
            const handle = page;
            page = null;
            requested = null;
            await handle?.dispose();
        }
    };
}
