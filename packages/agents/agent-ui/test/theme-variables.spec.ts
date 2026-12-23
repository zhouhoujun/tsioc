import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    consoleThemes,
    defaultTheme,
    resolveCssVariables,
    resolveThemeStyles
} from '../src';

@Suite('agent console theme styles')
export class ThemeStylesTest {
    @Test('theme component styles resolve through CSS variables')
    stylesUseVariables() {
        const styles = resolveThemeStyles(defaultTheme);
        expect(styles.workingShell.color).toEqual('var(--agent-theme-working-shell-color, #e5e5e5)');
        expect(styles.sessionsSelected.background).toEqual('var(--agent-theme-sessions-selected-background, #2a2a2a)');
        expect(styles.sessionsSelected['font-weight']).toEqual('var(--agent-theme-sessions-selected-font-weight, bold)');
    }

    @Test('the selected theme publishes every declaration on the console root')
    rootPublishesVariables() {
        const variables = resolveCssVariables(consoleThemes.light);
        expect(variables).toContain('--agent-theme-working-shell-color:#24292f;');
        expect(variables).toContain('--agent-theme-input-shell-background:#f6f8fa;');
        expect(variables).toContain('--agent-theme-sessions-selected-background:#fff1e5;');
        expect(variables).toContain('--console-text:#24292f;');
        const graphite = resolveCssVariables(consoleThemes.graphite);
        expect(graphite).toContain('--agent-theme-working-shell-color:#e5e5e5;');
        expect(graphite).toContain('--agent-theme-input-shell-background:#292929;');
    }
}
