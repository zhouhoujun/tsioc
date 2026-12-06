import { Attribute, Component, EventEmitter, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { DialogComponent } from '@tsdi/components/common/dialog';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../web-console/web-config';
import { AgentWebWorkspaceService, type AgentWebWorkspaceDirectory } from '../web-console/workspace-service';
import { createAgentWebTranslator, type AgentWebTranslator } from './web-i18n';

interface PickerCrumb {
    label: string;
    path: string;
}

/**
 * OpenCode-style directory picker for the browser Home route.
 *
 * The gateway only lets the Web console read inside configured workspace
 * roots, so the picker browses each allowed root (recent roots stay one click
 * away), walks into subdirectories and opens the current folder as a project.
 * Adding/removing roots keeps the existing `workspace.root.*` RPC contract.
 */
@Component({
    selector: 'agent-web-directory-picker',
    imports: [DialogComponent],
    template: `
    <dialog-panel className="agent-web-picker agent-web-dialog" overlayOpen="true"
        :title="webText('addProject')" :closeTitle="webText('helpClose')"
        :maxHeight="'72vh'" @closeAction="requestClose">
        <div class="agent-web-picker-body">
            <div class="agent-web-picker-search">
                <input class="agent-web-picker-input" type="text" autocomplete="off" spellcheck="false"
                    role="combobox" aria-autocomplete="list" [attr.aria-expanded]="true"
                    [value]="query" [attr.aria-label]="webText('folderSearchPlaceholder')"
                    [placeholder]="webText('folderSearchPlaceholder')"
                    @input="searchChanged($event)" @keydown="searchKeydown($event)" />
            </div>
            <div class="agent-web-picker-roots" v-if="roots.length" role="group"
                [attr.aria-label]="webText('recentWorkspaces')">
                <span class="agent-web-picker-section">{{webText('recentWorkspaces')}}</span>
                <button type="button" v-for="root in roots" trackBy="root"
                    [class]="root === activeRoot ? 'agent-web-picker-root is-active' : 'agent-web-picker-root'"
                    [attr.title]="root" [attr.aria-pressed]="root === activeRoot"
                    @click="selectRoot(root)">{{rootLabel(root)}}</button>
            </div>
            <nav class="agent-web-picker-breadcrumbs" [attr.aria-label]="webText('recentWorkspaces')">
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
                    <span class="agent-web-picker-glyph" aria-hidden="true">▸</span>
                    <span class="agent-web-picker-name">{{entry.name}}</span>
                </button>
                <label class="agent-web-picker-note" v-if="loading">{{webText('loading')}}</label>
                <label class="agent-web-picker-note" v-else-if="!filteredEntries.length">{{webText('noSubfolders')}}</label>
            </div>
            <div class="agent-web-picker-add">
                <input class="agent-web-manage-input" type="text" autocomplete="off" spellcheck="false"
                    [value]="rootInput" [placeholder]="webText('workspacePathPlaceholder')"
                    @input="rootInputChanged($event)" @keydown="rootKeydown($event)" />
                <button type="button" class="agent-web-picker-action" [disabled]="busy" @click="addRoot">{{webText('addWorkspace')}}</button>
                <button type="button" class="agent-web-picker-action is-danger" v-if="canRemoveActiveRoot"
                    [disabled]="busy" @click="removeActiveRoot">{{webText('removeWorkspace')}}</button>
            </div>
            <label class="agent-web-error" v-if="error">{{error}}</label>
        </div>
        <div class="agent-web-picker-footer">
            <button type="button" class="agent-web-picker-action" @click="requestClose">{{webText('cancel')}}</button>
            <button type="button" class="agent-web-picker-action is-primary" [disabled]="busy || !activeRoot"
                @click="chooseCurrent">{{webText('selectFolder')}}</button>
        </div>
    </dialog-panel>
    `
})
export class AgentWebDirectoryPickerComponent implements OnInit {
    roots: string[] = [];
    activeRoot = '';
    path = '';
    entries: AgentWebWorkspaceDirectory[] = [];
    query = '';
    activeIndex = 0;
    loading = false;
    busy = false;
    error = '';
    rootInput = '';

    @Attribute() selectAction = new EventEmitter<string>();
    @Attribute() closeAction = new EventEmitter<void>();

    readonly webTranslator: AgentWebTranslator;
    private loadSeq = 0;

    constructor(
        private readonly workspaceService: AgentWebWorkspaceService,
        @Inject(AGENT_WEB_CONFIG) config: AgentWebConfig
    ) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
    }

    webText(key: string): string {
        return this.webTranslator.text(key);
    }

    get filteredEntries(): AgentWebWorkspaceDirectory[] {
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
            this.roots = await this.workspaceService.roots();
            if (!this.roots.length) {
                this.activeRoot = '';
                this.entries = [];
                this.error = this.webText('noWorkspaces');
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
            const result = await this.workspaceService.browse(this.activeRoot, path);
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

    async enter(entry: AgentWebWorkspaceDirectory): Promise<void> {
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
            this.roots = await this.workspaceService.addRoot(value);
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
            this.roots = await this.workspaceService.removeRoot(this.activeRoot);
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
