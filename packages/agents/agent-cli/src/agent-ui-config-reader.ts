import { Injectable } from '@tsdi/ioc';
import { TuiResolvedConfig, UiConfigReader, UiResolvedConfig } from '@tsdi/agent-ui';
import {
    AgentCliOptions,
    ensureAgentWorkspaceConfig,
    resolveCliConfig,
    resolveCliModelConfig,
    resolveCliTuiConfig,
    resolveProviderApiKeyEnv,
    resolveProviderBaseUrl,
    writeSettingsModelProfile
} from './config';
import { resolveCliInstructionDocs } from './instruction-docs';

@Injectable()
export class CliAgentUiConfigReader extends UiConfigReader {
    override resolve(options: Record<string, any>): UiResolvedConfig {
        const cliOptions = options as AgentCliOptions;
        const resolved = resolveCliConfig(cliOptions);
        const model = resolveCliModelConfig(cliOptions, resolved.root);
        return {
            ...resolved,
            providerProfile: resolved.providerProfile,
            settingsModel: resolved.settingsModel,
            model,
            instructionDocs: resolveCliInstructionDocs(resolved.root),
            tui: this.resolveTuiConfig(cliOptions)
        };
    }

    override resolveTuiConfig(options: Record<string, any>): TuiResolvedConfig {
        const cliOptions = options as AgentCliOptions;
        const resolved = resolveCliConfig(cliOptions);
        return resolveCliTuiConfig(cliOptions, resolved.root);
    }

    override ensureWorkspaceConfig(root: string, workspaceDirName?: string): string {
        return ensureAgentWorkspaceConfig(root, workspaceDirName);
    }

    override writeModelProfile(root: string, profile: Record<string, any>): string {
        return writeSettingsModelProfile(root, profile);
    }

    override resolveProviderApiKeyEnv(provider: string): string | undefined {
        return resolveProviderApiKeyEnv(provider);
    }

    override resolveProviderBaseUrl(provider: string): string | undefined {
        return resolveProviderBaseUrl(provider);
    }
}
