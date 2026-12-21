import { Component, Attribute, Computed } from '@tsdi/components';
import { IconDirective } from '@tsdi/components/ui/icon';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import type { AgentMessage } from '@tsdi/agent';
import type { AgentConsoleMessageImage, AgentConsoleRenderedMessageItem, AgentConsoleRenderedLine } from './AgentConsoleMessageRenderers';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';
import { formatAgentUiLabel } from './agent-ui.i18n';
import { getDisplayWidth, sliceByDisplayWidth } from './AgentConsoleTextWidth';
import { styleTextToObject } from './AgentConsoleTheme';
import { INLINE_DIFF_PREVIEW_ROWS } from './AgentConsoleInlineDiff';

const ITEM_TEMPLATE = `
    <div class="message-block-spacing" v-if="spacerBefore">​</div>
    <div class="{{blockClass}}" data-message-id="{{item.messageId}}" data-template-kind="{{templateKind}}" data-semantic-kind="{{semanticKind}}" data-status="{{item.statusKind}}" data-selected="{{item.selected}}" data-turn-index="{{item.turnIndex}}" data-turn-start="{{item.turnStart}}" data-turn-duration="{{item.turnDurationMs}}">
        <div class="message-actions" v-if="webHost && messageActionTarget">
            <button type="button" class="message-action" [attr.title]="copyLabel" [attr.aria-label]="copyLabel" @click="copyMessage($event)"><icon name="copy" size="sm" aria-hidden="true"></icon></button>
            <button type="button" class="message-action" [attr.title]="quoteLabel" [attr.aria-label]="quoteLabel" @click="quoteMessage($event)"><icon name="speech-bubble" size="sm" aria-hidden="true"></icon></button>
            <button type="button" class="message-action" v-if="canEditMessage" [attr.title]="editLabel" [attr.aria-label]="editLabel" @click="editMessage($event)"><icon name="rename" size="sm" aria-hidden="true"></icon></button>
            <button type="button" class="message-action" v-if="canRetryMessage" [attr.title]="retryLabel" [attr.aria-label]="retryLabel" @click="retryMessage($event)"><icon name="refresh" size="sm" aria-hidden="true"></icon></button>
            <button type="button" class="message-action" v-if="canForkMessage" [attr.title]="forkLabel" [attr.aria-label]="forkLabel" @click="forkMessage($event)"><icon name="git-branch" size="sm" aria-hidden="true"></icon></button>
            <button type="button" class="message-action" v-if="canUndoMessage" [attr.title]="undoLabel" [attr.aria-label]="undoLabel" @click="undoMessage($event)"><icon name="undo" size="sm" aria-hidden="true"></icon></button>
        </div>
        <div class="message-line-wrap" v-for="line in lines">
            <label class="message-line" v-if="line.toggleMode" data-tone="{{line.tone}}" aria-label="{{line.ariaLabel}}" continuationIndent="{{line.continuationIndent}}" data-blank="{{line.blank}}" data-hover="fade" @click="openLineDetail(line)">
                <span class="message-status">{{line.status}}</span>
                <span class="message-role" v-if="line.role">{{line.role}}</span>
                <span class="message-meta" v-if="line.meta">{{line.meta}}</span>
                <span class="message-prefix" v-if="line.prefix">{{line.prefix}}</span>
                <span class="message-body"><agent-console-routed-tokens :tokens="line.tokens"></agent-console-routed-tokens></span>
            </label>
            <label class="message-line" v-else data-tone="{{line.tone}}" aria-label="{{line.ariaLabel}}" continuationIndent="{{line.continuationIndent}}" data-blank="{{line.blank}}" data-hover="none" @click="openLineDetail(line)">
                <span class="message-status">{{line.status}}</span>
                <span class="message-role" v-if="line.role">{{line.role}}</span>
                <span class="message-meta" v-if="line.meta">{{line.meta}}</span>
                <span class="message-prefix" v-if="line.prefix">{{line.prefix}}</span>
                <span class="message-body"><agent-console-routed-tokens :tokens="line.tokens"></agent-console-routed-tokens></span>
            </label>
        </div>
        <div class="message-inline-diff" v-show="hasDiff">
            <button v-if="canToggleDiff" type="button" class="message-diff-toggle" aria-expanded="{{diffExpanded}}" @click="toggleDiff">{{diffToggleLabel}}</button>
            <label class="message-diff-line" v-for="row in visibleDiffLines"><agent-console-routed-tokens :tokens="row.tokens"></agent-console-routed-tokens></label>
        </div>
        <span class="message-images" v-if="images.length">
            <img class="message-image" v-for="image in images" :src="image.url" :alt="image.name || ''" :title="image.name || ''" loading="lazy" data-image="true" @click="openImage(image)" />
        </span>
    </div>
`;

