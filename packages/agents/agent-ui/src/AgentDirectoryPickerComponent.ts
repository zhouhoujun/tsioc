import { Attribute, Component, EventEmitter, OnInit } from '@tsdi/components';
import { IconDirective } from '@tsdi/components/ui/icon';
import { Inject, Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { formatAgentUiLabel } from './agent-ui.i18n';
import {
    AGENT_DIRECTORY_BROWSER,
    AgentDirectoryBrowser,
    AgentDirectoryBrowseResult,
    AgentDirectoryEntry
} from './AgentDirectoryBrowser';

interface PickerCrumb {
    label: string;
    path: string;
}

/** English defaults for hosts that do not supply a translator or labels. */
const PICKER_TEXT: Record<string, string> = {
    folderSearchPlaceholder: 'Search folders',
    recentWorkspaces: 'Workspace roots',
    workspacePathPlaceholder: 'Absolute directory path',
    addWorkspace: 'Add',
    removeWorkspace: 'Remove',
    cancel: 'Cancel',
    selectFolder: 'Select folder',
    loading: 'Loading…',
    noSubfolders: 'No subfolders.',
    noWorkspaces: 'No workspace roots are configured. Start serve with --allow-workspace.'
};

/**
 * Renderer-neutral workspace directory picker.
 *
 * The host injects an `AgentDirectoryBrowser`; the component owns browsing,
 * path/crumb projection, search and selection state. Web Home and console TUI
 * surfaces reuse the same component and markup semantics.
 */
@Component({
    selector: 'agent-directory-picker',
    imports: [IconDirective],
    template: `
    <div class="agent-directory-picker-content agent-web-picker-content">
        <div class="agent-directory-picker-body agent-web-picker-body">
            <div class="agent-directory-picker-search agent-web-picker-search">
                <input class="agent-web-picker-input" type="text" autocomplete="off" spellcheck="false"
                    role="combobox" aria-autocomplete="list" [attr.aria-expanded]="true"
                    [value]="query" [attr.aria-label]="text('folderSearchPlaceholder')"
                    [placeholder]="text('folderSearchPlaceholder')"
                    @input="searchChanged($event)" @keydown="searchKeydown($event)" />
            </div>
            <div class="agent-web-picker-roots" v-if="roots.length" role="group"
                [attr.aria-label]="text('recentWorkspaces')">
                <span class="agent-web-picker-section">{{text('recentWorkspaces')}}</span>
                <button type="button" v-for="root in roots" trackBy="root"
                    [class]="root === activeRoot ? 'agent-web-picker-root is-active' : 'agent-web-picker-root'"
                    [attr.title]="root" [attr.aria-pressed]="root === activeRoot"
                    @click="selectRoot(root)">{{rootLabel(root)}}</button>
            </div>
            <nav class="agent-web-picker-breadcrumbs" [attr.aria-label]="text('recentWorkspaces')">
                <button type="button" v-for="(crumb, index) in crumbs" trackBy="path"
                    [class]="index === crumbs.length - 1 ? 'agent-web-picker-crumb is-current' : 'agent-web-picker-crumb'"
                    [attr.aria-current]="index === crumbs.length - 1 ? 'location' : null"
                    [attr.title]="crumb.path ? crumb.path : activeRoot"
                    @click="go(crumb.path)">{{crumb.label}}</button>
            </nav>
            <div class="agent-web-picker-list" role="listbox">
                <button type="button" v-for="(entry, index) in filteredEntries" trackBy="path" role="option"
                    [class]="index === activeIndex ? 'agent-web-picker-row is-active' : 'agent-web-picker-row'"
                    [attr.aria-selected]="index === activeIndex" @click="enter(entry)">
                    <span class="agent-web-picker-glyph" aria-hidden="true"><icon name="chevron-right" size="sm"></icon></span>
                    <span class="agent-web-picker-name">{{entry.name}}</span>
                </button>
                <label class="agent-web-picker-note" v-if="!filteredEntries.length">{{emptyLabel}}</label>
            </div>
            <div class="agent-web-picker-add">
                <input class="agent-web-manage-input" type="text" autocomplete="off" spellcheck="false"
                    [value]="rootInput" [placeholder]="text('workspacePathPlaceholder')"
                    @input="rootInputChanged($event)" @keydown="rootKeydown($event)" />
                <button type="button" class="agent-web-picker-action" [disabled]="busy" @click="addRoot">{{text('addWorkspace')}}</button>
                <button type="button" class="agent-web-picker-action is-danger" v-if="canRemoveActiveRoot"
                    [disabled]="busy" @click="removeActiveRoot">{{text('removeWorkspace')}}</button>
            </div>
            <label class="agent-web-error" v-if="error">{{error}}</label>
        </div>
        <div class="agent-web-picker-footer">
            <button type="button" class="agent-web-picker-action" @click="requestClose">{{text('cancel')}}</button>
            <button type="button" class="agent-web-picker-action is-primary" [disabled]="busy || !activeRoot"
                @click="chooseCurrent">{{text('selectFolder')}}</button>
        </div>
    </div>
    `
})
export class AgentDirectoryPickerComponent implements OnInit {
    roots: string[] = [];
    activeRoot = '';
    path = '';
    entries: AgentDirectoryEntry[] = [];
    query = '';
    activeIndex = 0;
    loading = false;
    busy = false;
    error = '';
    rootInput = '';

    @Attribute() selectAction = new EventEmitter<string>();
    @Attribute() closeAction = new EventEmitter<void>();
    /** Optional host-localized copy, matching the existing web picker keys. */
    @Attribute() labels: Record<string, string> = {};

    private loadSeq = 0;

    constructor(
        @Inject(AGENT_DIRECTORY_BROWSER) private readonly browser: AgentDirectoryBrowser,
        @Optional() private translator?: TranslatorService
    ) {
    }

    text(key: string): string {
        const fallback = PICKER_TEXT[key] || key;
        return this.labels[key] || formatAgentUiLabel(this.translator, `agent.web.${key}`, fallback);
    }

    get emptyLabel(): string {
        return this.loading ? this.text('loading') : this.text('noSubfolders');
    }

    get filteredEntries(): AgentDirectoryEntry[] {
        const query = this.query.trim().toLowerCase();
        return query ? this.entries.filter(entry => entry.name.toLowerCase().includes(query)) : this.entries;
    }

    get crumbs(): PickerCrumb[] {
        if (!this.activeRoot) {
            return [];
        }
        const crumbs: PickerCrumb[] = [{ label: this.rootLabel(this.activeRoot), path: '' }];
        const parts = this.path.split('/').filter(Boolean);
        parts.forEach((part, index) => {
            crumbs.push({ label: part, path: parts.slice(0, index + 1).join('/') });
        });
        return crumbs;
    }

    get canRemoveActiveRoot(): boolean {
        // The gateway keeps the launch workspace first and refuses to remove it.
        return this.roots.length > 1 && this.activeRoot !== this.roots[0];
    }

    rootLabel(root: string): string {
        const parts = String(root || '').split(/[\\/]+/).filter(Boolean);
        return parts[parts.length - 1] || String(root || '');
    }

    absolutePath(): string {
        const root = this.activeRoot.replace(/[\\/]+$/, '');
        return this.path ? `${root}/${this.path}` : root;
    }

    async onInit(): Promise<void> {
        await this.loadRoots();
    }

    async loadRoots(): Promise<void> {
        this.busy = true;
        this.error = '';
        try {
            this.roots = await this.browser.roots();
            if (!this.roots.length) {
                this.activeRoot = '';
                this.entries = [];
                this.error = this.text('noWorkspaces');
                return;
            }
            const next = this.roots.includes(this.activeRoot) ? this.activeRoot : this.roots[0];
            await this.selectRoot(next);
        } catch (error) {
            this.error = this.message(error);
        } finally {
            this.busy = false;
        }
    }

    async selectRoot(root: string): Promise<void> {
        this.activeRoot = root;
        this.path = '';
        this.query = '';
        this.activeIndex = 0;
        await this.load('');
    }

    async load(path: string): Promise<void> {
        if (!this.activeRoot) {
            return;
        }
        const seq = ++this.loadSeq;
        this.loading = true;
        this.error = '';
        try {
            const result: AgentDirectoryBrowseResult = await this.browser.browse(this.activeRoot, path);
            if (seq !== this.loadSeq) {
                return;
            }
            this.activeRoot = result.root || this.activeRoot;
            this.path = result.path || '';
            this.entries = result.entries;
            this.activeIndex = 0;
            this.query = '';
        } catch (error) {
            if (seq === this.loadSeq) {
                this.entries = [];
                this.error = this.message(error);
            }
        } finally {
            if (seq === this.loadSeq) {
                this.loading = false;
            }
        }
    }

    async go(path: string): Promise<void> {
        if (path === this.path) {
            return;
        }
        await this.load(path);
    }

    async goUp(): Promise<void> {
        if (!this.path) {
            return;
        }
        const parts = this.path.split('/').filter(Boolean);
        parts.pop();
        await this.load(parts.join('/'));
    }

    async enter(entry: AgentDirectoryEntry): Promise<void> {
        await this.load(entry.path);
    }

    searchChanged(event: Event): void {
        this.query = String((event.target as HTMLInputElement | null)?.value ?? '');
        this.activeIndex = 0;
    }

    searchKeydown(event: KeyboardEvent): void {
        const key = String(event?.key || '');
        if (key === 'ArrowDown') {
            event.preventDefault();
            this.moveActive(1);
        } else if (key === 'ArrowUp') {
            event.preventDefault();
            this.moveActive(-1);
        } else if (key === 'Enter') {
            event.preventDefault();
            const list = this.filteredEntries;
            if (this.query.trim() && list.length) {
                void this.enter(list[Math.min(this.activeIndex, list.length - 1)]);
            } else {
                this.chooseCurrent();
            }
        } else if (key === 'Backspace' && !this.query) {
            event.preventDefault();
            void this.goUp();
        } else if (key === 'Escape') {
            event.preventDefault();
            this.requestClose();
        }
    }

    rootInputChanged(event: Event): void {
        this.rootInput = String((event.target as HTMLInputElement | null)?.value ?? '');
        this.error = '';
    }

    rootKeydown(event: KeyboardEvent): void {
        if (event?.key === 'Enter') {
            event.preventDefault();
            void this.addRoot();
        }
    }

    async addRoot(): Promise<void> {
        const value = this.rootInput.trim();
        if (!value || this.busy) {
            return;
        }
        this.busy = true;
        this.error = '';
        try {
            this.roots = await this.browser.addRoot(value);
            this.rootInput = '';
            await this.selectRoot(this.roots[this.roots.length - 1] || this.roots[0]);
        } catch (error) {
            this.error = this.message(error);
        } finally {
            this.busy = false;
        }
    }

    async removeActiveRoot(): Promise<void> {
        if (this.busy || !this.canRemoveActiveRoot) {
            return;
        }
        this.busy = true;
        this.error = '';
        try {
            this.roots = await this.browser.removeRoot(this.activeRoot);
            await this.selectRoot(this.roots[0] || '');
        } catch (error) {
            this.error = this.message(error);
        } finally {
            this.busy = false;
        }
    }

    chooseCurrent(): void {
        if (this.busy || !this.activeRoot) {
            return;
        }
        this.selectAction.emit(this.absolutePath());
    }

    requestClose(): void {
        this.closeAction.emit();
    }

    private moveActive(delta: number): void {
        const size = this.filteredEntries.length;
        if (!size) {
            return;
        }
        this.activeIndex = (this.activeIndex + delta + size) % size;
    }

    private message(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }
}
