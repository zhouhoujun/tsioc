/**
 * File scheduling for the agent-ui test runner.
 *
 * Two specs dominate memory and CPU (the console renderer suite and the web
 * settings page suite), so with enough workers they run alone. The remaining
 * files are distributed by estimated cost (longest-processing-time first) so
 * long transcript specs do not pile up in one tail worker. Every worker gets
 * its files in alphabetical order and every spec is scheduled exactly once.
 */
export const FILE_WEIGHTS: Record<string, number> = {
    'test/console-renderer-more.spec.ts': 38,
    'test/console-renderer-messages.spec.ts': 16,
    'test/console-renderer-operational.spec.ts': 12,
    'test/console-renderer.spec.ts': 10,
    'test/web-settings-page.spec.ts': 30,
    'test/web-settings-page-cards.spec.ts': 30,
    'test/session-tab-isolation.spec.ts': 24,
    'test/history-paging-long-session.spec.ts': 30,
    'test/web-transcript-history.spec.ts': 25,
    'test/tab-switch-long-session.spec.ts': 20,
    'test/web-workspace-drawer-dom.spec.ts': 17,
    'test/web-review-panel.spec.ts': 10,
    'test/html-console.spec.ts': 10,
    'test/web-automations-page.spec.ts': 6,
    'test/web-teams-page.spec.ts': 5,
    'test/dialog-deeplink.spec.ts': 6,
    'test/p286-c2-error-approval-stable-keys.spec.ts': 6,
    'test/p285-interaction-gate.spec.ts': 5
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
