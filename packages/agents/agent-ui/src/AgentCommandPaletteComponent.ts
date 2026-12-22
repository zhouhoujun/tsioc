import { Attribute, Component, ElementRef, EventEmitter, NoReactive, OnDestroy, ViewChild, unwrapReactive } from '@tsdi/components';
import { IconDirective } from '@tsdi/components/ui/icon';
import type {
    AgentCommandPaletteAdapter,
    AgentPaletteContentMatch,
    AgentPaletteSearchMatch,
    AgentPaletteSession,
    AgentPaletteSymbol
} from './AgentCommandPaletteAdapter';
import {
    buildAgentWebPalette,
    buildAgentWebPaletteCommands,
    clampAgentWebPaletteIndex,
    type AgentWebPaletteItem
} from './AgentCommandPaletteModel';

const PALETTE_TEXT: Record<string, string> = {
    searchAll: 'Search all', searchAllPlaceholder: 'Search sessions, messages, files, commands…', closeTab: 'Close',
    noSearchResults: 'No results', paletteSessions: 'Session', paletteMessages: 'Message', paletteFiles: 'File',
    paletteSymbols: 'Symbol', paletteContent: 'Content', paletteCommands: 'Command', newSession: 'New session',
    home: 'Home', automations: 'Automations', jumpToMessage: 'Jump to message', previousMessage: 'Previous message',
    nextMessage: 'Next message', settings: 'Settings', teams: 'Teams', review: 'Review', diff: 'Diff', share: 'Share',
    copySessionIdCommand: 'Copy Session ID', copyProjectIdCommand: 'Copy Project ID', help: 'Help',
    openSessionForCommand: 'Open a session to run this command.'
};

/**
 * Shared global command palette (Ctrl/Cmd+K).
 *
 * Owns open/close, debounced search, ranking and keyboard navigation; platform
 * hosts supply an `AgentCommandPaletteAdapter` for data and actions.
 */
@Component({
    selector: 'agent-command-palette',
    imports: [IconDirective],
    template: `
    <div class="agent-web-palette-backdrop" v-if="open" @click="backdrop($event)">
        <div class="agent-web-palette" role="dialog" aria-modal="true" [attr.aria-label]="text('searchAll')">
            <div class="agent-web-palette-head">
                <input class="agent-web-palette-input" #input type="text" autocomplete="off" spellcheck="false"
                    [value]="query" [attr.placeholder]="text('searchAllPlaceholder')" [attr.aria-label]="text('searchAll')"
                    @input="queryChanged($event)" @keydown="onKeydown($event)" />
                <button type="button" class="agent-web-palette-close" [attr.aria-label]="text('closeTab')" @click="requestClose"><icon name="close" size="sm" aria-hidden="true"></icon></button>
            </div>
            <div class="agent-web-palette-list" v-if="items.length">
                <button type="button" class="agent-web-palette-item" v-for="(item, index) in items" trackBy="id"
                    [class]="index === activeIndex ? 'is-active' : ''" @click="choose(item)" @mousemove="hover(index)">
                    <span class="agent-web-palette-kind">{{kindText(item)}}</span>
                    <span class="agent-web-palette-label">{{item.label}}</span>
                    <span class="agent-web-palette-detail" v-if="item.detail">{{item.detail}}</span>
                </button>
            </div>
            <div class="agent-web-palette-empty" v-else>{{text('noSearchResults')}}</div>
        </div>
    </div>
    `
})
export class AgentCommandPaletteComponent implements OnDestroy {
    @Attribute() labels: Record<string, string> = {};
    @Attribute() adapter!: AgentCommandPaletteAdapter;
    @Attribute() seedQuery = '';
    @Attribute() closeAction = new EventEmitter<void>();
    @ViewChild('input', ElementRef) @NoReactive() private inputRef?: ElementRef;

    private openState = false;
    query = '';
    activeIndex = 0;
    items: AgentWebPaletteItem[] = [];
    private catalogSessions: AgentPaletteSession[] = [];
    private matches: AgentPaletteSearchMatch[] = [];
    private files: string[] = [];
    private content: AgentPaletteContentMatch[] = [];
    private symbols: AgentPaletteSymbol[] = [];
    private searchTimer?: any;
    private searchController?: AbortController;
    private sessionsGeneration = 0;

    @Attribute()
    get open(): boolean {
        return this.openState;
    }

    set open(value: boolean) {
        const next = !!value;
        if (next === this.openState) {
            return;
        }
        this.openState = next;
        if (next) {
            this.openWithQuery(this.seedQuery || '');
        } else {
            this.reset();
        }
    }

    text(key: string, params?: Record<string, unknown>): string {
        let value = this.labels[key] || PALETTE_TEXT[key] || key;
        for (const [name, replacement] of Object.entries(params || {})) {
            value = value.replace(new RegExp(`\\{${name}\\}`, 'g'), String(replacement));
        }
        return value;
    }

    onDestroy(): void {
        this.cancelSearch();
    }

    openWithQuery(query = ''): void {
        this.openState = true;
        this.query = String(query || '');
        this.activeIndex = 0;
        this.rebuild();
        void this.loadSessions();
        this.focusInput();
    }

    async refreshSessions(): Promise<void> {
        await this.loadSessions();
    }

    async loadSessions(): Promise<void> {
        const generation = ++this.sessionsGeneration;
        try {
            const sessions = await this.adapter.listSessions();
            if (!this.openState || generation !== this.sessionsGeneration) {
                return;
            }
            this.catalogSessions = sessions || [];
        } catch {
            // Keep the existing palette catalog on transient failures.
        }
        if (this.openState && generation === this.sessionsGeneration) {
            this.rebuild();
        }
    }