const MARKDOWN_TEMPLATE = `
    <div class="message-block-spacing" v-if="spacerBefore">​</div>
    <div class="{{markdownClass}}" data-message-id="{{item.messageId}}" data-template-kind="{{templateKind}}" data-semantic-kind="{{semanticKind}}" data-status="{{item.statusKind}}" data-selected="{{item.selected}}" data-turn-index="{{item.turnIndex}}" data-turn-start="{{item.turnStart}}" data-turn-duration="{{item.turnDurationMs}}">
        <div class="message-actions" v-if="webHost && messageActionTarget">
            <button type="button" class="message-action" [attr.title]="copyLabel" [attr.aria-label]="copyLabel" @click="copyMessage($event)"><icon name="copy" size="sm" aria-hidden="true"></icon></button>
            <button type="button" class="message-action" [attr.title]="quoteLabel" [attr.aria-label]="quoteLabel" @click="quoteMessage($event)"><icon name="speech-bubble" size="sm" aria-hidden="true"></icon></button>
            <button type="button" class="message-action" v-if="canEditMessage" [attr.title]="editLabel" [attr.aria-label]="editLabel" @click="editMessage($event)"><icon name="rename" size="sm" aria-hidden="true"></icon></button>
            <button type="button" class="message-action" v-if="canRetryMessage" [attr.title]="retryLabel" [attr.aria-label]="retryLabel" @click="retryMessage($event)"><icon name="refresh" size="sm" aria-hidden="true"></icon></button>
            <button type="button" class="message-action" v-if="canForkMessage" [attr.title]="forkLabel" [attr.aria-label]="forkLabel" @click="forkMessage($event)"><icon name="git-branch" size="sm" aria-hidden="true"></icon></button>
            <button type="button" class="message-action" v-if="canUndoMessage" [attr.title]="undoLabel" [attr.aria-label]="undoLabel" @click="undoMessage($event)"><icon name="undo" size="sm" aria-hidden="true"></icon></button>
        </div>
        <label class="message-line markdown-line" v-for="line in lines" data-tone="{{line.tone}}" aria-label="{{line.ariaLabel}}" continuationIndent="{{line.continuationIndent}}" data-blank="{{line.blank}}" data-code="{{line.code}}" data-table="{{line.table}}" data-heading-level="{{line.headingLevel}}" data-rule="{{line.rule}}" data-list-kind="{{line.listKind}}" data-list-depth="{{line.listDepth}}" data-list-marker="{{line.listMarker}}">
            <span class="message-status">{{line.status}}</span>
            <span class="message-role" v-if="line.role">{{line.role}}</span>
            <span class="message-meta" v-if="line.meta">{{line.meta}}</span>
            <span class="message-prefix" v-if="line.prefix">{{line.prefix}}</span>
            <span class="message-body"><agent-console-routed-tokens :tokens="line.tokens"></agent-console-routed-tokens></span>
        </label>
    </div>
`;

@Component({
    selector: 'agent-console-routed-tokens',
    template: `
        <span class="message-content">
            <span class="{{token.className}}" v-for="token in renderedTokens">{{token.text}}</span>
        </span>
    `
})
export class AgentConsoleRoutedTokensComponent {
    @Attribute() tokens: AgentConsoleRenderedLine['tokens'] = [];

