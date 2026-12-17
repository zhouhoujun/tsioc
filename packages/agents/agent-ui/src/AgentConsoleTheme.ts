import { FileAdapter } from '@tsdi/common';
import { Injectable, Optional } from '@tsdi/ioc';
import { AgentConsolePathProvider, resolveAgentConsoleDirectory, resolveAgentConsoleStoreFile } from './AgentConsolePathProvider';
import type { AgentConsoleColorScheme } from './AgentConsoleSystemTheme';

export interface AgentConsoleTheme {
    statusTitle: string;
    statusShell: string;
    statusLabel: string;
    statusValue: string;
    statusIdleValue: string;
    statusBusyValue: string;
    statusErrorLabel: string;
    statusErrorValue: string;
    statusNoticeLabel: string;
    statusNoticeValue: string;
    inputTitle: string;
    inputShell: string;
    inputEntry: string;
    inputPrompt: string;
    inputCaption: string;
    inputField: string;
    inputButton: string;
    inputHint: string;
    workingTitle: string;
    workingShell: string;
    workingLabel: string;
    workingValue: string;
    sessionsTitle: string;
    sessionsShell: string;
    sessionsAccent: string;
    sessionsSelected: string;
    toolsTitle: string;
    toolsShell: string;
    toolsAccent: string;
    toolRunsTitle: string;
    toolRunsShell: string;
    toolRunsAccent: string;
    messagesTitle: string;
    messagesShell: string;
    messagesUser: string;
    messagesSelected: string;
    messageDetailLineNumber: string;
    activityTitle: string;
    activityShell: string;
    selectTitle: string;
    dialogShell: string;
    selectShell: string;
    selectHeader: string;
    selectHint: string;
    selectOption: string;
    selectOptionActive: string;
    selectDetailLabel: string;
    selectDetailValue: string;
}

export type AgentConsoleThemeInput = Partial<AgentConsoleTheme>;
export type AgentConsoleThemeStyles = {
    [K in keyof AgentConsoleTheme]: Record<string, string>;
};

export const defaultAgentConsoleTheme: AgentConsoleTheme = {
    statusTitle: 'color: #a3a3a3;',
    statusShell: 'color: #e5e5e5;',
    statusLabel: 'color: #8a8a8a;',
    statusValue: 'color: #e5e5e5;',
    statusIdleValue: 'color: #8ebc9e;',
    statusBusyValue: 'color: #c4ad77;',
    statusErrorLabel: 'color: #db8585;',
    statusErrorValue: 'color: #e1a09a;',
    statusNoticeLabel: 'color: #c9aa5c;',
    statusNoticeValue: 'color: #d6c08a;',
    inputTitle: 'color: #a3a3a3;',
    inputShell: 'background: #242424; color: #e5e5e5; padding: 1em 0 1em 1ch;',
    inputEntry: 'color: #e5e5e5;',
    inputPrompt: 'color: #a3a3a3;',
    inputCaption: 'color: #a3a3a3;',
    inputField: 'color: #e5e5e5;',
    inputButton: 'background: #1a1a1a; color: #e5e5e5; border: 1px solid #333333;',
    inputHint: 'color: #8a8a8a;',
    workingTitle: 'color: #a3a3a3;',
    workingShell: 'color: #e5e5e5;',
    workingLabel: 'color: #8a8a8a;',
    workingValue: 'color: #e5e5e5;',
    sessionsTitle: 'color: #a3a3a3;',
    sessionsShell: 'color: #e5e5e5;',
    sessionsAccent: 'color: #d4d4d4;',
    sessionsSelected: 'background: #2a2a2a; color: #d4d4d4; padding: 0 1ch; font-weight: bold;',
    toolsTitle: 'color: #a3a3a3;',
    toolsShell: 'color: #e5e5e5;',
    toolsAccent: 'color: #bdbdbd;',
    toolRunsTitle: 'color: #a3a3a3;',
    toolRunsShell: 'color: #e5e5e5;',
    toolRunsAccent: 'color: #bdbdbd;',
    messagesTitle: 'color: #a3a3a3;',
    messagesShell: 'color: #e5e5e5;',
    messagesUser: 'background-color: #242424; background: #242424; color: #e5e5e5; padding: 0 0 0 1ch;',
    messagesSelected: 'background-color: #2c2c2c; background: #2c2c2c; color: #f0f0f0; padding: 0 0 0 1ch; font-weight: bold;',
    messageDetailLineNumber: 'color: #8a8a8a;',
    activityTitle: 'color: #a3a3a3;',
    activityShell: 'color: #e5e5e5;',
    selectTitle: 'color: #a3a3a3;',
    dialogShell: 'color: #e8e8e8; background: #1a1a1a; padding: 0 2; max-width: 88ch;',
    selectShell: 'color: #e8e8e8; padding: 0 1ch;',
    selectHeader: 'color: #e5e5e5; font-weight: bold;',
    selectHint: 'color: #8a8a8a;',
    selectOption: 'color: #a3a3a3; padding: 0 1ch;',
    selectOptionActive: 'color: #cccccc; padding: 0 1ch; font-weight: bold;',
    selectDetailLabel: 'color: #9a9a9a;',
    selectDetailValue: 'color: #e5e5e5; padding: 0 1ch;'
};

