import { formatUiNotice, type UiTranslator } from './agent-ui.i18n';

export async function runIdeCommand(
    ideBridge: any,
    notify: (message: string) => void,
    pushCommandOutput: (command: string, text: string) => void,
    args?: string,
    translator?: UiTranslator | null
): Promise<boolean> {
    const parsed = String(args || '').trim().toLowerCase();
    if (!ideBridge) {
        notify(formatUiNotice(translator, 'ideBridgeUnavailable'));
        return true;
    }
    if (parsed === 'refresh' || parsed === 'detach') {
        notify(formatUiNotice(translator, parsed === 'refresh' ? 'ideBridgeRefreshed' : 'ideBridgeDetached'));
        return true;
    }
    try {
        const context = await ideBridge.getContext();
        if (!context?.activeFile) {
            notify(formatUiNotice(translator, 'ideNoActiveFile'));
            return true;
        }
        const selection = context.selection
            ? formatUiNotice(translator, 'ideContextSelection', { from: context.selection.startLine, to: context.selection.endLine })
            : '';
        pushCommandOutput('/ide', formatUiNotice(translator, 'ideContextOutput', {
            file: context.activeFile, selection: selection, platform: context.platform ? ` (${context.platform})` : ''
        }));
    } catch (error: any) {
        notify(error?.message || formatUiNotice(translator, 'ideContextReadFailed'));
    }
    return true;
}
