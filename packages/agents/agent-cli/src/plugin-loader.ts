import { createRequire } from 'module';
import * as os from 'os';
import * as path from 'path';
import { pathToFileURL } from 'url';
import type { AgentHooksOptions, AgentPluginManifest, AgentTool } from '@tsdi/agent';

/** Native ESM import that survives the CommonJS build (plugins may be ESM-only). */
const importModule = new Function('specifier', 'return import(specifier)') as (specifier: string) => Promise<any>;

const workspaceRequire = (workspace: string) => createRequire(path.join(workspace, 'package.json'));

/** Resolve a manifest entry (workspace-relative path, package specifier or URL). */
export function resolvePluginEntry(entry: string, workspace: string): string {
    const spec = String(entry || '').trim().replace(/^~(?=$|[\\/])/, os.homedir());
    if (!spec) {
        return '';
    }
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(spec)) {
        return spec;
    }
    if (path.isAbsolute(spec) || /^[./\\]/.test(spec)) {
        return pathToFileURL(path.resolve(workspace, spec)).href;
    }
    try {
        return pathToFileURL(workspaceRequire(workspace).resolve(spec)).href;
    } catch {
        // fall through to host resolution
    }
    try {
        return pathToFileURL(require.resolve(spec)).href;
    } catch {
        // let Node resolve it relative to the process
        return spec;
    }
}

function normalizeTool(tool: any): AgentTool | undefined {
    const name = String(tool?.name || '').trim();
    if (!name) {
        return undefined;
    }
    if (typeof tool.invoke === 'function') {
        return tool as AgentTool;
    }
    if (typeof tool.execute === 'function') {
        const invoke = tool.execute;
        return { ...tool, name, invoke: (input: any, context: any) => invoke.call(tool, input, context) } as AgentTool;
    }
    return undefined;
}

function mergeHooks(base: AgentHooksOptions | undefined, extra: AgentHooksOptions): AgentHooksOptions {
    const merged: AgentHooksOptions = { ...(base ?? {}) };
    for (const [stage, value] of Object.entries(extra) as Array<[keyof AgentHooksOptions, any]>) {
        if (!value) {
            continue;
        }
        const list = (item: any) => Array.isArray(item) ? item : item ? [item] : [];
        (merged as any)[stage] = [...list((merged as any)[stage]), ...list(value)];
    }
    return merged;
}

function pluginModule(value: any): any {
    return value?.default ?? value?.plugin ?? value;
}

function pluginOptions(value: any): { toolsAdd?: AgentTool[]; hooks?: AgentHooksOptions; config?: Record<string, any> } {
    const source = pluginModule(value);
    const rawTools = Array.isArray(source?.tools) ? source.tools : Array.isArray(source?.toolsAdd) ? source.toolsAdd : [];
    const toolsAdd = rawTools.map(normalizeTool).filter((tool: AgentTool | undefined): tool is AgentTool => !!tool);
    const hooks = source?.hooks && typeof source.hooks === 'object' && !Array.isArray(source.hooks) ? source.hooks : undefined;
    const config = source?.config && typeof source.config === 'object' && !Array.isArray(source.config) ? source.config : undefined;
    return {
        ...(toolsAdd.length ? { toolsAdd } : {}),
        ...(hooks ? { hooks } : {}),
        ...(config ? { config } : {})
    };
}

/**
 * Load enabled plugin entry modules before the runtime starts. File manifests
 * keep their declarations; the module only contributes tools/hooks/config.
 */
export async function loadAgentPlugins(
    plugins: AgentPluginManifest[] | undefined,
    workspace: string
): Promise<AgentPluginManifest[]> {
    const base = path.resolve(String(workspace || '').trim() || process.cwd());
    return Promise.all((plugins ?? []).map(async plugin => {
        const entry = String(plugin?.entry || '').trim();
        if (!entry || plugin.enabled === false) {
            return plugin;
        }
        try {
            const specifier = resolvePluginEntry(entry, base);
            const loaded = pluginOptions(await importModule(specifier));
            return {
                ...plugin,
                ...(loaded.toolsAdd ? { toolsAdd: loaded.toolsAdd } : {}),
                ...(loaded.hooks ? { hooks: mergeHooks(plugin.hooks, loaded.hooks) } : {}),
                ...(loaded.config ? { config: { ...(loaded.config ?? {}), ...(plugin.config ?? {}) } } : {})
            };
        } catch (error: any) {
            return { ...plugin, error: String(error?.message || error || 'plugin load failed') };
        }
    }));
}
