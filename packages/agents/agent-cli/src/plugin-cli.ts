import type { Command } from 'commander';
import { runAgentPluginAdd, runAgentPluginCheck, runAgentPluginList, runAgentPluginRemove, runAgentPluginSetEnabled } from './plugin-command';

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
    applyOptions(plugin.command('add <id>'))
        .description('Add a workspace plugin manifest entry.')
        .option('--name <name>', 'Display name.')
        .option('--version <version>', 'Manifest version.')
        .option('--entry <module>', 'Plugin module (workspace path or package name) exporting tools/hooks/config.')
        .action(async (id: string, options: any) => {
            await runAgentPluginAdd(id, options);
        });
    applyOptions(plugin.command('remove <id>'))
        .description('Remove a workspace plugin manifest entry.')
        .action(async (id: string, options: any) => {
            await runAgentPluginRemove(id, options);
        });
    applyOptions(plugin.command('check'))
        .description('Load plugin entry modules and report tools, hooks and load errors.')
        .action(async (options: any) => {
            process.exitCode = (await runAgentPluginCheck(options)) ? 1 : 0;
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
