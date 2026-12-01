import { LocalEnvironment } from '../environment/AgentEnvironment';
import { LocationServiceMap, normalizeLocationId } from '../location/LocationServiceMap';

/**
 * Install the runtime's default local location and a per-call environment
 * resolver. Explicit environments (option/injected) stay authoritative; other
 * workspaces get a local environment rooted at that workspace.
 */
export function installRuntimeLocations(runtime: any): LocationServiceMap {
    const locations = new LocationServiceMap();
    const explicit = runtime.options?.environment ?? runtime.injectedEnvironment;
    const defaultWorkspace = runtime.resolveWorkspace?.();
    const defaultEnvironment = explicit ?? (runtime.fileAdapter ? new LocalEnvironment(runtime.fileAdapter, defaultWorkspace) : undefined);
    locations.set({ id: normalizeLocationId(defaultWorkspace), workspace: defaultWorkspace, environment: defaultEnvironment });
    runtime.toolRegistry?.useEnvironmentResolver?.((_sessionId: string, workspace?: string) => {
        const id = normalizeLocationId(workspace);
        const known = locations.environmentFor(id);
        if (known || explicit || !workspace || !runtime.fileAdapter) {
            return known;
        }
        const environment = new LocalEnvironment(runtime.fileAdapter, workspace);
        locations.set({ id, workspace, environment });
        return environment;
    });
    return locations;
}
