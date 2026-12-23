import { AgentMessage, getAgentMessageImageParts, summarizeToolDisplayText } from '@tsdi/agent';
import { Inject, Injectable, Injector, Optional, Token, Type, token } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { defaultTimelineLabel, formatUiLabel, type UiTranslator } from './agent-ui.i18n';
import { noReact } from '@tsdi/components';
import {
    MarkdownCodeData,
    MarkdownLine,
    MarkdownTableData,
    MarkdownToken,
    MarkdownTone,
    flattenMarkdownLine,
    renderMarkdownLines
} from './Markdown';
import { AGENT_CONSOLE_MARKDOWN_COMPONENT } from './MessageComponents';
import { Theme, defaultTheme, styleTextToObject } from './Theme';
import { getDisplayWidth, sliceByDisplayWidth } from './TextWidth';
import {
    isBlankMarkdownLine,
    resolveLineItemStyle,
    resolveMarkdownPrefixStyle,
    resolveMarkdownToneStyle
} from './MarkdownStyles';
import { renderPlainTextLines } from './markdown/spacing';
import { resolveSemanticLineMargin, resolveSemanticLinePadding, stripMentionContextBlock } from './MessageLineStyles';
export { resolveMarkdownPrefixStyle, resolveMarkdownToneStyle } from './MarkdownStyles';
import { resolveTimelineEventSentence, formatTimelineSessionDuration, TimelineLabels } from './TimelineWindow';
import { resolveTurnLifecycleLabel } from './TimelineLabels';
import { resolvePlanTodoContent } from './PlanState';
import { resolveTimelineMeta, resolveTimelineMetaStyle, resolveMessageDurationMs, resolveMessageRoleLabel, resolveMessageRoleStyle, resolveEffectiveRoleLabel, shouldRenderWorkedSummary, localizeCommandExecutionStatus, localizeTimelineContentSuffix } from './TimelineMeta';
import type { MarkdownWorkerBridge } from './MarkdownWorkerBridge';
import {
    ContentFamily,
    ContentKind,
    SessionContentPresentation,
    presentSessionContent
} from './SessionContentPresenter';
import {
    ApprovalTemplate, CommandTemplate, ErrorTemplate,
    FilesTemplate, PlanTemplate, QuestionTemplate,
    SystemTemplate, ThoughtTemplate,
    ToolTemplate, UserTemplate
} from './MessageTemplates';
import {
    deriveTimelineDurations,
    formatMessageStatus,
    resolveMessageStatus,
    resolveMessageStatusLabel,
    resolveMessageStatusStyle,
    resolveDefaultStatusGlyph,
    resolveInlineRowStyle,
    resolveMessageTemplateKind,
    resolveRenderedLineToneStyle,
    resolveTimelineEventActionLabel,
    resolveTimelineEventItemStyle,
    truncateTimelineEventRowContent,
    TIMELINE_EVENT_ROW_CONTENT_MAX
} from './MessageStatus';
export {
    deriveTimelineDurations,
    resolveMessageStatus,
    resolveMessageStatusLabel,
    resolveMessageTemplateKind,
    resolveTimelineEventActionLabel,
    truncateTimelineEventRowContent,
    TIMELINE_EVENT_ROW_CONTENT_MAX
} from './MessageStatus';

