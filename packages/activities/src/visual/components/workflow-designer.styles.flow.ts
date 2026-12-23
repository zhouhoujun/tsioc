/** Node-RED-like live message flow on wires and in the data-flow panel. */
export const WORKFLOW_DESIGNER_FLOW_CSS = `/* Wire message flow */
.workflow-edge-flow {
    fill: none;
    stroke: transparent;
    stroke-width: 4;
    stroke-linecap: round;
    stroke-dasharray: 2 14;
    pointer-events: none;
}

.workflow-edge-flow[data-status="active"],
.workflow-edge-flow[data-status="traversed"] {
    stroke: #22c55e;
    animation: workflow-edge-flow-move 0.9s linear infinite;
}

.workflow-edge-flow[data-status="active"] {
    stroke: #2563eb;
}

@keyframes workflow-edge-flow-move {
    from { stroke-dashoffset: 32; }
    to { stroke-dashoffset: 0; }
}

.workflow-edge-flow-label {
    fill: #0f172a;
    stroke: #ffffff;
    stroke-width: 3px;
    paint-order: stroke;
    stroke-linejoin: round;
    font-size: 10px;
    font-weight: 600;
    pointer-events: none;
}

.workflow-designer[data-theme="dark"] .workflow-edge-flow-label,
.workflow-designer[data-theme="solarized"] .workflow-edge-flow-label,
.workflow-designer[data-theme="high-contrast"] .workflow-edge-flow-label {
    fill: var(--wf-theme-text, #f8fafc);
    stroke: var(--wf-theme-surface, #111c33);
}

/* Data flow panel */
.workflow-flow-item {
    border-bottom: 1px solid #e2e8f0;
    padding: 6px 10px;
}

.workflow-flow-summary {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    border: 0;
    background: transparent;
    color: #0f172a;
    text-align: left;
    padding: 2px 0;
    font-size: 11px;
    cursor: pointer;
}

.workflow-flow-summary:hover {
    color: #2563eb;
}

.workflow-flow-time {
    flex: 0 0 auto;
    color: #94a3b8;
    font-variant-numeric: tabular-nums;
}

.workflow-flow-route {
    flex: 0 0 auto;
    font-weight: 600;
}

.workflow-flow-preview {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #475569;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10px;
}

.workflow-flow-topic {
    flex: 0 0 auto;
    color: #7c3aed;
    font-size: 10px;
}

.workflow-flow-status {
    flex: 0 0 auto;
    border-radius: 999px;
    padding: 1px 6px;
    font-size: 10px;
    font-weight: 600;
    background: #f1f5f9;
    color: #475569;
}

.workflow-flow-status.is-active { background: #dbeafe; color: #1d4ed8; }
.workflow-flow-status.is-traversed { background: #dcfce7; color: #15803d; }
.workflow-flow-status.is-skipped { background: #f1f5f9; color: #64748b; }

.workflow-flow-count {
    flex: 0 0 auto;
    color: #64748b;
    font-size: 10px;
    font-weight: 700;
}

.workflow-flow-payload {
    margin: 4px 0 0;
    padding: 6px 8px;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    background: #f8fafc;
    color: #0f172a;
    font-size: 11px;
    overflow: auto;
    max-height: 180px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}

.workflow-designer[data-theme="dark"] .workflow-flow-item,
.workflow-designer[data-theme="solarized"] .workflow-flow-item,
.workflow-designer[data-theme="high-contrast"] .workflow-flow-item {
    border-bottom-color: var(--wf-theme-border, #1e293b);
}

.workflow-designer[data-theme="dark"] .workflow-flow-summary,
.workflow-designer[data-theme="solarized"] .workflow-flow-summary,
.workflow-designer[data-theme="high-contrast"] .workflow-flow-summary {
    color: var(--wf-theme-text, #f8fafc);
}

.workflow-designer[data-theme="dark"] .workflow-flow-preview,
.workflow-designer[data-theme="solarized"] .workflow-flow-preview,
.workflow-designer[data-theme="high-contrast"] .workflow-flow-preview {
    color: var(--wf-theme-muted, #94a3b8);
}

.workflow-designer[data-theme="dark"] .workflow-flow-payload,
.workflow-designer[data-theme="solarized"] .workflow-flow-payload,
.workflow-designer[data-theme="high-contrast"] .workflow-flow-payload {
    background: var(--wf-theme-surface-alt, #0f172a);
    border-color: var(--wf-theme-border, #1e293b);
    color: var(--wf-theme-text, #f8fafc);
}
`;
