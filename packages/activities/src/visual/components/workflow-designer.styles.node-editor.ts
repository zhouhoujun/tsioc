/** Node editor sections, typed completion and preview rows. */
export const WORKFLOW_DESIGNER_NODE_EDITOR_CSS = `
.workflow-designer[data-theme="dark"] .workflow-node-editor-section,
.workflow-designer[data-theme="solarized"] .workflow-node-editor-section,
.workflow-designer[data-theme="high-contrast"] .workflow-node-editor-section,
.workflow-designer[data-theme="dark"] .workflow-typed-suggestions,
.workflow-designer[data-theme="solarized"] .workflow-typed-suggestions,
.workflow-designer[data-theme="high-contrast"] .workflow-typed-suggestions {
    background: var(--wf-theme-surface-alt);
    border-color: var(--wf-theme-border);
    color: var(--wf-theme-text);
}

.workflow-designer[data-theme="dark"] .workflow-node-editor-section-title,
.workflow-designer[data-theme="solarized"] .workflow-node-editor-section-title,
.workflow-designer[data-theme="high-contrast"] .workflow-node-editor-section-title,
.workflow-designer[data-theme="dark"] .workflow-node-preview-label,
.workflow-designer[data-theme="solarized"] .workflow-node-preview-label,
.workflow-designer[data-theme="high-contrast"] .workflow-node-preview-label {
    color: var(--wf-theme-muted);
}

.workflow-designer[data-theme="dark"] .workflow-node-preview-value,
.workflow-designer[data-theme="solarized"] .workflow-node-preview-value,
.workflow-designer[data-theme="high-contrast"] .workflow-node-preview-value,
.workflow-designer[data-theme="dark"] .workflow-typed-suggestion,
.workflow-designer[data-theme="solarized"] .workflow-typed-suggestion,
.workflow-designer[data-theme="high-contrast"] .workflow-typed-suggestion {
    color: var(--wf-theme-text);
}

.workflow-designer[data-theme="dark"] .workflow-typed-suggestion:hover,
.workflow-designer[data-theme="solarized"] .workflow-typed-suggestion:hover,
.workflow-designer[data-theme="high-contrast"] .workflow-typed-suggestion:hover,
.workflow-designer[data-theme="dark"] .workflow-typed-suggestion[aria-selected="true"],
.workflow-designer[data-theme="solarized"] .workflow-typed-suggestion[aria-selected="true"],
.workflow-designer[data-theme="high-contrast"] .workflow-typed-suggestion[aria-selected="true"] {
    background: var(--wf-theme-surface);
    color: var(--wf-theme-primary);
}

`;

/** Environment variable editor used by settings, groups and subflow nodes. */
export const WORKFLOW_DESIGNER_ENV_CSS = `
.workflow-env-editor {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px;
    border: 1px solid var(--wf-theme-border, #e2e8f0);
    border-radius: 8px;
    background: var(--wf-theme-surface-alt, #f8fafc);
}

.workflow-env-head {
    display: flex;
    align-items: center;
    gap: 8px;
}

.workflow-env-title {
    flex: 1;
    min-width: 0;
    font-size: 12px;
    font-weight: 700;
    color: var(--wf-theme-text, #0f172a);
}

.workflow-env-row {
    display: grid;
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr) auto;
    gap: 6px;
    align-items: center;
}

.workflow-env-row input {
    min-width: 0;
    border: 1px solid var(--wf-theme-border, #e2e8f0);
    border-radius: 6px;
    padding: 5px 8px;
    font-size: 12px;
    background: var(--wf-theme-surface, #ffffff);
    color: var(--wf-theme-text, #0f172a);
}

.workflow-env-row input.workflow-env-name {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.workflow-env-remove {
    width: 28px;
    padding: 4px 0;
}

.workflow-env-empty,
.workflow-env-hint {
    font-size: 11px;
    color: var(--wf-theme-muted, #64748b);
}

.workflow-env-error {
    font-size: 11px;
    color: #b91c1c;
}

.workflow-designer[data-theme="dark"] .workflow-env-editor,
.workflow-designer[data-theme="solarized"] .workflow-env-editor,
.workflow-designer[data-theme="high-contrast"] .workflow-env-editor {
    background: var(--wf-theme-surface-alt);
    border-color: var(--wf-theme-border);
}

.workflow-designer[data-theme="dark"] .workflow-env-title,
.workflow-designer[data-theme="solarized"] .workflow-env-title,
.workflow-designer[data-theme="high-contrast"] .workflow-env-title {
    color: var(--wf-theme-text);
}

.workflow-designer[data-theme="dark"] .workflow-env-row input,
.workflow-designer[data-theme="solarized"] .workflow-env-row input,
.workflow-designer[data-theme="high-contrast"] .workflow-env-row input {
    background: var(--wf-theme-surface);
    border-color: var(--wf-theme-border);
    color: var(--wf-theme-text);
}

.workflow-designer[data-theme="dark"] .workflow-env-empty,
.workflow-designer[data-theme="solarized"] .workflow-env-empty,
.workflow-designer[data-theme="high-contrast"] .workflow-env-empty,
.workflow-designer[data-theme="dark"] .workflow-env-hint,
.workflow-designer[data-theme="solarized"] .workflow-env-hint,
.workflow-designer[data-theme="high-contrast"] .workflow-env-hint {
    color: var(--wf-theme-muted);
}
`;
