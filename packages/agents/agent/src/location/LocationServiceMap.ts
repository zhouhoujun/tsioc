import type { AgentEnvironment } from '../environment/AgentEnvironment';

/** One resolved workspace/location and the services bound to it. */
export interface AgentLocation {
    id: string;
    workspace?: string;
    environment?: AgentEnvironment;
}

/** Normalize workspace-like paths into a stable location id. */
export function normalizeLocationId(workspace?: string): string {
    return String(workspace ?? '').trim().replace(/\\/g, '/').replace(/\/+$/, '') || '/';
}

/**
 * Maps a workspace/location id to its services. Remote hosts register their
 * environment here; the tool registry resolves the environment per tool call so
 * one process can serve local and remote sessions without a global swap.
 */
export class LocationServiceMap {
    private readonly locations = new Map<string, AgentLocation>();

    set(location: AgentLocation): this {
        const id = normalizeLocationId(location.id || location.workspace);
        const workspace = location.workspace ? normalizeLocationId(location.workspace) : undefined;
        this.locations.set(id, { ...location, id, ...(workspace ? { workspace } : {}) });
        return this;
    }

    get(idOrWorkspace?: string): AgentLocation | undefined {
        return this.locations.get(normalizeLocationId(idOrWorkspace));
    }

    environmentFor(workspace?: string): AgentEnvironment | undefined {
        return this.get(workspace)?.environment;
    }

    remove(idOrWorkspace?: string): boolean {
        return this.locations.delete(normalizeLocationId(idOrWorkspace));
    }

    list(): AgentLocation[] {
        return [...this.locations.values()];
    }
}
