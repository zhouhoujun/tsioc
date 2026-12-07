export type AgentConsoleColorScheme = 'light' | 'dark';

// Nominal ANSI colors, used when the terminal reports a palette index rather
// than the actual RGB background. A customized ANSI palette may differ.
const ANSI_COLORS = [0x000000, 0x800000, 0x008000, 0x808000, 0x000080, 0x800080, 0x008080, 0xc0c0c0,
    0x808080, 0xff0000, 0x00ff00, 0xffff00, 0x0000ff, 0xff00ff, 0x00ffff, 0xffffff];

/** Resolve the terminal's COLORFGBG background hint, including xterm indices. */
export function resolveTerminalColorScheme(colorFgBg?: string): AgentConsoleColorScheme {
    const hint = /^(\d+);(?:default;)?(\d+)$/.exec(colorFgBg?.trim() ?? '');
    if (!hint || Number(hint[1]) > 255 || Number(hint[2]) > 255) return 'dark';
    const index = Number(hint[2]);
    if (index >= 232) return 8 + (index - 232) * 10 > 127.5 ? 'light' : 'dark';
    if (index >= 16) {
        const cube = index - 16;
        const channels = [0, 95, 135, 175, 215, 255];
        return schemeFromRgb(channels[Math.floor(cube / 36)], channels[Math.floor(cube / 6) % 6], channels[cube % 6]);
    }
    const rgb = ANSI_COLORS[index];
    return schemeFromRgb(rgb >> 16, (rgb >> 8) & 255, rgb & 255);
}

function schemeFromRgb(red: number, green: number, blue: number): AgentConsoleColorScheme {
    return 0.299 * red + 0.587 * green + 0.114 * blue > 127.5 ? 'light' : 'dark';
}
