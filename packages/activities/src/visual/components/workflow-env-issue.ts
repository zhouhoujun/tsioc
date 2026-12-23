import type { WorkflowEnvIssue } from '../workflow-env';

/** Localized text for one environment-variable validation issue. */
export function workflowEnvIssueMessage(
    issue: WorkflowEnvIssue | undefined,
    t: (key: string, fallback: string) => string
): string {
    if (!issue) {
        return '';
    }
    if (issue.kind === 'name-required') {
        return t('envNameRequired', 'Every environment variable needs a name.');
    }
    if (issue.kind === 'invalid-name') {
        return t('envNameInvalid', 'Invalid variable name "{name}". Use letters, digits, _ or $, and do not start with a digit.')
            .replace('{name}', issue.name);
    }
    return t('envNameDuplicate', 'Duplicate variable name "{name}".')
        .replace('{name}', issue.name);
}
