import {
    sanitizeProjectMetadata,
    type ProjectMetadata,
    type WorkspaceInfo
} from './ProjectMetadata';

/**
 * Project settings schema shared by the Web form and the terminal `/project`
 * command.
 *
 * This mirrors `AgentSettingsSchema`: one declaration owns the fields,
 * their i18n keys and their persisted limits, and each host only supplies its
 * own shell (native form on the Web, command rows in the terminal).
 */
export type ProjectSettingsFieldId = 'name' | 'color' | 'icon' | 'startup';

export interface ProjectSettingsField {
    id: ProjectSettingsFieldId;
    labelKey: string;
    labelFallback: string;
    placeholderKey?: string;
    placeholderFallback?: string;
    multiline?: boolean;
    /** Mirrors the gateway sanitizer so the UI never accepts more than the RPC keeps. */
    maxLength?: number;
}

export const AGENT_CONSOLE_PROJECT_SETTINGS_FIELDS: readonly ProjectSettingsField[] = [
    { id: 'name', labelKey: 'agent.web.projectName', labelFallback: 'Project name', maxLength: 120 },
    {
        id: 'color',
        labelKey: 'agent.web.projectColor',
        labelFallback: 'Project color',
        placeholderKey: 'agent.web.projectColorPlaceholder',
        placeholderFallback: '#RRGGBB',
        maxLength: 7
    },
    {
        id: 'icon',
        labelKey: 'agent.web.projectIcon',
        labelFallback: 'Project icon',
        placeholderKey: 'agent.web.projectIconPlaceholder',
        placeholderFallback: 'Icon name or URL',
        maxLength: 120
    },
    {
        id: 'startup',
        labelKey: 'agent.web.projectStartup',
        labelFallback: 'Worktree startup script',
        multiline: true,
        maxLength: 32 * 1024
    }
];

/** Raw string values as edited in a host form (missing metadata reads as empty). */
export type ProjectSettingsValues = Record<ProjectSettingsFieldId, string>;

export interface ProjectSettingsRow {
    id: ProjectSettingsFieldId;
    label: string;
    value: string;
    placeholder: string;
    multiline: boolean;
    maxLength: number;
}

export function readProjectSettingsValues(
    metadata: ProjectMetadata | null | undefined
): ProjectSettingsValues {
    const source = metadata ?? {};
    return {
        name: String(source.name || ''),
        color: String(source.color || ''),
        icon: String(source.icon || ''),
        startup: String(source.startup || '')
    };
}

/** Build the form rows once; both hosts render the same labels and limits. */
export function describeProjectSettings(
    values: ProjectSettingsValues,
    translate: (key: string, fallback: string) => string
): ProjectSettingsRow[] {
    return AGENT_CONSOLE_PROJECT_SETTINGS_FIELDS.map(field => ({
        id: field.id,
        label: translate(field.labelKey, field.labelFallback),
        value: values[field.id],
        placeholder: field.placeholderKey ? translate(field.placeholderKey, field.placeholderFallback || '') : '',
        multiline: field.multiline === true,
        maxLength: field.maxLength || 0
    }));
}

/** Compose the persisted metadata from form values, keeping only valid fields. */
export function buildProjectMetadata(
    values: Partial<ProjectSettingsValues> | null | undefined
): ProjectMetadata {
    return sanitizeProjectMetadata(values || {});
}

/** RPC surface needed to load/save project settings (AgentAppRpc-compatible). */
export interface ProjectSettingsRpc {
    request(method: string, params: any, context?: any): Promise<any>;
}

export interface ProjectSettingsSnapshot {
    workspace: string;
    git: WorkspaceInfo['git'];
    metadata: ProjectMetadata;
}

/**
 * Read the workspace project details through the same RPC as the TUI command.
 * `workspace.info` resolves the gateway's default workspace when no explicit
 * scope is passed, so the form always shows the path it is actually editing.
 */
export async function loadProjectSettings(
    rpc: ProjectSettingsRpc,
    workspace?: string,
    context?: () => any
): Promise<ProjectSettingsSnapshot> {
    const scope = workspace ? { workspace } : {};
    const result = await rpc.request('workspace.info', scope, context?.());
    return {
        workspace: String(result?.workspace || workspace || ''),
        git: {
            available: result?.git?.available === true,
            branch: result?.git?.branch ? String(result.git.branch) : undefined,
            modified: Number(result?.git?.modified || 0)
        },
        metadata: sanitizeProjectMetadata(result?.metadata)
    };
}

/**
 * Persist the full form values. Empty fields are removed by the sanitizer, so
 * clearing an input really clears the stored value instead of keeping the old
 * one via a merge.
 */
export async function saveProjectSettings(
    rpc: ProjectSettingsRpc,
    values: Partial<ProjectSettingsValues> | null | undefined,
    workspace?: string,
    context?: () => any
): Promise<ProjectMetadata> {
    const scope = workspace ? { workspace } : {};
    const result = await rpc.request(
        'workspace.project.set',
        { metadata: buildProjectMetadata(values), ...scope },
        context?.()
    );
    return sanitizeProjectMetadata(result);
}

/**
 * Read-modify-write for single-field updates (`/project set <field> <value>`),
 * so one edit never drops the other metadata fields.
 */
export async function setProjectField(
    rpc: ProjectSettingsRpc,
    id: ProjectSettingsFieldId,
    value: string,
    workspace?: string,
    context?: () => any
): Promise<ProjectMetadata> {
    const scope = workspace ? { workspace } : {};
    const current = await rpc.request('workspace.project.get', scope, context?.());
    const values = readProjectSettingsValues(sanitizeProjectMetadata(current));
    values[id] = value;
    return saveProjectSettings(rpc, values, workspace, context);
}

/** Terminal rendering of the same rows (`label: value`), used by `/project settings`. */
export function formatProjectSettingsRows(
    rows: readonly ProjectSettingsRow[],
    emptyLabel = '(empty)'
): string {
    return rows
        .map(row => `${row.label}: ${row.value || emptyLabel}`)
        .join('\n');
}

/** Formatted project header shared by the Web menu and `/project info`. */
export interface ProjectSummary {
    title: string;
    workspace: string;
    gitAvailable: boolean;
    /** Only meaningful when `gitAvailable`; includes the label prefix. */
    branch: string;
    /** Only meaningful when `gitAvailable`. */
    changes: string;
    unavailable: string;
}

export function describeProjectSummary(
    info: WorkspaceInfo | null | undefined,
    translate: (key: string, fallback: string) => string
): ProjectSummary {
    const workspace = String(info?.workspace || '');
    const git = info?.git || { available: false, modified: 0 } as WorkspaceInfo['git'];
    return {
        title: String(info?.metadata?.name || workspace || ''),
        workspace,
        gitAvailable: git.available === true,
        branch: `${translate('agent.web.gitBranch', 'Git branch')}: ${git.branch || translate('agent.web.gitBranchUnavailable', 'Unavailable')}`,
        changes: `${Number(git.modified || 0)} ${translate('agent.web.gitChanges', 'changed files')}`,
        unavailable: translate('agent.web.gitUnavailable', 'Not a Git workspace')
    };
}
