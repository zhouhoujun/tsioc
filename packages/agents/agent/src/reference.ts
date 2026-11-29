/** Named external directory exposed to read-only tools as `ref://<alias>/<path>`. */
export interface AgentReference {
    /** Local checkout path (for git references this is the managed checkout). */
    path: string;
    description?: string;
    hidden?: boolean;
    /** Source repository when this reference is cloned by the host. */
    repository?: string;
    branch?: string;
    /** Set when the last clone/refresh failed; the reference stays configured. */
    error?: string;
}