    /**
     * Visible token views. The template renders `class="{{token.className}}"`
     * (a simple path): a partially interpolated class such as
     * `tone-{{token.tone}}` keeps a dangling `tone-` prefix when the token has
     * no tone, so the whole class list is resolved here instead. The framework
     * caches the derived list and invalidates it when `tokens` changes.
     */
    @Computed()
    get renderedTokens(): Array<{ text: string; className: string }> {
        const tokens = Array.isArray(this.tokens)
            ? this.tokens as unknown as Array<{ text?: string; tone?: string; image?: { src?: string } }>
            : [];
        return tokens.map(token => ({
            // The terminal cannot paint bitmaps; keep the previous readable
            // `alt (src)` form. The browser token surface renders the image.
            text: token?.image?.src ? `${String(token?.text ?? '')} (${token.image.src})` : String(token?.text ?? ''),
            className: token?.tone ? `message-token tone-${token.tone}` : 'message-token'
        }));
    }
}

@Component({
    selector: 'agent-console-routed-line',
    imports: [AgentConsoleRoutedTokensComponent, IconDirective],
    template: `
        <label class="message-line" data-tone="{{line.tone}}" aria-label="{{ariaLabel}}" data-hover="{{line.toggleMode ? 'fade' : 'none'}}" @click="toggleMessageDetail()">
            <span class="message-status">{{status}}</span>
            <span class="message-role" v-if="role">{{role}}</span>
            <span class="message-meta" v-if="meta">{{meta}}</span>
            <span class="message-prefix" v-if="prefix">{{prefix}}</span>
            <span class="message-body">
                <agent-console-routed-tokens :tokens="tokens"></agent-console-routed-tokens>
            </span>
        </label>
    `
})
export class AgentConsoleRoutedLineComponent {
    @Attribute() line?: AgentConsoleRenderedLine;
    @Attribute() state!: AgentConsoleSessionState;

    get lineStyle() { return this.line?.itemStyle || {}; }
    get ariaLabel() { return this.line?.ariaLabel || ''; }
    get status() { return this.line?.status || ''; }
    get statusStyle() { return this.line?.statusStyle || {}; }
    get role() { return this.line?.role || ''; }
    get roleStyle() { return this.line?.roleStyle || {}; }
    get meta() { return this.line?.meta || ''; }
    get metaStyle() { return this.line?.metaStyle || {}; }
    get prefix() { return this.line?.prefix || ''; }
    get prefixStyle() { return this.line?.prefixStyle || {}; }
    get contentStyle() { return this.line?.lineStyle || {}; }
    get content() { return this.line?.content || ''; }
    get toggleContent() { return this.line?.toggleContent || ''; }
    get tokens() { return this.line?.tokens || []; }

    toggleMessageDetail(): void {
        const messageId = String(this.line?.messageId || '').trim();
        if (!messageId || !this.line?.toggleMode) return;
        this.state.setSelectedMessageId(messageId);
        if (this.line.toggleMode === 'detail') {
            if (this.state.messageDetailOpen) {
                this.state.closeMessageDetail();
            }
            return;
        }
        this.state.toggleMessageExpanded(messageId);
    }
}

export abstract class AgentConsoleMessageTemplateBase {
    @Attribute() item?: AgentConsoleRenderedMessageItem;
    @Attribute() state!: AgentConsoleSessionState;

    constructor(@Optional() protected translator?: TranslatorService) {}

    get lines(): AgentConsoleRenderedLine[] {
        return this.item?.lines || [];
    }

