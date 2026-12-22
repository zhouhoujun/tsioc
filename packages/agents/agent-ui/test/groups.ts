/**
 * File scheduling for the agent-ui test runner.
 *
 * Weights are measured per-file test seconds from a full run
 * (`AGENT_UI_TEST_GROUPS=4`); update them when a heavy spec changes
 * substantially. Files are distributed by cost (longest-processing-time
 * first) so no tail worker accumulates all the slow transcript/DOM suites.
 * Every worker gets its files in alphabetical order and every spec is
 * scheduled exactly once.
 */
export const FILE_WEIGHTS: Record<string, number> = {
    'test/activity-aggregation.spec.ts': 5.2,
    'test/console-renderer-messages.spec.ts': 41.3,
    'test/console-renderer-more.spec.ts': 82.0,
    'test/console-renderer-operational.spec.ts': 60.9,
    'test/console-renderer.spec.ts': 15.1,
    'test/console-workbench.spec.ts': 2.8,
    'test/dialog-deeplink.spec.ts': 32.5,
    'test/dialog-regressions.spec.ts': 1.7,
    'test/history-paging-long-session.spec.ts': 44.8,
    'test/html-console.spec.ts': 70.9,
    'test/http-rpc-client.spec.ts': 8.7,
    'test/notice-overlay-expiry.spec.ts': 8.5,
    'test/p282-command-parser-single-path.spec.ts': 1.1,
    'test/p285-interaction-gate.spec.ts': 56.9,
    'test/p286-c2-error-approval-stable-keys.spec.ts': 65.6,
    'test/p312-full-session-matrix.spec.ts': 12.0,
    'test/p314-approval-runtime-manager.spec.ts': 8.5,
    'test/p322-reveal-scroll.spec.ts': 2.9,
    'test/p407-multi-turn-nodeinjector.spec.ts': 12.0,
    'test/p408-turn-lifecycle-nodeinjector.spec.ts': 7.1,
    'test/pair-overlay-render.spec.ts': 10.4,
    'test/repro-mouse-click.spec.ts': 8.1,
    'test/select-dialog-chrome.spec.ts': 20.8,
    'test/select-menu-mouse.spec.ts': 3.2,
    'test/session-sidebar.spec.ts': 2.3,
    'test/session-tab-isolation.spec.ts': 73.1,
    'test/session-tabs.spec.ts': 13.0,
    'test/settings-center.spec.ts': 3.3,
    'test/tab-switch-budget.spec.ts': 27.7,
    'test/tab-switch-long-session.spec.ts': 55.3,
    'test/toast-stack-live.spec.ts': 5.8,
    'test/transcript-window.spec.ts': 10.3,
    'test/tui-storybook.spec.ts': 4.3,
    'test/viewport-chrome-pinning.spec.ts': 27.2,
    'test/vm-commands.spec.ts': 7.9,
    'test/vm-review-tasks.spec.ts': 1.5,
    'test/web-automations-page.spec.ts': 27.9,
    'test/web-console-host-remount.spec.ts': 23.1,
    'test/web-console.spec.ts': 27.6,
    'test/web-context-panel.spec.ts': 21.0,
    'test/web-image-attachments.spec.ts': 12.5,
    'test/web-markdown-surface.spec.ts': 46.7,
    'test/web-message-fork.spec.ts': 9.8,
    'test/web-message-undo.spec.ts': 4.4,
    'test/web-pair-timeline.spec.ts': 31.1,
    'test/web-review-panel.spec.ts': 18.0,
    'test/web-select-rows.spec.ts': 6.6,
    'test/web-session-tabs-rail.spec.ts': 1.0,
    'test/web-settings-page-cards.spec.ts': 75.3,
    'test/web-settings-page.spec.ts': 50.1,
    'test/web-teams-page.spec.ts': 1.4,
    'test/web-theme-tokens.spec.ts': 7.5,
    'test/web-transcript-history.spec.ts': 31.6,
    'test/web-workspace-drawer-dom.spec.ts': 13.1,
    'test/workbench-home-dom.spec.ts': 2.5,
};
const DEFAULT_FILE_WEIGHT = 0.45;


function packByWeight(files: string[], count: number): Record<string, string[]> {
    const workerCount = Math.max(1, Math.min(Math.floor(count) || 1, files.length || 1));
    if (workerCount === 1) {
        return { 'worker-1': files.slice().sort() };
    }
    const bins = Array.from({ length: workerCount }, (_, index) => ({
        name: `worker-${index + 1}`,
        weight: 0,
        files: [] as string[]
    }));
    const scheduled = files
        .map(file => ({ file, weight: FILE_WEIGHTS[file] ?? DEFAULT_FILE_WEIGHT }))
        .sort((left, right) => right.weight - left.weight || left.file.localeCompare(right.file));
    for (const item of scheduled) {
        let target = bins[0];
        for (const bin of bins) {
            if (bin.weight < target.weight - 1e-9
                || (Math.abs(bin.weight - target.weight) < 1e-9 && bin.files.length < target.files.length)) {
                target = bin;
            }
        }
        target.weight += item.weight;
        target.files.push(item.file);
    }
    const result: Record<string, string[]> = {};
    for (const bin of bins) {
        bin.files.sort();
        if (bin.files.length) {
            result[bin.name] = bin.files;
        }
    }
    return result;
}

export function planGroups(files: string[]): Record<string, string[]> {
    return { all: files.slice().sort() };
}

export function selectGroups(groups: Record<string, string[]>, count: number): Record<string, string[]> {
    const files = Object.keys(groups).flatMap(name => groups[name]).sort();
    const workerCount = Math.max(1, Math.min(Math.floor(count) || 1, files.length || 1));
    if (workerCount === 1) {
        return { all: files };
    }
    return packByWeight(files, workerCount);
}
