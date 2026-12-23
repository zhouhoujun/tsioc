import type {
    SettingsChoice,
    SettingsEffect,
    SettingsField,
    SettingsHost,
    SettingsScope,
    SettingsSectionId
} from './SettingsSchema';
import { formatUiLabel } from './agent-ui.i18n';

/** Localized on/off (or shown/hidden) state word used by toggle row values. */
export function onOff(host: SettingsHost, value: boolean, shownHidden = false): string {
    return shownHidden
        ? formatUiLabel(host.translator, value ? 'agent.menu.settings.stateShown' : 'agent.menu.settings.stateHidden', value ? 'shown' : 'hidden')
        : formatUiLabel(host.translator, value ? 'agent.menu.settings.stateOn' : 'agent.menu.settings.stateOff', value ? 'on' : 'off');
}

export function toggleRow(
    id: string,
    section: SettingsSectionId,
    labelKey: string,
    labelFallback: string,
    descriptionKey: string,
    descriptionFallback: string,
    scope: SettingsScope,
    read: (host: SettingsHost) => boolean,
    apply: (host: SettingsHost, next: boolean) => Promise<unknown>,
    options: { shownHidden?: boolean; effect?: SettingsEffect; aliases?: string[]; defaultValue?: boolean } = {}
): SettingsField {
    return {
        id,
        section,
        labelKey,
        labelFallback,
        descriptionKey,
        descriptionFallback,
        scope,
        effect: options.effect ?? 'immediate',
        kind: 'toggle',
        read,
        ...(options.aliases ? { aliases: options.aliases } : {}),
        value: host => onOff(host, read(host), options.shownHidden === true),
        apply: host => apply(host, !read(host)),
        ...(options.defaultValue === undefined
            ? {}
            : { reset: (host: SettingsHost) => apply(host, options.defaultValue!) })
    };
}

export function actionRow(
    id: string,
    section: SettingsSectionId,
    labelKey: string,
    labelFallback: string,
    descriptionKey: string,
    descriptionFallback: string,
    scope: SettingsScope,
    effect: SettingsEffect,
    action: (host: SettingsHost) => Promise<unknown>,
    value: (host: SettingsHost) => string = () => '',
    aliases?: string[]
): SettingsField {
    return {
        id,
        section,
        labelKey,
        labelFallback,
        descriptionKey,
        descriptionFallback,
        scope,
        effect,
        kind: 'action',
        ...(aliases ? { aliases } : {}),
        value,
        apply: action
    };
}

/**
 * A row whose value is one of a small fixed choice set.
 *
 * The browser renders a native `<select>` and applies the choice directly
 * (`applyValue`), so these rows no longer open a terminal picker inside the
 * routed settings page. The terminal keeps the existing list row: pressing
 * Enter runs `apply`, which opens the same picker as before.
 *
 * `options`/`readValue` may return a promise (async profile lists, runtime
 * sandbox modes); the settings center caches and refreshes those values.
 */
export function selectRow(
    id: string,
    section: SettingsSectionId,
    labelKey: string,
    labelFallback: string,
    descriptionKey: string,
    descriptionFallback: string,
    scope: SettingsScope,
    spec: {
        options(host: SettingsHost): SettingsChoice[] | Promise<SettingsChoice[]>;
        readValue(host: SettingsHost): string | Promise<string>;
        applyValue(host: SettingsHost, value: string): Promise<unknown>;
        /** Terminal path when Enter is pressed on the row. */
        apply(host: SettingsHost): Promise<unknown>;
        value?(host: SettingsHost): string;
        effect?: SettingsEffect;
        aliases?: string[];
    }
): SettingsField {
    return {
        id,
        section,
        labelKey,
        labelFallback,
        descriptionKey,
        descriptionFallback,
        scope,
        effect: spec.effect ?? 'immediate',
        kind: 'select',
        ...(spec.aliases ? { aliases: spec.aliases } : {}),
        options: spec.options,
        readValue: spec.readValue,
        applyValue: spec.applyValue,
        value: spec.value ?? (host => {
            const current = spec.readValue(host);
            return typeof current === 'string' ? current : '';
        }),
        apply: spec.apply
    };
}