    get diffExpanded(): boolean { return !!this.item?.messageId && this.state.isMessageExpanded(this.item.messageId); }
    get hasDiff(): boolean { return !!this.item?.diffLines?.length; }
    get canToggleDiff(): boolean { return (this.item?.diffLines?.length || 0) > INLINE_DIFF_PREVIEW_ROWS; }
    get visibleDiffLines(): AgentConsoleRenderedLine[] {
        const lines = this.item?.diffLines || [];
        return this.diffExpanded ? lines : lines.slice(0, INLINE_DIFF_PREVIEW_ROWS);
    }
    get diffToggleLabel(): string {
        return this.diffExpanded
            ? formatAgentUiLabel(this.translator, 'agent.web.collapseDiff', 'Collapse diff')
            : formatAgentUiLabel(this.translator, 'agent.web.expandDiff', 'Expand diff');
    }
    toggleDiff(): void {
        const id = this.item?.messageId;
        if (!id) return;
        this.state.setSelectedMessageId(id);
        this.state.toggleMessageExpanded(id);
    }

    /**
     * Viewport mode collapses long assistant/tool rows to a preview with an
     * expand toggle; the last assistant answer and explicit `stream` layout stay full.
     */
    protected bodyPreviewLines(source: AgentConsoleRenderedLine[], previewLines: number): AgentConsoleRenderedLine[] {
        const messageId = String(source[0]?.messageId || '');
        const expanded = this.state.rawMode
            || this.state.showCriticalMarks
            || this.state.messageLayout === 'scrollback'
            || (messageId && messageId === this.state.finalAssistantMessageId)
            || (messageId && this.state.isMessageExpanded(messageId))
            || (this.state.messageDetailOpen && !!this.item?.selected);
        return expanded
            ? source.map(line => ({ ...line, toggleMode: 'inline' as const }))
            : this.previewLines(source, previewLines, true);
    }
    /**
     * Auxiliary rows (tool/command) collapse to a preview unless the row is the
     * final answer, expanded, or the layout asks for the full body.
     */
    @Computed()
    protected get previewedLines(): AgentConsoleRenderedLine[] {
        return this.bodyPreviewLines(this.item?.lines || [], Math.max(1, this.state.consoleOptions.auxiliaryPreviewLines));
    }
    get spacerBefore(): boolean { return !!this.item?.spacerBefore; }
    get templateKind(): string { return this.item?.templateKind || ''; }
    get semanticKind(): string { return this.item?.semanticKind || ''; }
    get templateClass(): string { return 'message-template-system'; }
    get blockClass(): string { return `message-item-block ${this.templateClass}${this.item?.blockPadding ? ' is-block-padded' : ''}`; }
    get markdownClass(): string { return `message-markdown ${this.templateClass}${this.item?.blockPadding ? ' is-block-padded' : ''}`; }
    get blockStyle(): Record<string, string> {
        if (!this.item?.blockPadding) return {};
        // The final answer already has a spacer row; adding full block padding
        // would double the gap before it.
        return { ...(this.item.itemStyle || {}), padding: this.item.spacerBefore ? '0' : '1em 0', margin: '0' };
    }

    /**
     * Image attachments on this message. The terminal transcript keeps the
     * `[Image: name]` summary line and paints nothing here; DOM hosts render
     * the bitmaps and open them in a viewer.
     */
    get images(): AgentConsoleMessageImage[] {
        return this.item?.images || [];
    }

    /** DOM hosts assign `state.openImageAction`; the terminal leaves it unset. */
    openImage(image: AgentConsoleMessageImage): void {
        this.state?.openImageAction?.(image);
    }

    toggleMessageDetail(line: AgentConsoleRenderedLine): void {
        const messageId = String(line?.messageId || '').trim();
        if (!messageId || !line?.toggleMode) return;
        this.state.setSelectedMessageId(messageId);
        if (line.toggleMode === 'detail') {
            if (this.state.messageDetailOpen) {
                this.state.closeMessageDetail();
            }
            return;
        }
        this.state.toggleMessageExpanded(messageId);
    }

