import { treeBasename } from '@tsdi/components/ui/file-tree-interaction';

/** Open-file tab model for the review editor. */
export abstract class ReviewPanelTabs {
    abstract selectedPath: string;
    abstract get sections(): any[];
    abstract get activePath(): string;
    abstract get selectedSection(): any;
    abstract get filteredSections(): any[];
    abstract get activeFileIndex(): number;
    protected abstract draft: string;
    protected abstract draftTouched: boolean;
    protected abstract resetReviewRange(): void;
    abstract clearLineSelection(): void;

    openPaths: string[] = [];

    get openTabs(): any[] {
        const paths = this.openPaths.filter(path => this.sections.some(section => section?.path === path));
        if (this.activePath && !paths.includes(this.activePath)) {
            paths.push(this.activePath);
        }
        return paths
            .map(path => this.sections.find(section => section?.path === path))
            .filter(Boolean);
    }

    fileLabel(path: string): string {
        return treeBasename(path);
    }

    select(path: string): void {
        const current = this.activePath;
        if (current && !this.openPaths.includes(current)) {
            this.openPaths = [...this.openPaths, current];
        }
        if (path && !this.openPaths.includes(path)) {
            this.openPaths = [...this.openPaths, path];
        }
        if (path === this.selectedPath) {
            return;
        }
        this.selectedPath = path;
        this.resetReviewRange();
        this.draft = '';
        this.draftTouched = false;
        this.clearLineSelection();
    }

    closeTab(path: string, event?: Event): void {
        event?.stopPropagation?.();
        const tabs = this.openTabs;
        const index = tabs.findIndex(tab => tab?.path === path);
        this.openPaths = this.openPaths.filter(item => item !== path);
        if (index < 0 || path !== this.activePath) {
            return;
        }
        const next = tabs[index + 1] || tabs[index - 1] || this.sections.find(section => section?.path !== path);
        if (next?.path) {
            const nextPath = String(next.path);
            if (!this.openPaths.includes(nextPath)) {
                this.openPaths = [...this.openPaths, nextPath];
            }
            this.selectedPath = nextPath;
            this.resetReviewRange();
            this.draft = '';
            this.draftTouched = false;
            this.clearLineSelection();
        }
    }

    previousFile(): void {
        this.cycleFile(-1);
    }

    nextFile(): void {
        this.cycleFile(1);
    }

    protected cycleFile(delta: number): void {
        const files = this.filteredSections;
        if (files.length < 2) {
            return;
        }
        const current = this.activeFileIndex;
        const next = current >= 0
            ? (current + delta + files.length) % files.length
            : (delta > 0 ? 0 : files.length - 1);
        this.select(String(files[next]?.path || ''));
    }
}
