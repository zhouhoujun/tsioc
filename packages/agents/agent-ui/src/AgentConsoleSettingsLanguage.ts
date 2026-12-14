import { settingsLabel } from './AgentConsoleDisplayCommands';
import { formatAgentUiNotice, type AgentUiTranslator } from './agent-ui.i18n';

/**
 * Minimal host surface shared by the language row.
 *
 * The terminal picker needs `select`; the web settings page writes a `<select>`
 * choice through `applySettingsLanguage` without opening any dialog. Both
 * hosts satisfy this shape, so neither has to import the wider command host.
 */
export interface SettingsLanguageHost {
    translator?: (AgentUiTranslator & {
        currentLocale?: string;
        availableLocales?: string[];
        setLocale?(locale: string): void;
    }) | null;
    state?: any;
    persistSettings(patch: Record<string, any>): Promise<any>;
    notify(message: string): void;
}

export interface SettingsLanguagePickerHost extends SettingsLanguageHost {
    select(title: string, options: any[], index: number, hint?: string): Promise<string | undefined>;
}

/** Locales offered by the settings row, falling back to the bundled pair. */
export function settingsLanguageChoices(host: SettingsLanguageHost): string[] {
    return host.translator?.availableLocales?.length
        ? host.translator.availableLocales
        : ['en', 'zh-CN'];
}

/**
 * Apply and persist one locale.
 *
 * Shared by the terminal picker and the web settings page `<select>` so both
 * surfaces switch the UI language, the locale defaults and the stored
 * preference through the same path.
 */
export async function applySettingsLanguage(host: SettingsLanguageHost, locale: string): Promise<boolean> {
    host.translator?.setLocale?.(locale);
    host.state?.applyLocaleDefaults?.(locale);
    try {
        await host.persistSettings({ language: locale });
    } catch (error: any) {
        host.notify(error?.message || formatAgentUiNotice(host.translator, 'languageSwitchSaveFailed', { language: locale }));
        return true;
    }
    host.notify(formatAgentUiNotice(host.translator, 'languageSet', { selected: locale }));
    return true;
}

/** Locale picker for Settings · General (kept out of the growing command file). */
export async function openSettingsLanguage(host: SettingsLanguagePickerHost): Promise<boolean> {
    const locales = settingsLanguageChoices(host);
    const current = host.translator?.currentLocale || 'en';
    const selected = await host.select(settingsLabel(host.translator, 'agent.menu.settings.languageTitle', 'Settings · Language'), locales.map(locale => ({
        label: `${locale === current ? '● ' : '  '}${locale}`,
        value: locale,
        description: locale === current
            ? settingsLabel(host.translator, 'agent.menu.settings.languageCurrent', 'current language')
            : settingsLabel(host.translator, 'agent.menu.settings.languageSwitch', 'switch and save')
    })), Math.max(0, locales.indexOf(current)), settingsLabel(host.translator, 'agent.hint.enterApplyClose', 'enter apply   esc close'));
    if (!selected) return true;
    return applySettingsLanguage(host, selected);
}