    /**
     * DOM hosts click a row to inspect it. Timeline events (tool/command rows
     * with a toolCallId) open the event inspector so raw output stays one click
     * away; ordinary rows keep the existing inline/detail toggle behavior.
     */
    openLineDetail(line: AgentConsoleRenderedLine): void {
        const messageId = String(line?.messageId || '').trim();
        const message = messageId
            ? (this.state?.messages || []).find(item => String(item?.id || '') === messageId)
            : undefined;
        const toolCallId = String(message?.metadata?.timeline?.toolCallId || message?.metadata?.receipt?.toolCallId || '').trim();
        if (message && toolCallId && this.state.isTimelineEventMessage?.(message)) {
            this.state.setSelectedMessageId(messageId);
            this.state.openTimelineEventInspector?.(message);
            return;
        }
        this.toggleMessageDetail(line);
    }

    /* ---------- Web message actions ---------- */

    get webHost(): boolean {
        return !!this.state?.webHost;
    }

    get messageActionTarget(): AgentMessage | undefined {
        const messageId = String(this.item?.messageId || '').trim();
        return messageId ? (this.state?.displayMessages || []).find(message => String(message?.id || '') === messageId) : undefined;
    }

    get canRetryMessage(): boolean {
        const message = this.messageActionTarget;
        return !!message && !!this.state?.isFailedEventMessage?.(message);
    }

    get copyLabel(): string {
        return formatAgentUiLabel(this.translator, 'agent.message.copyMessage', 'Copy');
    }

    get quoteLabel(): string {
        return formatAgentUiLabel(this.translator, 'agent.message.quoteMessage', 'Quote');
    }

    get retryLabel(): string {
        return formatAgentUiLabel(this.translator, 'agent.message.retryMessage', 'Retry');
    }

    get editLabel(): string {
        return formatAgentUiLabel(this.translator, 'agent.message.editMessage', 'Edit');
    }

    get canEditMessage(): boolean {
        return String(this.messageActionTarget?.role || '') === 'user';
    }

    get forkLabel(): string {
        return formatAgentUiLabel(this.translator, 'agent.message.forkMessage', 'Fork from here');
    }

    get undoLabel(): string {
        return formatAgentUiLabel(this.translator, 'agent.message.undoMessage', 'Undo');
    }

    get canUndoMessage(): boolean {
        const message = this.messageActionTarget;
        const id = String(message?.id || '').trim();
        if (!message || !id || String(message.role || '').toLowerCase() !== 'user') return false;
        if (this.state?.status === 'running' || this.state?.status === 'reasoning') return false;
        const messages = this.state?.messages || [];
        for (let index = messages.length - 1; index >= 0; index -= 1) {
            const item: any = messages[index];
            if (String(item?.role || '').toLowerCase() !== 'user') continue;
            const itemId = String(item?.id || '').trim();
            if (itemId && !itemId.startsWith('__') && item?.metadata?.uiKind !== 'command-execution') return itemId === id;
        }
        return false;
    }

    get canForkMessage(): boolean {
        const message = this.messageActionTarget;
        return !!message && String(message.role || '') === 'user' && !!String(message.id || '').trim();
    }

    async copyMessage(event?: Event): Promise<void> {
        event?.stopPropagation?.();
        const message = this.messageActionTarget;
        if (!message) return;
        await this.state.copyFocusedTextAction?.(message.content || '', this.copyLabel);
    }

    quoteMessage(event?: Event): void {
        event?.stopPropagation?.();
        const message = this.messageActionTarget;
        if (!message) return;
        const quoted = String(message.content || '')
            .split('\n')
            .map(line => `> ${line}`)
            .join('\n');
        const current = String(this.state.input || '');
        const next = current ? `${current}\n${quoted}\n` : `${quoted}\n`;
        this.state.setInput(next, next.length);
    }

    editMessage(event?: Event): void {
        event?.stopPropagation?.();
        const message = this.messageActionTarget;
        if (!message) return;
        const content = String(message.content || '');
        this.state.setInput(content, content.length);
    }

