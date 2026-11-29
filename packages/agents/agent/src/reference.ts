/** Named external directory exposed to read-only tools as `ref://<alias>/<path>`. */
export interface AgentReference {
    path: string;
    description?: string;
    hidden?: boolean;
}
