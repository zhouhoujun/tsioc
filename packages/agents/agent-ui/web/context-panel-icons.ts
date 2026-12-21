/**
 * opencode-style Context category icon mapping.
 *
 * Every name resolves to the shared custom icon library (no third-party icon
 * package); unknown ids fall back to the generic document / dots icon.
 */
const CATEGORY_ICONS: Record<string, string> = {
    compaction: 'archive',
    shell: 'console',
    agents: 'branch-out',
    codemode: 'code',
    files: 'file-document',
    media: 'photo',
    chat: 'speech-bubble',
    reasoning: 'brain',
    notices: 'info',
    skills: 'graduation-cap',
    cm_catalog: 'bullet-list',
    mcp: 'mcp',
    agents_local: 'folder',
    agents_global: 'globe',
    baseline: 'sliders',
    unattributed: 'outline-dots'
};

const BREAKDOWN_ICONS: Record<string, string> = {
    system: 'sliders',
    user: 'speech-bubble',
    assistant: 'brain',
    tool: 'code',
    other: 'outline-dots'
};

export function agentWebContextCategoryIcon(id?: string | null): string {
    return CATEGORY_ICONS[String(id || '')] || 'file-document';
}

export function agentWebContextBreakdownIcon(id?: string | null): string {
    return BREAKDOWN_ICONS[String(id || '')] || 'outline-dots';
}
