import { Theme, ThemeStyles, defaultTheme, resolveThemeStyles, styleTextToObject } from './Theme';
import { AgentSessionState } from './AgentSessionState';

export function resolvePanelThemeStyles(state?: AgentSessionState, theme?: Theme): ThemeStyles {
    return state?.themeStyles || resolveThemeStyles(theme || defaultTheme);
}

export function resolveSectionFrameStyle(baseStyleText: string | Record<string, string>): Record<string, string> {
    return {
        ...(typeof baseStyleText === 'string' ? styleTextToObject(baseStyleText) : baseStyleText),
        'border-top': '1px solid #30363d',
        'border-bottom': '1px solid #30363d',
        padding: '0.35em 0'
    };
}

export const DIALOG_CLOSE_STYLE = { 'text-align': 'right', color: '#8b949e' };

/** Dialog shell used by the composer-anchored overlays (menus, approvals, questions). */
export function menuShellStyle(theme: Theme): Record<string, string> {
    const style = styleTextToObject(theme.dialogShell);
    delete style['max-width'];
    const input = styleTextToObject(theme.inputShell);
    const background = input.background || input['background-color'];
    if (background) style.background = background;
    return style;
}
