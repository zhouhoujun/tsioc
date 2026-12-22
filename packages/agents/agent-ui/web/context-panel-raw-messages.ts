import { AfterViewInit, Attribute, Component, ElementRef, ViewChild, unwrapReactive } from '@tsdi/components';
import {
    formatAgentWebRawMessageJson,
    type AgentWebContextRawViewRow
} from './context-panel-messages';

export interface AgentWebContextRawFocusRequest {
    key: string;
    seq: number;
}

/**
 * Collapsible raw-message list for the Context workbench view.
 *
 * The parent owns projection/selection and pushes a focus request; this
 * component owns expand state and scrolls the requested row into view.
 */
@Component({
    selector: 'agent-web-context-raw-messages',
    template: `
    <div class="agent-web-context-section agent-web-context-raw-messages" data-context-raw-messages="true" v-if="rows.length">
        <div class="agent-web-context-section-head">
            <h3 class="agent-web-context-section-title">{{title}}</h3>
            <span class="agent-web-context-section-total">{{rows.length}}</span>
        </div>
        <div class="agent-web-context-raw-list" #list>
            <div [class]="focusKey === row.key ? 'agent-web-context-raw-message is-focused' : 'agent-web-context-raw-message'"
                v-for="row in rows" trackBy="key" [attr.data-context-raw-message]="row.kind" [attr.data-context-raw-key]="row.key">
                <button type="button" class="agent-web-context-raw-row" [attr.aria-expanded]="isExpanded(row.key)" @click="toggle(row.key)">
                    <span class="agent-web-context-raw-kind">{{row.kind}}</span>
                    <span class="agent-web-context-raw-id" v-if="row.id">• {{row.id}}</span>
                    <span class="agent-web-context-raw-time">{{row.timeLabel}}</span>
                    <span class="agent-web-context-raw-chevron" aria-hidden="true">{{isExpanded(row.key) ? '▾' : '▸'}}</span>
                </button>
                <pre class="agent-web-context-raw-message-body" v-if="isExpanded(row.key)">{{json(row)}}</pre>
            </div>
        </div>
    </div>
    `
})
export class AgentWebContextRawMessagesComponent implements AfterViewInit {
    @Attribute() rows: AgentWebContextRawViewRow[] = [];
    @Attribute() title = 'Raw messages';
    @ViewChild('list', ElementRef) private list?: ElementRef;

    expanded: Record<string, boolean> = {};
    focusKey = '';
    private focusSeq = 0;

    @Attribute()
    set focus(value: AgentWebContextRawFocusRequest | null) {
        if (!value?.key || value.seq === this.focusSeq) {
            return;
        }
        this.focusSeq = value.seq;
        this.focusKey = value.key;
        this.expanded = { ...this.expanded, [value.key]: true };
        this.scheduleScroll(value.key);
    }
    get focus(): AgentWebContextRawFocusRequest | null {
        return this.focusKey ? { key: this.focusKey, seq: this.focusSeq } : null;
    }

    onAfterViewInit(): void {
        if (this.focusKey) {
            this.scheduleScroll(this.focusKey);
        }
    }

    isExpanded(key: string): boolean {
        return this.expanded[key] === true;
    }

    toggle(key: string): void {
        this.expanded = { ...this.expanded, [key]: !this.expanded[key] };
    }

    json(row: AgentWebContextRawViewRow): string {
        return formatAgentWebRawMessageJson(row.message);
    }

    protected resolveList(): HTMLElement | undefined {
        const ref = unwrapReactive(this.list) as { nativeElement?: HTMLElement } | undefined;
        const element = ref?.nativeElement;
        return element ? unwrapReactive(element) as HTMLElement : undefined;
    }

    protected scheduleScroll(key: string): void {
        const scroll = (): boolean => {
            const list = this.resolveList();
            if (!list || typeof list.children?.length !== 'number') {
                return false;
            }
            for (let index = 0; index < list.children.length; index += 1) {
                const row = list.children[index] as HTMLElement;
                if (row.getAttribute('data-context-raw-key') === key) {
                    row.scrollIntoView?.({ block: 'nearest' });
                    return true;
                }
            }
            return false;
        };
        Promise.resolve().then(() => {
            if (scroll()) {
                return;
            }
            const raf = (globalThis as { requestAnimationFrame?: (cb: () => void) => unknown }).requestAnimationFrame;
            if (typeof raf === 'function') {
                raf(() => { scroll(); });
            }
        });
    }
}