    async retryMessage(event?: Event): Promise<void> {
        event?.stopPropagation?.();
        const message = this.messageActionTarget;
        if (!message || !this.state.retryFailedEventAction) return;
        await this.state.retryFailedEventAction(message);
    }

    async forkMessage(event?: Event): Promise<void> {
        event?.stopPropagation?.();
        const message = this.messageActionTarget;
        if (!message || !this.state.forkMessageAction) return;
        await this.state.forkMessageAction(message);
    }

    async undoMessage(event?: Event): Promise<void> {
        event?.stopPropagation?.();
        const message = this.messageActionTarget;
        if (!message || !this.state.undoMessageAction) return;
        await this.state.undoMessageAction(message);
    }

    protected previewLines(
        lines: AgentConsoleRenderedLine[],
        previewLines: number,
        preserveTail: boolean
    ): AgentConsoleRenderedLine[] {
        if (this.state.rawMode || this.state.showCriticalMarks || lines.length <= previewLines) {
            return lines.map(line => ({ ...line, toggleMode: 'inline' as const }));
        }
        const questionTail = preserveTail ? this.trailingQuestionLineCount(lines) : 0;
        const tailLines = questionTail > 0 ? questionTail : preserveTail ? Math.min(2, Math.max(0, previewLines - 2)) : 0;
        const visibleBudget = questionTail > 0 ? this.state.consoleOptions.questionTailVisibleLines : previewLines;
        const headCount = preserveTail ? Math.max(visibleBudget - tailLines, 1) : previewLines;
        const head = lines.slice(0, Math.max(1, headCount));
        const tail = tailLines > 0 ? lines.slice(-tailLines) : [];
        return [...head, ...tail].map(line => ({ ...line, toggleMode: 'inline' as const }));
    }

    private trailingQuestionLineCount(lines: AgentConsoleRenderedLine[]): number {
        let count = 0;
        while (count < lines.length && /[？?]\s*$/.test(String(lines[lines.length - 1 - count]?.content || '').trimEnd())) {
            count++;
        }
        return count;
    }

}

@Component({ selector: 'agent-console-user-template', template: ITEM_TEMPLATE, imports: [AgentConsoleRoutedTokensComponent, IconDirective] })
export class AgentConsoleUserTemplate extends AgentConsoleMessageTemplateBase {
    override get templateClass(): string { return 'message-template-user'; }
}

/** Cross-platform Markdown document. Parsed tokens are shared by DOM and TUI renderers. */
@Component({ selector: 'agent-console-markdown', template: MARKDOWN_TEMPLATE, imports: [AgentConsoleRoutedTokensComponent, IconDirective] })
export class AgentConsoleMarkdownComponent extends AgentConsoleMessageTemplateBase {
    override get templateClass(): string { return 'message-template-assistant'; }
    override get lines(): AgentConsoleRenderedLine[] {
        return this.item?.lines || [];
    }
}

@Component({ selector: 'agent-console-thought-template', template: ITEM_TEMPLATE, imports: [AgentConsoleRoutedTokensComponent, IconDirective] })
export class AgentConsoleThoughtTemplate extends AgentConsoleMessageTemplateBase {
    override get templateClass(): string { return 'message-template-thought'; }
    @Computed()
    override get lines(): AgentConsoleRenderedLine[] {
        const source = this.item?.lines || [];
        const messageId = String(source[0]?.messageId || '');
        const expanded = this.state.rawMode || (!!messageId && this.state.isMessageExpanded(messageId));
        const markdownContentWidth = Number(this.state.markdownContentWidth) || 0;
        return expanded
            ? this.expandedThoughtLines(source)
            : this.collapsedThoughtLines(source, markdownContentWidth);
    }

