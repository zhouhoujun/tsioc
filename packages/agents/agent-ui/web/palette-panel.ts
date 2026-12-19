import { Attribute, Component, EventEmitter } from '@tsdi/components';
import { IconDirective } from '@tsdi/components/ui/icon';
import type { AgentWebPaletteItem } from './palette';

/**
 * Global command palette dialog.
 *
 * Rendering lives here so the shell only owns state and navigation; the dialog
 * emits query/navigate/submit/choose intents instead of mutating shell state.
 */
@Component({
    selector: 'agent-web-palette-panel',
    imports: [IconDirective],
    template: `
    <div class="agent-web-palette-backdrop" v-if="open" @click="backdrop($event)">
        <div class="agent-web-palette" role="dialog" aria-modal="true" [attr.aria-label]="ariaLabel">
            <div class="agent-web-palette-head">
                <input class="agent-web-palette-input" type="text" autocomplete="off" spellcheck="false"
                    [value]="query" [attr.placeholder]="placeholder" [attr.aria-label]="ariaLabel"
                    @input="emitQuery($event)" @keydown="onKeydown($event)" />
                <button type="button" class="agent-web-palette-close" [attr.aria-label]="closeLabel" @click="requestClose"><icon name="close" size="sm" aria-hidden="true"></icon></button>
            </div>
            <div class="agent-web-palette-list" v-if="items.length">
                <button type="button" class="agent-web-palette-item" v-for="(item, index) in items" trackBy="id"
                    [class]="index === activeIndex ? 'is-active' : ''" @click="choose(item)" @mousemove="hover(index)">
                    <span class="agent-web-palette-kind">{{kindText(item)}}</span>
                    <span class="agent-web-palette-label">{{item.label}}</span>
                    <span class="agent-web-palette-detail" v-if="item.detail">{{item.detail}}</span>
                </button>
            </div>
            <div class="agent-web-palette-empty" v-else>{{noResults}}</div>
        </div>
    </div>
    `
})
export class AgentWebPalettePanelComponent {
    @Attribute() open = false;
    @Attribute() query = '';
    @Attribute() items: AgentWebPaletteItem[] = [];
    @Attribute() activeIndex = 0;
    @Attribute() ariaLabel = '';
    @Attribute() placeholder = '';
    @Attribute() closeLabel = '';
    @Attribute() noResults = '';
    @Attribute() sessionsLabel = '';
    @Attribute() messagesLabel = '';
    @Attribute() filesLabel = '';
    @Attribute() symbolsLabel = '';
    @Attribute() contentLabel = '';
    @Attribute() commandsLabel = '';
    @Attribute() queryAction = new EventEmitter<string>();
    @Attribute() navigateAction = new EventEmitter<number>();
    @Attribute() submitAction = new EventEmitter<void>();
    @Attribute() chooseAction = new EventEmitter<AgentWebPaletteItem>();
    @Attribute() hoverAction = new EventEmitter<number>();
    @Attribute() closeAction = new EventEmitter<void>();

    kindText(item: AgentWebPaletteItem): string {
        if (item.kind === 'session') return this.sessionsLabel;
        if (item.kind === 'message') return this.messagesLabel;
        if (item.kind === 'file') return this.filesLabel;
        if (item.kind === 'symbol') return this.symbolsLabel;
        if (item.kind === 'content') return this.contentLabel;
        return this.commandsLabel;
    }

    emitQuery(event: Event): void {
        this.queryAction.emit(String((event.target as HTMLInputElement | null)?.value || ''));
    }

    onKeydown(event: KeyboardEvent): void {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            this.navigateAction.emit(1);
            return;
        }
        if (event.key === 'ArrowUp') {
            event.preventDefault();
            this.navigateAction.emit(-1);
            return;
        }
        if (event.key === 'Enter') {
            event.preventDefault();
            this.submitAction.emit();
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            this.requestClose();
        }
    }

    choose(item: AgentWebPaletteItem): void {
        this.chooseAction.emit(item);
    }

    hover(index: number): void {
        this.hoverAction.emit(index);
    }

    backdrop(event: Event): void {
        if (event?.target === event?.currentTarget) {
            this.requestClose();
        }
    }

    requestClose(): void {
        this.closeAction.emit();
    }
}