export type MessageTemplateKind = 'user' | 'assistant' | 'tool' | 'error' | 'system' | 'planTodo' | 'fileChange' | 'timelineBoundary' | 'timelineHeader' | 'timelineFooter' | 'timelineCollapsed';
export interface RenderedToken extends MarkdownToken { style: Record<string, string> }
export interface RenderedLine {
    /** Stable identity used by the transcript v-for across window shifts. */
    renderKey?: string;
    messageId?: string;
    previewCollapsed?: boolean;
    toggleContent?: string;
    /** Inline rows toggle collapse in place; detail rows open the inspector. */
    toggleMode?: 'inline' | 'detail';
    statusKind?: MessageStatus;
    statusLabel?: string;
    /** Screen-reader label for the row: status + prefix + content + meta (depends only on text, never color). */
    ariaLabel?: string;
    status?: string;
    statusStyle?: Record<string, string>;
    role?: string;
    roleStyle?: Record<string, string>;
    meta?: string;
    metaStyle?: Record<string, string>;
    prefix?: string;
    prefixStyle?: Record<string, string>;
    content: string;
    tokens: RenderedToken[];
    itemStyle?: Record<string, string>;
    lineStyle?: Record<string, string>;
    /** Markdown list/quote continuation indent (columns). */
    continuationIndent?: number;
    /** ATX heading depth for browser h1/h2 sizing. */
    headingLevel?: number;
    /** Horizontal-rule line: browsers draw a hairline, the terminal keeps glyphs. */
    rule?: boolean;
    /** Browser list gutter: kind/depth/marker drive the fixed marker column. */
    listKind?: 'ordered' | 'bullet' | 'task';
    listDepth?: number;
    listMarker?: string;
    tone?: MarkdownTone;
    code?: boolean; codeData?: MarkdownCodeData;
    table?: boolean; tableData?: MarkdownTableData;
    renderRegion?: string;
    spacing?: boolean; blank?: boolean;
    semanticFamily?: ContentFamily;
    semanticKind?: ContentKind;
}
/** Image attachment (data URL) for DOM hosts; the terminal keeps the `[Image: name]` row. */
export interface MessageImage { url: string; name?: string; mediaType?: string }
export interface RenderedMessageItem {
    [noReact]?: boolean; messageId?: string; images?: MessageImage[];
    kind: string;
    templateKind: MessageTemplateKind;
    selected: boolean;
    statusKind?: MessageStatus;
    statusLabel?: string;
    status?: string;
    statusStyle?: Record<string, string>;
    itemStyle: Record<string, string>;
    renderRegion?: string;
    lines: RenderedLine[];
    diffLines?: RenderedLine[];
    semanticFamily?: ContentFamily;
    semanticKind?: ContentKind;
    component: Type<any>;
    /** Major blocks get one spacer row and block padding in DOM and TUI. */
    spacerBefore?: boolean; blockPadding?: boolean;
    turnIndex?: number; turnStart?: boolean; turnDurationMs?: number;
}

export type MessageStatus = 'running' | 'success' | 'failed' | 'error' | 'blocked';

export interface MessageStatusLabels {
    running?: string;
    success?: string;
    failed?: string;
    error?: string;
    blocked?: string;
}

export type InlineRowStyle = Partial<Record<'background' | 'background-color' | 'color' | 'font-weight', string>>;

export interface MessageRenderContext {
    theme?: Theme;
    selectedMessageId?: string;
    messagesFocused?: boolean;
    streaming?: boolean;
    statusLabels?: MessageStatusLabels;
    statusSymbol?: string;
    rawMode?: boolean;
    showTimestamps?: boolean;
    showToolOutput?: boolean;
    showUsername?: boolean;
    username?: string;
    timelineMode?: boolean;
    /** i18n labels for timeline event sentences (empty-content events like model_completed). */
    timelineLabels?: TimelineLabels; translator?: UiTranslator;
    /** When true, all messages carry the critical mark (★) and render uncollapsed. */
    showCriticalMarks?: boolean;
    /** When provided, long messages (>1000 chars) are routed through the bridge for off-main-thread parsing. */
    markdownBridge?: MarkdownWorkerBridge;
    rendererRegistry?: MessageRendererRegistry;
    messageDetailOpen?: boolean;
    messageDetailVisibleLines?: number;
    /** Terminal column budget for grid tables; 0/undefined uses the shared fallback. */
    markdownContentWidth?: number;
    /** DOM hosts get semantic layout: no terminal column inset. */
    webHost?: boolean;
}

export interface ResolvedMessageRenderer {
    templateKind: MessageTemplateKind;
    roleLabel: string;
    roleStyle: (theme: Theme) => Record<string, string>;
    itemStyle: (theme: Theme, rowSelected: boolean) => Record<string, string>;
    lead: (rowSelected: boolean) => string;
    continuationLead: (rowSelected: boolean) => string;
}

export { MessageRendererRegistry, AGENT_CONSOLE_MESSAGE_RENDERER_ROUTES, MessageRenderer, UserRenderer, AnswerRenderer, PartialRenderer, PreambleRenderer, DecisionMessageRenderer, ArtifactMessageRenderer, KindRenderer, ThoughtMessageRenderer, ToolMessageRenderer, ActivityMessageRenderer, CommandMessageRenderer, PlanMessageRenderer, FilesMessageRenderer, QuestionMessageRenderer, ApprovalMessageRenderer, ErrorMessageRenderer, DiagnosticMessageRenderer, AttachmentRenderer } from './MessageRendererRegistry';
export type { MessageRendererRoutes, MessageRenderRequest, MessageRenderResponse } from './MessageRendererRegistry';
import { MessageRendererRegistry, resolveBuiltinMessageRenderer } from './MessageRendererRegistry';

export {
    renderMessageItem,
    renderMessageItems
} from './MessageItemRenderer';
