import { formatUiNotice, type UiTranslator } from './agent-ui.i18n';

/** `/feedback` prints the packaging diagnostics steps (kept out of the facade). */
export function runFeedbackCommandView(
    notify: (message: string) => void,
    translator?: UiTranslator | null
): boolean {
    notify([
        formatUiNotice(translator, 'feedbackPackagingDiagnostics'),
        formatUiNotice(translator, 'feedbackStep1'),
        formatUiNotice(translator, 'feedbackStep2'),
        formatUiNotice(translator, 'feedbackStep3'),
        formatUiNotice(translator, 'feedbackStep4')
    ].join('\n'));
    return true;
}
