import type {
    AgentConsoleSettingsChoice,
    AgentConsoleSettingsEffect,
    AgentConsoleSettingsField,
    AgentConsoleSettingsHost,
    AgentConsoleSettingsScope,
    AgentConsoleSettingsSectionId
} from './AgentConsoleSettingsSchema';
import { formatAgentUiLabel } from './agent-ui.i18n';

/** Localized on/off (or shown/hidden) state word used by toggle row values. */
export function onOff(host: AgentConsoleSettingsHost, value: boolean, shownHidden = false): string {
    return shownHidden
        ? formatAgentUiLabel(host.translator, value ? 'agent.menu.settings.stateShown' : 'agent.menu.settings.stateHidden', value ? 'shown' : 'hidden')
        : formatAgentUiLabel(host.translator, value ? 'agent.menu.settings.stateOn' : 'agent.menu.settings.stateOff', value ? 'on' : 'off');
}

export function toggleRow(
    id: string,
    section: AgentConsoleSettingsSectionId,
    labelKey: string,
    labelFallback: string,
    descriptionKey: string,
    descriptionFallback: string,
    scope: AgentConsoleSettingsScope,
    read: (host: AgentConsoleSettingsHost) => boolean,
    apply: (host: AgentConsoleSettingsHost, next: boolean) => Promise<unknown>,
    options: { shownHidden?: boolean; effect?: AgentConsoleSettingsEffect; aliases?: string[]; defaultValue?: boolean } = {}
): AgentConsoleSettingsField {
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
            : { reset: (host: AgentConsoleSettingsHost) => apply(host, options.defaultValue!) })
    };
}

export function actionRow(
    id: string,
    section: AgentConsoleSettingsSectionId,
    labelKey: string,
    labelFallback: string,
    descriptionKey: string,
    descriptionFallback: string,
    scope: AgentConsoleSettingsScope,
    effect: AgentConsoleSettingsEffect,
    action: (host: AgentConsoleSettingsHost) => Promise<unknown>,
    value: (host: AgentConsoleSettingsHost) => string = () => '',
    aliases?: string[]
): AgentConsoleSettingsField {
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
    section: AgentConsoleSettingsSectionId,
    labelKey: string,
    labelFallback: string,
    descriptionKey: string,
    descriptionFallback: string,
    scope: AgentConsoleSettingsScope,
    spec: {
        options(host: AgentConsoleSettingsHost): AgentConsoleSettingsChoice[] | Promise<AgentConsoleSettingsChoice[]>;
        readValue(host: AgentConsoleSettingsHost): string | Promise<string>;
        applyValue(host: AgentConsoleSettingsHost, value: string): Promise<unknown>;
        /** Terminal path when Enter is pressed on the row. */
        apply(host: AgentConsoleSettingsHost): Promise<unknown>;
        value?(host: AgentConsoleSettingsHost): string;
        effect?: AgentConsoleSettingsEffect;
        aliases?: string[];
    }
): AgentConsoleSettingsField {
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
