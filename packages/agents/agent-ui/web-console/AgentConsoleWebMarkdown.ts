import { AnimationClock, Attribute, Component, Computed, OnDestroy } from '@tsdi/components';
import { IconDirective } from '@tsdi/components/ui/icon';
import { Inject, Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import {
    MarkdownCodeComponent,
    MarkdownTableComponent,
} from '@tsdi/components/ui/markdown';
import type { AgentConsoleMarkdownToken, AgentConsoleRenderedLine } from '@tsdi/agent-ui';
import { AgentConsoleMarkdownComponent } from '@tsdi/agent-ui';
import { AgentConsoleNoticeExpiry } from '../src/AgentConsoleNoticeExpiry';

/**
 * Browser-only Markdown surface.
 *
 * The shared markdown model/tokens stay in AgentConsoleMarkdown; this component
 * owns the DOM-specific table/code layout and browser interactions. The TUI
 * keeps AgentConsoleMarkdownComponent unchanged.
 */
interface AgentConsoleWebTableCell {
    tokens: AgentConsoleMarkdownToken[];
    align: string;
}

interface AgentConsoleWebMarkdownSegment {
    kind: 'text' | 'table' | 'code';
    isText: boolean;
    isTable: boolean;
    isCode: boolean;
    lines: AgentConsoleRenderedLine[];
    tableHeader?: AgentConsoleWebTableCell[];
    tableRows?: AgentConsoleWebTableCell[][];
    tableData?: AgentConsoleRenderedLine['tableData'];
    codeData?: AgentConsoleRenderedLine['codeData'];
}

const WEB_MARKDOWN_TEMPLATE = `
    <div class="message-block-spacing" v-if="spacerBefore">​</div>
    <div class="message-markdown message-template-assistant" data-template-kind="{{templateKind}}" data-semantic-kind="{{semanticKind}}" data-status="{{item.statusKind}}" data-selected="{{item.selected}}" data-block-padded="{{item.blockPadding}}" data-spacer-before="{{item.spacerBefore}}" data-turn-index="{{item.turnIndex}}" data-turn-start="{{item.turnStart}}" data-turn-duration="{{item.turnDurationMs}}">
        <div class="message-actions" v-if="webHost && messageActionTarget">
            <button type="button" class="message-action" [attr.title]="copyLabel" [attr.aria-label]="copyLabel" @click="copyMessage($event)"><icon name="copy" size="sm" aria-hidden="true"></icon></button>
            <button type="button" class="message-action" [attr.title]="quoteLabel" [attr.aria-label]="quoteLabel" @click="quoteMessage($event)"><icon name="speech-bubble" size="sm" aria-hidden="true"></icon></button>
            <button type="button" class="message-action" v-if="canEditMessage" [attr.title]="editLabel" [attr.aria-label]="editLabel" @click="editMessage($event)"><icon name="rename" size="sm" aria-hidden="true"></icon></button>
            <button type="button" class="message-action" v-if="canRetryMessage" [attr.title]="retryLabel" [attr.aria-label]="retryLabel" @click="retryMessage($event)"><icon name="refresh" size="sm" aria-hidden="true"></icon></button>
        </div>
        <div class="markdown-web-segment" v-for="(segment, segmentIndex) in webSegments">
            <markdown-table v-if="segment.isTable" :header="segment.tableHeader" :rows="segment.tableRows"></markdown-table>
            <div class="web-code-block" v-if="segment.isCode" data-wrapped="{{isCodeWrapped(segmentIndex)}}">
                <div class="web-code-head">
                    <span>{{segment.codeData.language || 'code'}}</span>
                    <span class="web-code-actions">
                        <button type="button" aria-pressed="{{isCodeWrapped(segmentIndex)}}" @click="toggleCodeWrap(segmentIndex)">{{wrapLabelFor(segmentIndex)}}</button>
                        <button type="button" aria-live="polite" @click="copyCode(segment.codeData.text, $event, segmentIndex)">{{copyLabelFor(segmentIndex)}}</button>
                    </span>
                </div>
                <markdown-code :lines="segment.codeData.lines || []"></markdown-code>
            </div>
            <div class="web-markdown-text" v-if="segment.isText">
                <label class="message-line markdown-line" v-for="line in segment.lines" data-tone="{{line.tone}}" data-indent="{{line.continuationIndent}}" data-status-kind="{{line.statusKind}}" aria-label="{{line.ariaLabel}}" continuationIndent="{{line.continuationIndent}}" data-blank="{{line.blank}}" data-code="{{line.code}}" data-table="{{line.table}}" data-heading-level="{{line.headingLevel}}" data-rule="{{line.rule}}" data-list-kind="{{line.listKind}}" data-list-depth="{{line.listDepth}}" data-list-marker="{{line.listMarker}}">
                    <span class="message-status">{{line.status}}</span>
                    <span class="message-role" v-if="line.role">{{line.role}}</span>
                    <span class="message-meta" v-if="line.meta">{{line.meta}}</span>
                    <span class="message-prefix" v-if="line.prefix">{{line.prefix}}</span>
                    <span class="message-body" v-if="!line.toggleContent || line.content !== line.toggleContent"><agent-console-web-routed-tokens :tokens="line.tokens"></agent-console-web-routed-tokens></span>
                    <span class="message-detail-toggle" v-if="line.toggleContent" @click="toggleMessageDetail(line)">{{line.toggleContent}}</span>
                </label>
            </div>
        </div>
    </div>
`;

@Component({
    selector: 'agent-console-web-routed-tokens',
    template: `
        <span class="message-content">
            <span class="message-token-group" v-for="token in renderedTokens">
                <img v-if="token.image" class="message-image-inline" [attr.src]="token.image.src" [attr.alt]="token.image.alt || ''" loading="lazy" />
                <a v-if="!token.image && token.href" class="message-token tone-link message-link" [attr.href]="token.href" target="_blank" rel="noopener noreferrer">{{token.text}}</a>
                <span v-if="!token.image && !token.href" class="{{token.className}}">{{token.text}}</span>
            </span>
        </span>
    `
})
export class AgentConsoleWebRoutedTokensComponent {
    @Attribute() tokens: AgentConsoleRenderedLine['tokens'] = [];

    @Computed()
    get renderedTokens(): Array<{
        text: string;
        className: string;
        href?: string;
        image?: { src: string; alt?: string };
    }> {
        const tokens = Array.isArray(this.tokens)
            ? this.tokens as unknown as Array<{ text?: string; tone?: string; href?: string; image?: { src?: string; alt?: string } }>
            : [];
        return tokens.map(token => {
            const image = token?.image?.src
                ? { src: String(token.image.src), alt: String(token.image.alt || '') }
                : undefined;
            return {
                text: String(token?.text ?? ''),
                className: token?.tone ? `message-token tone-${token.tone}` : 'message-token',
                ...(token?.href ? { href: String(token.href) } : {}),
                ...(image ? { image } : {})
            };
        });
    }
}

@Component({
    selector: 'agent-console-web-markdown',
    template: WEB_MARKDOWN_TEMPLATE,
    imports: [AgentConsoleWebRoutedTokensComponent, MarkdownTableComponent, MarkdownCodeComponent, IconDirective]
})
export class AgentConsoleWebMarkdownComponent extends AgentConsoleMarkdownComponent implements OnDestroy {
    /** Code block that just reported success/failure, reset by the shared clock. */
    protected copiedSegmentIndex = -1;
    protected failedSegmentIndex = -1;
    protected wrappedSegments: number[] = [];
    protected copyExpiry?: AgentConsoleNoticeExpiry;
    protected destroyed = false;

    constructor(
        @Optional() translator?: TranslatorService,
        @Optional() @Inject(AnimationClock) protected clock?: AnimationClock | null
    ) {
        super(translator);
    }

    get webSegments(): AgentConsoleWebMarkdownSegment[] {
        const segments: AgentConsoleWebMarkdownSegment[] = [];
        for (const line of this.lines) {
            const kind: AgentConsoleWebMarkdownSegment['kind'] = line.table
                ? 'table'
                : line.code
                    ? 'code'
                    : 'text';
            const previous = segments[segments.length - 1];
            if (previous && previous.kind === kind && kind === 'text') {
                previous.lines.push(line);
                continue;
            }
            if (previous && previous.kind === kind && kind !== 'text') {
                previous.lines.push(line);
                continue;
            }
            const tableData = kind === 'table' ? (line.tableData || { header: [], rows: [], aligns: [], headerTokens: [], rowTokens: [] }) : undefined;
            const tableCell = (text: string, index: number, tokens?: AgentConsoleMarkdownToken[][]): AgentConsoleWebTableCell => ({
                tokens: tokens?.[index] || [{ text }],
                align: tableData?.aligns[index] || 'left'
            });
            segments.push({
                kind,
                isText: kind === 'text',
                isTable: kind === 'table',
                isCode: kind === 'code',
                lines: [line],
                tableHeader: tableData ? tableData.header.map((cell, index) => tableCell(cell, index, tableData.headerTokens)) : undefined,
                tableRows: tableData ? tableData.rows.map((row, rowIndex) => row.map((cell, index) => tableCell(cell, index, tableData.rowTokens?.[rowIndex]))) : undefined,
                tableData,
                codeData: kind === 'code' ? (line.codeData || { text: '' }) : undefined
            });
        }
        return segments;
    }

    get copyLabel(): string { return this.translator?.translate('agent.message.copyCode') || 'Copy'; }
    get copiedLabel(): string { return this.translator?.translate('agent.message.copiedCode') || 'Copied'; }
    get copyFailedLabel(): string { return this.translator?.translate('agent.message.copyCodeFailed') || 'Copy failed'; }
    get wrapLabel(): string { return this.translator?.translate('agent.message.wrapCode') || 'Wrap'; }
    get unwrapLabel(): string { return this.translator?.translate('agent.message.unwrapCode') || 'Unwrap'; }

    isCodeWrapped(index: number): boolean {
        return this.wrappedSegments.includes(index);
    }

    wrapLabelFor(index: number): string {
        return this.isCodeWrapped(index) ? this.unwrapLabel : this.wrapLabel;
    }

    toggleCodeWrap(index: number): void {
        this.wrappedSegments = this.isCodeWrapped(index)
            ? this.wrappedSegments.filter(item => item !== index)
            : [...this.wrappedSegments, index];
    }

    copyLabelFor(index: number): string {
        if (this.copiedSegmentIndex === index) return this.copiedLabel;
        if (this.failedSegmentIndex === index) return this.copyFailedLabel;
        return this.copyLabel;
    }

    async copyCode(text: string, _event?: unknown, index = -1): Promise<void> {
        const clipboard = (globalThis as { navigator?: { clipboard?: { writeText?(value: string): Promise<void> } } }).navigator?.clipboard;
        let copied = false;
        try {
            if (clipboard?.writeText) {
                await clipboard.writeText(String(text || ''));
                copied = true;
            }
        } catch {
            // Clipboard permission can be denied; the code block remains selectable.
        }
        // The write can resolve after the message was replaced; do not revive a
        // destroyed component or schedule feedback on the shared clock.
        if (this.destroyed) {
            return;
        }
        // Only a completed write may claim success. Failure keeps the block
        // selectable and reports it instead of showing a false "Copied".
        this.copiedSegmentIndex = copied ? index : -1;
        this.failedSegmentIndex = copied ? -1 : index;
        this.copyExpiry ??= new AgentConsoleNoticeExpiry(() => {
            this.copiedSegmentIndex = -1;
            this.failedSegmentIndex = -1;
        }, this.clock);
        this.copyExpiry.schedule(1500);
    }

    onDestroy(): void {
        this.destroyed = true;
        this.copyExpiry?.dispose();
        this.copyExpiry = undefined;
    }
}
