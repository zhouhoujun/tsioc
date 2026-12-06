import { agentConsoleThemes, type AgentConsoleThemeName } from './AgentConsoleTheme';

/** Live `/theme` preview: apply a candidate theme and return its undo. */
export function previewAgentConsoleTheme(self: any, name: string): (() => void) | undefined {
    const state = self.state;
    const theme = state?.customThemes?.[name] || agentConsoleThemes[name as AgentConsoleThemeName];
    if (!theme) return undefined;
    const previousName = self.activeThemeName;
    const previousTheme = state.theme;
    self.activeThemeName = name;
    state.setTheme(theme);
    return () => {
        self.activeThemeName = previousName;
        state.setTheme(previousTheme);
    };
}