type AgentConsolePaletteName = 'dark' | 'light' | 'solarized' | 'high-contrast' | 'graphite';
export type AgentConsoleThemeName = AgentConsolePaletteName | 'system';

export function remapAgentConsoleTheme(colors: Record<string, string>): AgentConsoleTheme {
    return Object.keys(defaultAgentConsoleTheme).reduce((theme, key) => {
        const themeKey = key as keyof AgentConsoleTheme;
        theme[themeKey] = Object.entries(colors).reduce(
            (style, [source, target]) => style.replace(new RegExp(source, 'gi'), target),
            defaultAgentConsoleTheme[themeKey]
        );
        return theme;
    }, {} as AgentConsoleTheme);
}

export const agentConsoleThemes: Record<AgentConsolePaletteName, AgentConsoleTheme> = {
    dark: defaultAgentConsoleTheme,
    light: remapAgentConsoleTheme({
        '#a3a3a3': '#57606a', '#e5e5e5': '#24292f', '#8a8a8a': '#6e7781',
        '#8ebc9e': '#1a7f37', '#c4ad77': '#9a6700', '#db8585': '#cf222e',
        '#e1a09a': '#a40e26', '#d6c08a': '#9a6700', '#242424': '#f6f8fa',
        '#1a1a1a': '#ffffff', '#333333': '#d0d7de', '#d4d4d4': '#bc4c00',
        '#2a2a2a': '#fff1e5', '#bdbdbd': '#0969da', '#2c2c2c': '#ddf4ff',
        '#f0f0f0': '#0550ae', '#e8e8e8': '#24292f', '#cccccc': '#0969da',
        '#9a9a9a': '#57606a'
    }),
    solarized: remapAgentConsoleTheme({
        '#a3a3a3': '#839496', '#e5e5e5': '#93a1a1', '#8a8a8a': '#657b83',
        '#8ebc9e': '#859900', '#c4ad77': '#b58900', '#db8585': '#dc322f',
        '#e1a09a': '#cb4b16', '#d6c08a': '#b58900', '#242424': '#073642',
        '#1a1a1a': '#002b36', '#333333': '#586e75', '#d4d4d4': '#cb4b16',
        '#2a2a2a': '#073642', '#bdbdbd': '#268bd2', '#2c2c2c': '#073642',
        '#f0f0f0': '#2aa198', '#e8e8e8': '#93a1a1', '#cccccc': '#268bd2',
        '#9a9a9a': '#657b83'
    }),
    graphite: remapAgentConsoleTheme({
        '#a3a3a3': '#a3a3a3', '#e5e5e5': '#e5e5e5', '#8a8a8a': '#858585',
        '#8ebc9e': '#8ebc9e', '#c4ad77': '#c4ad77', '#db8585': '#db8585',
        '#e1a09a': '#e1a09a', '#d6c08a': '#cbb982', '#242424': '#292929',
        '#1a1a1a': '#1d1d1d', '#333333': '#353535', '#d4d4d4': '#b8b8b8',
        '#2a2a2a': '#292929', '#bdbdbd': '#a5b9d1', '#2c2c2c': '#303030',
        '#f0f0f0': '#e5e5e5', '#e8e8e8': '#e5e5e5', '#cccccc': '#b3c3d7',
        '#9a9a9a': '#9a9a9a'
    }),
    'high-contrast': remapAgentConsoleTheme({
        '#a3a3a3': '#ffffff', '#e5e5e5': '#ffffff', '#8a8a8a': '#d0d0d0',
        '#8ebc9e': '#00ff66', '#c4ad77': '#ffdd00', '#db8585': '#ff4d4d',
        '#e1a09a': '#ff8080', '#d6c08a': '#ffdd00', '#242424': '#000000',
        '#1a1a1a': '#000000', '#333333': '#ffffff', '#d4d4d4': '#ff9900',
        '#2a2a2a': '#331f00', '#bdbdbd': '#00ccff', '#2c2c2c': '#002b3d',
        '#f0f0f0': '#66e0ff', '#e8e8e8': '#ffffff', '#cccccc': '#00ccff',
        '#9a9a9a': '#d0d0d0'
    })
};

