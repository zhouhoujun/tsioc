import type { FileAdapter } from '@tsdi/common';
import { AgentWorkspaceTrustResolver, TrustedProjectStore } from '@tsdi/agent';

/** Build the workspace-trust resolver backed by `trusted-projects.json`. */
export function createWorkspaceTrustResolver(root: string, fileAdapter: FileAdapter | null): AgentWorkspaceTrustResolver {
    const store = () => fileAdapter ? new TrustedProjectStore({ root, fileAdapter }) : null;
    return {
        isTrusted(workspace: string): boolean {
            const target = String(workspace || '').trim();
            if (!target) {
                return true;
            }
            try {
                return !!store()?.isTrusted(target).trusted;
            } catch {
                return false;
            }
        },
        trust(workspace: string): void {
            const target = String(workspace || '').trim();
            if (!target) {
                return;
            }
            try {
                store()?.trust(target);
            } catch {
                return;
            }
        },
        untrust(workspace: string): boolean {
            const target = String(workspace || '').trim();
            if (!target) {
                return false;
            }
            try {
                return !!store()?.untrust(target);
            } catch {
                return false;
            }
        }
    };
}
