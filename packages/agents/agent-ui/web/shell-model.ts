/** Shell chrome projections shared by the routed web shell. */
export interface WebBreadcrumb {
    label: string;
    url: string;
    translationKey?: string;
}

export interface WebShellTab {
    id: string;
    title: string;
    projectId: string;
    active: boolean;
}

/** Human project label for breadcrumbs (workspace paths collapse to a name). */
export function projectLabel(projectId: string): string {
    const value = String(projectId || '').replace(/^workspace:/, '').replace(/[\\/]+$/, '');
    const parts = value.split(/[\\/]+/).filter(Boolean);
    return parts[parts.length - 1] || value || 'Workspace';
}