function blendHex(left: string, right: string, amount: number): string {
    const parse = (value: string): number[] => {
        const hex = String(value || '').replace('#', '');
        const full = hex.length === 3 ? hex.split('').map(char => char + char).join('') : hex.padEnd(6, '0');
        return [0, 2, 4].map(index => parseInt(full.slice(index, index + 2), 16) || 0);
    };
    const a = parse(left);
    const b = parse(right);
    const ratio = Math.max(0, Math.min(1, amount));
    return '#' + a.map((value, index) => Math.round(value + (b[index] - value) * ratio).toString(16).padStart(2, '0')).join('');
}

/** Map a validated JSON theme anchor set onto the console style palette. */
export function agentConsoleThemeFromAnchors(anchors: { bg: string; fg: string; accent: string; danger?: string; success?: string; warning?: string }): AgentConsoleTheme {
    const bg = anchors.bg;
    const fg = anchors.fg;
    const accent = anchors.accent;
    return remapAgentConsoleTheme({
        '#242424': bg,
        '#1a1a1a': blendHex(bg, fg, 0.06),
        '#333333': blendHex(bg, fg, 0.2),
        '#e5e5e5': fg,
        '#e8e8e8': fg,
        '#a3a3a3': blendHex(fg, bg, 0.55),
        '#8a8a8a': blendHex(fg, bg, 0.45),
        '#9a9a9a': blendHex(fg, bg, 0.4),
        '#bdbdbd': accent,
        '#cccccc': accent,
        '#f0f0f0': accent,
        '#d4d4d4': accent,
        '#2a2a2a': blendHex(bg, accent, 0.18),
        '#2c2c2c': blendHex(bg, accent, 0.12),
        '#8ebc9e': anchors.success || '#8ebc9e',
        '#c4ad77': anchors.warning || '#c4ad77',
        '#db8585': anchors.danger || '#db8585',
        '#e1a09a': anchors.danger || '#e1a09a',
        '#d6c08a': anchors.warning || '#d6c08a',
        '#c9aa5c': anchors.warning || '#c9aa5c',
        '#a40e26': anchors.danger || '#a40e26'
    });
}

export const agentConsoleThemeNames = [...Object.keys(agentConsoleThemes), 'system'] as AgentConsoleThemeName[];

export function isAgentConsoleThemeName(value: string): value is AgentConsoleThemeName {
    return agentConsoleThemeNames.includes(value as AgentConsoleThemeName);
}

export function resolveAgentConsoleTheme(name: string, systemScheme: AgentConsoleColorScheme = 'dark'): AgentConsoleTheme | undefined {
    if (name === 'system') return agentConsoleThemes[systemScheme === 'light' ? 'light' : 'dark'];
    return Object.prototype.hasOwnProperty.call(agentConsoleThemes, name)
        ? agentConsoleThemes[name as AgentConsolePaletteName] : undefined;
}

@Injectable()
export class AgentConsoleThemeStore {
    constructor(@Optional() private fileAdapter?: FileAdapter | null, @Optional() private paths?: AgentConsolePathProvider | null) {}

    async loadDefinitions(workspace: string): Promise<unknown[]> {
        if (!workspace || !this.fileAdapter) return [];
        try {
            const parsed = JSON.parse(await this.fileAdapter.readText(this.path(workspace, 'themes.json')));
            const list = Array.isArray(parsed) ? parsed : parsed?.themes;
            return Array.isArray(list) ? list : [];
        } catch {
            return [];
        }
    }

    async load(workspace: string): Promise<string | undefined> {
        if (!workspace || !this.fileAdapter) return undefined;
        try {
            const parsed = JSON.parse(await this.fileAdapter.readText(this.path(workspace)));
            const theme = typeof parsed?.theme === 'string' ? parsed.theme.trim() : '';
            if (!theme) return undefined;
            if (isAgentConsoleThemeName(theme)) return theme;
            const definitions = await this.loadDefinitions(workspace);
            return definitions.some((item: any) => String(item?.name || '').trim().toLowerCase() === theme) ? theme : undefined;
        } catch {
            return undefined;
        }
    }

