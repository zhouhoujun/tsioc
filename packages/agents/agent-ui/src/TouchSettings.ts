import { formatUiLabel, formatUiNotice, type UiTranslator } from './agent-ui.i18n';

/** Host surface for the touch-mode settings toggle. */
export interface TouchSettingsHost {
    state: any;
    options: any;
    translator?: UiTranslator | null;
    notify(message: string): void;
    persistSettings(patch: Record<string, any>): Promise<any>;
}

export function isTouchModeEnabled(host: { state: any }): boolean {
    return host.state?.consoleOptions?.touchMode === true;
}

/** General-tab option row; keeps the settings command file within its budget. */
export function touchModeSettingsOption(host: TouchSettingsHost, onOff: (value: boolean) => string): any {
    return {
        label: formatUiLabel(host.translator, 'agent.menu.settings.touchLabel', 'Touch mode: {state}', {
            state: onOff(isTouchModeEnabled(host))
        }),
        value: 'touch',
        description: formatUiLabel(host.translator, 'agent.menu.settings.touchDescription', 'swipe scrolls; taps still click')
    };
}

export async function toggleTouchMode(host: TouchSettingsHost): Promise<boolean> {
    const enabled = !isTouchModeEnabled(host);
    // Replace the options instance instead of mutating the shared default; the
    // TUI surface reads touchMode live from this object.
    host.state.consoleOptions = { ...host.state.consoleOptions, touchMode: enabled };
    host.options.ui = {
        ...(host.options.ui || {}),
        console: { ...(host.options.ui?.console || {}), touchMode: enabled }
    };
    try {
        await host.persistSettings({ touchMode: enabled });
    } catch {
        host.notify(formatUiNotice(host.translator, 'touchModeSaveFailed'));
        return true;
    }
    host.notify(enabled
        ? formatUiNotice(host.translator, 'touchModeEnabled')
        : formatUiNotice(host.translator, 'touchModeDisabled'));
    return true;
}
