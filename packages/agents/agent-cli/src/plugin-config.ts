import * as fs from 'fs';
import * as path from 'path';
import { AgentPluginManifest, sanitizePluginManifest } from '@tsdi/agent';

/** Read workspace plugin manifests; malformed files never break startup. */
export function readWorkspacePlugins(workspace: string): AgentPluginManifest[] {
    const file = path.join(path.resolve(workspace), '.tsdi-agent', 'plugins.json');
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        const list = Array.isArray(parsed) ? parsed : parsed?.plugins;
        return (Array.isArray(list) ? list : [])
            .map(sanitizePluginManifest)
            .filter((plugin): plugin is AgentPluginManifest => !!plugin);
    } catch {
        return [];
    }
}
