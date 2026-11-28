import type { Command } from 'commander';
import { runAgentPluginList, runAgentPluginSetEnabled } from './plugin-command';

/** `tsdi-agent plugin list|enable|disable` for workspace plugin manifests. */
export function registerPluginCli(program: Command): void {
    const applyOptions = (command: any) => command
        .option('--workspace <dir>', 'Workspace containing .tsdi-agent/plugins.json (defaults to cwd).')
        .option('--json', 'Output JSON.');
    const plugin = program
        .command('plugin')
        .description('List or toggle workspace plugins (`.tsdi-agent/plugins.json`).');
    applyOptions(plugin.command('list'))
        .description('List configured plugins and enabled state.')
        .action(async (options: any) => {
            await runAgentPluginList(options);
        });
    applyOptions(plugin.command('enable <id>'))
        .description('Enable a configured plugin.')
        .action(async (id: string, options: any) => {
            await runAgentPluginSetEnabled(id, true, options);
        });
    applyOptions(plugin.command('disable <id>'))
        .description('Disable a configured plugin.')
        .action(async (id: string, options: any) => {
            await runAgentPluginSetEnabled(id, false, options);
        });
}
