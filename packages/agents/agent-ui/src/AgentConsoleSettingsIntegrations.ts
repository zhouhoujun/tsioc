/** Read-only projection of an installed plugin for the settings page. */
export interface AgentConsoleSettingsPlugin {
    id: string;
    name: string;
    description: string;
    scope: string;
}

/** Read-only projection of an installed skill for the settings page. */
export interface AgentConsoleSettingsSkill {
    id: string;
    summary: string;
}

export interface AgentConsoleSettingsIntegrationSource {
    invokeTool?(name: string, input: any): Promise<any>;
}

/**
 * Plugins are owned by the `plugins` tool (same call `manageAgentConsolePlugins`
 * uses); the page renders them read-only and keeps the picker for actions.
 */
export async function readSettingsPlugins(
    host: AgentConsoleSettingsIntegrationSource
): Promise<AgentConsoleSettingsPlugin[]> {
    if (!host.invokeTool) {
        return [];
    }
    const listed = await host.invokeTool('plugins', { action: 'list' }).catch(() => undefined);
    const plugins: any[] = Array.isArray(listed?.plugins) ? listed.plugins : [];
    return plugins
        .map(plugin => ({
            id: String(plugin?.id || plugin?.manifest?.name || '').trim(),
            name: String(plugin?.manifest?.name || plugin?.id || '').trim(),
            description: String(plugin?.manifest?.description || '').trim(),
            scope: String(plugin?.scope || '').trim()
        }))
        .filter(plugin => !!plugin.id || !!plugin.name);
}

/** Skills come from the shared `skill_list` tool. */
export async function readSettingsSkills(
    host: AgentConsoleSettingsIntegrationSource
): Promise<AgentConsoleSettingsSkill[]> {
    if (!host.invokeTool) {
        return [];
    }
    const listed = await host.invokeTool('skill_list', {}).catch(() => undefined);
    const skills: any[] = Array.isArray(listed?.skills) ? listed.skills : [];
    return skills
        .map(skill => ({
            id: String(skill?.id || '').trim(),
            summary: String(skill?.summary || '').trim()
        }))
        .filter(skill => !!skill.id);
}
