import { UiConfigReader, UiResolvedConfig, UiResolvedModelProfile } from './UiConfigReader';

export class UiConfigService {
    constructor(
        protected reader: UiConfigReader,
        protected options: Record<string, any> = {}
    ) {
    }

    resolve(options: Record<string, any> = this.options): UiResolvedConfig {
        return resolveUiConfig(this.reader, options);
    }

    resolveModel(options: Record<string, any> = this.options): UiResolvedModelProfile {
        return this.resolve(options).model;
    }

    ensureWorkspaceConfig(root: string, workspaceDirName?: string): string {
        return this.reader.ensureWorkspaceConfig(root, workspaceDirName);
    }

    writeModelProfile(root: string, profile: Partial<UiResolvedModelProfile>): string {
        return this.reader.writeModelProfile(root, profile);
    }

    resolveProviderBaseUrl(provider: string): string | undefined {
        return this.reader.resolveProviderBaseUrl(provider);
    }

    resolveProviderApiKeyEnv(provider: string): string | undefined {
        return this.reader.resolveProviderApiKeyEnv(provider);
    }
}

export function createUiConfigService(
    reader: UiConfigReader,
    options: Record<string, any> = {}
): UiConfigService {
    return new UiConfigService(reader, options);
}

export function resolveUiConfig(
    reader: UiConfigReader,
    options: Record<string, any>
): UiResolvedConfig {
    return reader.resolve(options);
}

export function resolveUiModelConfig(
    reader: UiConfigReader,
    options: Record<string, any>
): UiResolvedModelProfile {
    return reader.resolve(options).model;
}
