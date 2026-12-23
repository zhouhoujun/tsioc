import { formatUiNotice, type UiTranslator } from './agent-ui.i18n';

/** `/reload` re-reads the workspace configuration (settings, theme, keymap, …) and reports the outcome. */
export async function runReloadCommandView(
    reload: () => Promise<void>,
    notify: (message: string) => void,
    translator?: UiTranslator | null
): Promise<boolean> {
    await reload();
    notify(formatUiNotice(translator, 'configurationReloaded'));
    return true;
}
