import type { AgentCliOptions } from './config';

/** Shared tool options for non-interactive runs (`--auto`, `--defer-tool-schemas`). */
export function runToolOptions(options: AgentCliOptions): Record<string, any> {
    return {
        approvalAutoDeny: options.auto !== true,
        ...(options.deferToolSchemas ? { deferToolSchemas: true } : {})
    };
}