    queryChanged(event: Event): void {
        const value = String((event.target as HTMLInputElement | null)?.value ?? '');
        this.query = value;
        this.activeIndex = 0;
        this.rebuild();
        this.scheduleSearch();
    }

    onKeydown(event: KeyboardEvent): void {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            this.move(1);
            return;
        }
        if (event.key === 'ArrowUp') {
            event.preventDefault();
            this.move(-1);
            return;
        }
        if (event.key === 'Enter') {
            event.preventDefault();
            const item = this.items[this.activeIndex];
            if (item) this.choose(item);
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            this.requestClose();
        }
    }

    backdrop(event: Event): void {
        if (event?.target === event?.currentTarget) {
            this.requestClose();
        }
    }

    hover(index: number): void {
        this.activeIndex = clampAgentWebPaletteIndex(index, this.items.length);
    }

    requestClose(): void {
        this.openState = false;
        this.reset();
        this.closeAction.emit();
    }

    choose(item: AgentWebPaletteItem): void {
        this.requestClose();
        if (item.url) {
            this.adapter.openUrl(item.url);
            return;
        }
        if (item.command) {
            void this.adapter.runCommand(item.command);
            return;
        }
        if (item.file) {
            if (!this.adapter.hasSessionRoute()) {
                this.showToast(this.text('openSessionForCommand'));
                return;
            }
            this.adapter.openFile(item.file, item.line);
            return;
        }
        switch (item.id) {
            case 'command:new': void this.adapter.createSession(); return;
            case 'command:home': this.adapter.goHome(); return;
            case 'command:automations': this.adapter.openUrl('/automations'); return;
            case 'command:settings': this.adapter.openUrl('/settings'); return;
            case 'command:teams': this.adapter.openUrl('/teams'); return;
            case 'command:previous-message': this.adapter.navigateMessage?.(-1); return;
            case 'command:next-message': this.adapter.navigateMessage?.(1); return;
            case 'command:copy-session-id':
            case 'command:copy-project-id': {
                const kind = item.id === 'command:copy-session-id' ? 'session-id' : 'project-id';
                if (!this.adapter.copySessionValue?.(kind)) {
                    this.showToast(this.text('openSessionForCommand'));
                }
                return;
            }
            default: return;
        }
    }

    kindText(item: AgentWebPaletteItem): string {
        if (item.kind === 'session') return this.text('paletteSessions');
        if (item.kind === 'message') return this.text('paletteMessages');
        if (item.kind === 'file') return this.text('paletteFiles');
        if (item.kind === 'symbol') return this.text('paletteSymbols');
        if (item.kind === 'content') return this.text('paletteContent');
        return this.text('paletteCommands');
    }

    private move(delta: number): void {
        if (!this.items.length) {
            this.activeIndex = 0;
            return;
        }
        const next = this.activeIndex + delta;
        this.activeIndex = (next + this.items.length) % this.items.length;
    }

    private rebuild(): void {
        this.items = buildAgentWebPalette({
            query: this.query,
            sessions: this.catalogSessions as any,
            matches: this.matches as any,
            files: this.files,
            content: this.content as any,
            symbols: this.symbols as any,
            commands: buildAgentWebPaletteCommands(key => this.text(key)),
            untitledTitle: this.text('newSession'),
            route: (projectId, sessionId) => this.adapter.route(projectId, sessionId),
            limit: 14
        });
        this.activeIndex = clampAgentWebPaletteIndex(this.activeIndex, this.items.length);
    }

    private scheduleSearch(): void {
        this.cancelSearch();
        const query = this.query.trim();
        if (query.length < 2 || query.startsWith('/')) {
            this.matches = [];
            this.files = [];
            this.content = [];
            this.symbols = [];
            this.rebuild();
            return;
        }
        const controller = new AbortController();
        this.searchController = controller;
        this.searchTimer = setTimeout(() => {
            const options = { signal: controller.signal };
            void Promise.all([
                Promise.resolve(this.adapter.searchSessions(query, options)).catch(() => []),
                Promise.resolve(this.adapter.searchFiles(query, 20, options)).catch(() => []),
                Promise.resolve(this.adapter.searchContent(query, 12, options)).catch(() => []),
                Promise.resolve(this.adapter.searchSymbols(query, 12, options)).catch(() => [])
            ]).then(([matches, files, content, symbols]) => {
                if (controller.signal.aborted || !this.openState) {
                    return;
                }
                this.matches = matches || [];
                this.files = files || [];
                this.content = content || [];
                this.symbols = symbols || [];
                this.rebuild();
            });
        }, 180);
    }

    private cancelSearch(): void {
        if (this.searchTimer !== undefined) {
            clearTimeout(this.searchTimer);
            this.searchTimer = undefined;
        }
        this.searchController?.abort();
        this.searchController = undefined;
    }

    private reset(): void {
        this.cancelSearch();
        this.query = '';
        this.activeIndex = 0;
        this.matches = [];
        this.files = [];
        this.content = [];
        this.symbols = [];
        this.items = [];
        this.sessionsGeneration += 1;
    }

    private focusInput(): void {
        const focus = (): void => {
            const ref = unwrapReactive(this.inputRef) as { nativeElement?: { focus?: () => void } } | undefined;
            ref?.nativeElement?.focus?.();
        };
        focus();
        Promise.resolve().then(focus);
    }

    private showToast(message: string): void {
        this.adapter.showToast?.(message);
    }
}
