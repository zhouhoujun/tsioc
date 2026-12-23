import { resolveTheme } from './Theme';

/** Live `/theme` preview: apply a candidate theme and return its undo. */
export function previewTheme(self: any, name: string): (() => void) | undefined {
    const state = self.state;
    const theme = state?.customThemes?.[name] || resolveTheme(name, state?.systemColorScheme);
    if (!theme) return undefined;
    const previousName = self.activeThemeName;
    const previousTheme = state.theme;
    self.activeThemeName = name;
    state.setTheme(theme);
    return () => {
        self.activeThemeName = previousName;
        state.setTheme(previousName === 'system' ? resolveTheme('system', state.systemColorScheme) : previousTheme);
    };
}