    /** Expanded thoughts keep every line; the first line swaps + for −. */
    protected expandedThoughtLines(source: AgentConsoleRenderedLine[]): AgentConsoleRenderedLine[] {
        const collapseHint = this.translator?.translate?.('agent.message.collapse');
        return source.map((line, index) => ({
            ...line,
            status: index === 0 ? this.disclosureStatus(line.status, '−') : line.status,
            ariaLabel: index === 0
                ? [line.ariaLabel, typeof collapseHint === 'string' ? collapseHint : ''].filter(Boolean).join(' · ')
                : line.ariaLabel,
            toggleMode: 'inline' as const
        }));
    }

    /**
     * Collapsed thoughts are a single scannable row: `+ Thought · <preview> (1.2s)`.
     * The preview is clipped to the terminal budget so live reasoning can never
     * grow the transcript, and the whole row stays clickable to expand.
     */
    protected collapsedThoughtLines(source: AgentConsoleRenderedLine[], contentWidth: number): AgentConsoleRenderedLine[] {
        const base = source.find(line => this.visibleThoughtText(line)) || source[0];
        if (!base) {
            return [];
        }
        const budget = Math.max(24, (contentWidth > 0 ? contentWidth - 18 : 72));
        const duration = this.thoughtDurationToken(source[source.length - 1]) || this.thoughtDurationToken(base);
        const contentTokens = (base.tokens || []).filter(token => !this.isThoughtDurationToken(token));
        const preview = contentTokens.length
            ? this.truncateThoughtTokens(contentTokens, budget)
            : this.plainThoughtPreview(this.visibleThoughtText(base), budget);
        const tokens = duration ? [...preview, { ...duration, text: String(duration.text || '') }] : preview;
        const expandHint = this.translator?.translate?.('agent.message.expandAction');
        return [{
            ...base,
            status: this.disclosureStatus(base.status, '+'),
            tokens,
            toggleMode: 'inline' as const,
            ariaLabel: [base.ariaLabel, typeof expandHint === 'string' ? expandHint : ''].filter(Boolean).join(' · ')
        }];
    }

    /** Visible text, ignoring zero-width/whitespace-only lines and duration tokens. */
    protected visibleThoughtText(line?: AgentConsoleRenderedLine): string {
        const content = String(line?.content || '').replace(/[\u200b-\u200f\u2060\ufeff]/g, '').trim();
        if (content) {
            return content;
        }
        return (line?.tokens || [])
            .filter(token => !this.isThoughtDurationToken(token))
            .map(token => String(token?.text || ''))
            .join('')
            .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
            .trim();
    }

    protected thoughtDurationToken(line?: AgentConsoleRenderedLine) {
        return (line?.tokens || []).find(token => this.isThoughtDurationToken(token));
    }

    protected isThoughtDurationToken(token?: AgentConsoleRenderedLine['tokens'][number]): boolean {
        return token?.tone === 'muted' && /^\s*\([^()]+\)\s*$/.test(String(token?.text || ''));
    }

    protected plainThoughtPreview(text: string, budget: number): NonNullable<AgentConsoleRenderedLine['tokens']> {
        if (!text) {
            return [];
        }
        const clipped = getDisplayWidth(text) > budget ? `${sliceByDisplayWidth(text, Math.max(1, budget - 1))}…` : text;
        return [{ text: clipped, style: {} }];
    }

    protected disclosureStatus(status: string | undefined, glyph: string): string {
        const text = String(status || '');
        return text ? `${glyph}${text.slice(1)}` : `${glyph} `;
    }

    protected truncateThoughtTokens(tokens: NonNullable<AgentConsoleRenderedLine['tokens']>, budget: number): NonNullable<AgentConsoleRenderedLine['tokens']> {
        const result: NonNullable<AgentConsoleRenderedLine['tokens']> = [];
        let used = 0;
        for (const token of tokens) {
            const text = String(token?.text || '');
            if (!text) {
                continue;
            }
            const width = getDisplayWidth(text);
            if (used + width <= budget) {
                result.push(token);
                used += width;
                continue;
            }
            const remaining = Math.max(0, budget - used);
            const slice = remaining > 1 ? sliceByDisplayWidth(text, remaining - 1) : '';
            if (slice) {
                result.push({ ...token, text: slice });
            }
            result.push({ text: '…', tone: 'muted', style: token?.style || {} });
            return result;
        }
        return result;
    }
}

