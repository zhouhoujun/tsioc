import {
    normalizeAgentConsoleSettingsIntegrationTab,
    type AgentConsoleSettingsIntegrationTab
} from './AgentConsoleSettingsSchema';

export interface AgentConsoleSettingsIntegrationTabView {
    id: AgentConsoleSettingsIntegrationTab;
    label: string;
    active: boolean;
    action: () => void;
}

const INTEGRATION_TABS: Array<{
    id: AgentConsoleSettingsIntegrationTab;
    labelKey: string;
    labelFallback: string;
}> = [
    { id: 'all', labelKey: 'agent.menu.settings.integrationsTabAll', labelFallback: 'All' },
    { id: 'mcp', labelKey: 'agent.menu.settings.integrationsTabMcp', labelFallback: 'MCP' },
    { id: 'plugins', labelKey: 'agent.menu.settings.integrationsTabPlugins', labelFallback: 'Plugins' },
    { id: 'skills', labelKey: 'agent.menu.settings.integrationsTabSkills', labelFallback: 'Skills' },
    { id: 'hooks', labelKey: 'agent.menu.settings.integrationsTabHooks', labelFallback: 'Hooks' }
];

/** Pill tabs over the Integrations cards (MCP / plugins / skills / hooks). */
export function buildAgentConsoleSettingsIntegrationTabs(
    value: unknown,
    label: (key: string, fallback: string) => string,
    select: (tab: AgentConsoleSettingsIntegrationTab) => void
): AgentConsoleSettingsIntegrationTabView[] {
    const active = normalizeAgentConsoleSettingsIntegrationTab(value);
    return INTEGRATION_TABS.map(tab => ({
        id: tab.id,
        label: label(tab.labelKey, tab.labelFallback),
        active: tab.id === active,
        action: () => select(tab.id)
    }));
}