    async save(workspace: string, theme: string): Promise<void> {
        if (!workspace || !this.fileAdapter) return;
        const directory = this.paths?.dotDirectory(workspace) || resolveAgentConsoleDirectory(this.fileAdapter, workspace);
        await this.fileAdapter.mkdir(directory, { recursive: true });
        await this.fileAdapter.writeText(this.path(workspace), JSON.stringify({ version: 1, theme }, null, 2));
    }

    private path(workspace: string, name = 'theme.json'): string {
        return this.paths?.storeFile(workspace, name) || resolveAgentConsoleStoreFile(this.fileAdapter!, workspace, name);
    }
}

export function mergeAgentConsoleTheme(theme?: AgentConsoleThemeInput | null): AgentConsoleTheme {
    return {
        ...defaultAgentConsoleTheme,
        ...(theme || {})
    };
}

export function resolveAgentConsoleThemeStyles(theme: AgentConsoleTheme): AgentConsoleThemeStyles {
    return Object.keys(theme).reduce((styles, key) => {
        const themeKey = key as keyof AgentConsoleTheme;
        styles[themeKey] = resolveAgentConsoleThemeStyleVariables(themeKey, theme[themeKey]);
        return styles;
    }, {} as AgentConsoleThemeStyles);
}

function toKebabCase(value: string): string {
    return String(value || '').replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
}

/**
 * Theme fields are declarative CSS, not per-component literals. Resolve each
 * declaration to a CSS variable so switching a theme only changes the variables
 * on the console root; component rules stay class-based and static.
 */
export function resolveAgentConsoleThemeStyleVariables(
    themeKey: keyof AgentConsoleTheme,
    styleText?: string | null
): Record<string, string> {
    const declarations = styleTextToObject(styleText);
    return Object.keys(declarations).reduce((result, property) => {
        result[property] = `var(--agent-theme-${toKebabCase(String(themeKey))}-${toKebabCase(property)}, ${declarations[property]})`;
        return result;
    }, {} as Record<string, string>);
}

export function styleTextToObject(styleText?: string | null): Record<string, string> {
    const style: Record<string, string> = {};
    String(styleText || '')
        .split(';')
        .map(part => part.trim())
        .filter(Boolean)
        .forEach(part => {
            const index = part.indexOf(':');
            if (index === -1) {
                return;
            }
            const key = part.slice(0, index).trim();
            const value = part.slice(index + 1).trim();
            if (key && value) {
                style[key] = value;
            }
        });
    return style;
}

/** CSS variables consumed by renderer-neutral common components. */
export function resolveAgentConsoleCssVariables(theme?: AgentConsoleTheme | null): string {
    const active = theme || defaultAgentConsoleTheme;
    const color = (style: string, key: 'color' | 'background' = 'color') => styleTextToObject(style)?.[key] || '';
    const variables = [
        `--console-text:${color(active.statusValue) || '#e5e5e5'}`,
        `--console-meta:${color(active.statusLabel) || '#8a8a8a'}`,
        `--console-accent:${color(active.toolsAccent) || '#bdbdbd'}`,
        `--console-selected:${color(active.sessionsSelected) || '#cccccc'}`,
        `--console-panel-bg:${color(active.messagesShell, 'background') || 'transparent'}`,
        `--console-dialog-bg:${color(active.dialogShell, 'background') || '#1a1a1a'}`,
        `--console-error:${color(active.statusErrorValue) || '#e1a09a'}`,
        `--console-notice:${color(active.statusNoticeValue) || '#c4ad77'}`,
        `--console-busy:${color(active.statusBusyValue) || '#cccccc'}`,
        `--console-idle:${color(active.statusIdleValue) || '#8ebc9e'}`,
        `--console-title:${color(active.statusTitle) || '#a3a3a3'}`,
        `--console-input-bg:${color(active.inputShell, 'background') || '#1a1a1a'}`
    ];
    for (const key of Object.keys(active) as Array<keyof AgentConsoleTheme>) {
        const declarations = styleTextToObject(active[key]);
        for (const property of Object.keys(declarations)) {
            variables.push(`--agent-theme-${toKebabCase(String(key))}-${toKebabCase(property)}:${declarations[property]}`);
        }
    }
    return variables.join(';') + ';';
}