@Component({ selector: 'agent-console-tool-template', template: ITEM_TEMPLATE, imports: [AgentConsoleRoutedTokensComponent, IconDirective] })
export class AgentConsoleToolTemplate extends AgentConsoleMessageTemplateBase {
    override get templateClass(): string { return 'message-template-tool'; }
    override get lines(): AgentConsoleRenderedLine[] {
        return this.previewedLines;
    }
}

/**
 * Collapsed run of finished execution steps. The projection already emits the
 * summary line (collapsed) or summary + one line per step (expanded), so this
 * template must not preview/collapse the lines again.
 */
@Component({ selector: 'agent-console-activity-template', template: ITEM_TEMPLATE, imports: [AgentConsoleRoutedTokensComponent, IconDirective] })
export class AgentConsoleActivityTemplate extends AgentConsoleMessageTemplateBase {
    override get templateClass(): string { return 'message-template-tool'; }
    override get lines(): AgentConsoleRenderedLine[] {
        const lines = this.item?.lines || [];
        // The projection emits one line when folded and summary + one line per
        // step when expanded; use the Thought-style +/− disclosure marker so
        // the row reads as expandable instead of an ordinary finished tool.
        const expanded = lines.length > 1;
        const muted = styleTextToObject(this.state?.theme?.statusLabel);
        return lines.map((line, index) => ({
            ...line,
            status: index === 0 ? (expanded ? '−' : '+') : line.status,
            statusStyle: index === 0 ? muted : line.statusStyle,
            toggleMode: 'inline' as const
        }));
    }
}

@Component({ selector: 'agent-console-command-template', template: ITEM_TEMPLATE, imports: [AgentConsoleRoutedTokensComponent, IconDirective] })
export class AgentConsoleCommandTemplate extends AgentConsoleMessageTemplateBase {
    override get templateClass(): string { return 'message-template-command'; }
    override get lines(): AgentConsoleRenderedLine[] {
        return this.previewedLines;
    }
}

@Component({ selector: 'agent-console-plan-template', template: ITEM_TEMPLATE, imports: [AgentConsoleRoutedTokensComponent, IconDirective] })
export class AgentConsolePlanTemplate extends AgentConsoleMessageTemplateBase {
    override get templateClass(): string { return 'message-template-plan'; }
}

@Component({ selector: 'agent-console-files-template', template: ITEM_TEMPLATE, imports: [AgentConsoleRoutedTokensComponent, IconDirective] })
export class AgentConsoleFilesTemplate extends AgentConsoleMessageTemplateBase {
    override get templateClass(): string { return 'message-template-files'; }
}

@Component({ selector: 'agent-console-question-template', template: ITEM_TEMPLATE, imports: [AgentConsoleRoutedTokensComponent, IconDirective] })
export class AgentConsoleQuestionTemplate extends AgentConsoleMessageTemplateBase {
    override get templateClass(): string { return 'message-template-question'; }
}

@Component({ selector: 'agent-console-approval-template', template: ITEM_TEMPLATE, imports: [AgentConsoleRoutedTokensComponent, IconDirective] })
export class AgentConsoleApprovalTemplate extends AgentConsoleMessageTemplateBase {
    override get templateClass(): string { return 'message-template-approval'; }
}

@Component({ selector: 'agent-console-error-template', template: ITEM_TEMPLATE, imports: [AgentConsoleRoutedTokensComponent, IconDirective] })
export class AgentConsoleErrorTemplate extends AgentConsoleMessageTemplateBase {
    override get templateClass(): string { return 'message-template-error'; }
}

@Component({ selector: 'agent-console-system-template', template: ITEM_TEMPLATE, imports: [AgentConsoleRoutedTokensComponent, IconDirective] })
export class AgentConsoleSystemTemplate extends AgentConsoleMessageTemplateBase {}
