import { promises as fs } from 'fs';
import * as path from 'path';
import { AgentPluginManifest, sanitizePluginManifest } from '@tsdi/agent';

export interface AgentPluginCommandOptions {
    workspace?: string;
    root?: string;
    json?: boolean;
}

function resolveWorkspace(options: AgentPluginCommandOptions = {}): string {
    const workspace = String(options.workspace || '').trim();
    return path.resolve(workspace || process.cwd());
}

function pluginFilePath(options: AgentPluginCommandOptions = {}): string {
    return path.join(resolveWorkspace(options), '.tsdi-agent', 'plugins.json');
}

async function readPlugins(file: string): Promise<AgentPluginManifest[]> {
    const text = await fs.readFile(file, 'utf8').catch(() => '');
    if (!text.trim()) {
        return [];
    }
    let parsed: any;
    try {
        parsed = JSON.parse(text);
    } catch {
        throw new Error(`Invalid plugin file: ${file}`);
    }
    const list = Array.isArray(parsed) ? parsed : parsed?.plugins;
    return (Array.isArray(list) ? list : [])
        .map(sanitizePluginManifest)
        .filter((plugin): plugin is AgentPluginManifest => !!plugin)
        .sort((left, right) => left.id.localeCompare(right.id));
}

async function writePlugins(file: string, plugins: AgentPluginManifest[]): Promise<void> {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const body = JSON.stringify({ plugins }, null, 2);
    const temp = `${file}.tmp`;
    await fs.writeFile(temp, body);
    await fs.rename(temp, file);
}

export async function runAgentPluginList(options: AgentPluginCommandOptions = {}): Promise<void> {
    const file = pluginFilePath(options);
    const plugins = await readPlugins(file);
    if (options.json) {
        process.stdout.write(`${JSON.stringify({ file, plugins }, null, 2)}\n`);
        return;
    }
    if (!plugins.length) {
        process.stdout.write(`No plugins configured in ${file}.\n`);
        return;
    }
    for (const plugin of plugins) {
        const status = plugin.enabled === false ? 'disabled' : 'enabled ';
        const version = plugin.version ? ` ${plugin.version}` : '';
        const name = plugin.name && plugin.name !== plugin.id ? `  ${plugin.name}` : '';
        process.stdout.write(`${status}  ${plugin.id}${version}${name}\n`);
    }
}

export async function runAgentPluginSetEnabled(
    id: string,
    enabled: boolean,
    options: AgentPluginCommandOptions = {}
): Promise<void> {
    const pluginId = String(id || '').trim();
    if (!pluginId) {
        throw new Error('plugin id is required.');
    }
    const file = pluginFilePath(options);
    const plugins = await readPlugins(file);
    const index = plugins.findIndex(plugin => plugin.id === pluginId);
    if (index < 0) {
        throw new Error(`Plugin '${pluginId}' not found in ${file}.`);
    }
    plugins[index] = { ...plugins[index], enabled };
    await writePlugins(file, plugins);
    if (options.json) {
        process.stdout.write(`${JSON.stringify({ file, plugin: plugins[index] }, null, 2)}\n`);
        return;
    }
    process.stdout.write(`${enabled ? 'Enabled' : 'Disabled'} plugin '${pluginId}' in ${file}.\n`);
}
