import type { SplitButtonItem } from '@tsdi/components/ui/split-button';

/** Session header actions: Review is the primary action, diff/share live in its menu. */
export function buildReviewActionItems(text: (key: string) => string): SplitButtonItem[] {
    return [
        { id: 'review', label: text('review'), icon: 'layout-right' },
        { id: 'diff', label: text('diff'), icon: 'diff' },
        { id: 'share', label: text('share'), icon: 'external-link' }
    ];
}

export function runReviewActionItem(item: SplitButtonItem, run: (command: string) => void): void {
    run(item.id === 'diff' ? '/diff' : item.id === 'share' ? '/share' : '/review diff');
}

/** Session menu Extensions rows: MCP, Plugins and Skills counts from live console state. */
export type AgentWebExtensionKind = 'mcp' | 'plugins' | 'skills';

export interface AgentWebExtensionItem {
    id: AgentWebExtensionKind;
    label: string;
    count: number;
    icon: string;
}

export function buildAgentWebExtensionItems(
    state: any,
    text: (key: string, fallback: string) => string
): AgentWebExtensionItem[] {
    const catalog = Array.isArray(state?.mentionCatalog) ? state.mentionCatalog : [];
    const catalogPlugins = catalog.filter((item: any) => item?.kind === 'plugin').length;
    const catalogSkills = catalog.filter((item: any) => item?.kind === 'skill').length;
    const plugins = catalogPlugins || (Array.isArray(state?.settingsPlugins) ? state.settingsPlugins.length : 0);
    const skills = catalogSkills || (Array.isArray(state?.settingsSkills) ? state.settingsSkills.length : 0);
    const mcpTools = (Array.isArray(state?.tools) ? state.tools : [])
        .filter((tool: any) => String(tool?.name || '').startsWith('mcp.')).length;
    const mcpServers = Array.isArray(state?.settingsMcpServers) ? state.settingsMcpServers.length : 0;
    return [
        { id: 'mcp', label: text('extensionsMcp', 'MCP'), count: mcpServers || mcpTools, icon: 'mcp' },
        { id: 'plugins', label: text('extensionsPlugins', 'Plugins'), count: plugins, icon: 'puzzle' },
        { id: 'skills', label: text('extensionsSkills', 'Skills'), count: skills, icon: 'graduation-cap' }
    ];
}
