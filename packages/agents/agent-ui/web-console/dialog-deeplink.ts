import { formatUiNotice, resolveDialogRoute, type UiTranslator } from '@tsdi/agent-ui';

export interface DialogDeepLinkHost {
    /** Route name from `?dialog=`. */
    dialog: string;
    translator?: UiTranslator | null;
    /** Dispatch the route's slash command through the console component. */
    handleCommand?: (command: string) => Promise<boolean>;
    /** Surface an unknown route without opening an empty dialog. */
    notify: (message: string) => void;
}

/**
 * Web `?dialog=<id|path|alias|prefix>` deep link.
 *
 * Resolves through the shared route table and dispatches the route's own
 * command, so the transcript records the dialog it opened rather than an
 * internal `/dialog` wrapper.
 */
export function openDialogDeepLink(host: DialogDeepLinkHost): void {
    const route = resolveDialogRoute(host.dialog);
    if (!route) {
        host.notify(formatUiNotice(host.translator, 'dialogRouteUnknown', { route: host.dialog }));
        return;
    }
    Promise.resolve(host.handleCommand?.(route.command)).catch(() => undefined);
}
