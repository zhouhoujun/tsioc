import { AgentMessage, getAgentMessageImageParts, summarizeToolDisplayText } from '@tsdi/agent';
import {
    MarkdownLine,
    MarkdownRenderOptions,
    renderMarkdownLines
} from './Markdown';
import { Theme } from './Theme';
import { resolvePlanTodoContent } from './PlanState';
import {
    resolveMarkdownPrefixStyle,
    resolveMarkdownToneStyle
} from './MarkdownStyles';
import { stripMentionContextBlock } from './MessageLineStyles';
import type { MarkdownWorkerBridge } from './MarkdownWorkerBridge';
import type {
    InlineRowStyle,
    MessageStatus,
    MessageTemplateKind,
    RenderedLine,
    ResolvedMessageRenderer
} from './MessageRenderers';

export function resolveMarkdownLines(
    content: string,
    options: import('./Markdown').MarkdownRenderOptions,
    bridge?: MarkdownWorkerBridge
): MarkdownLine[] {
    if (bridge) {
        return bridge.render(content, options);
    }
    return renderMarkdownLines(content, options);
}

export function resolveMessageDisplayContent(
    message: AgentMessage,
    templateKind: MessageTemplateKind,
    rawMode = false
): string {
    let content = String(message?.content || '');
    if (templateKind === 'user') {
        content = stripMentionContextBlock(content);
    }
    if (templateKind === 'planTodo') {
        return content.trim() ? content : resolvePlanTodoContent(message);
    }
    const imageParts = getAgentMessageImageParts(message);
    const attachmentSummary = imageParts.length
        ? imageParts.map(part => part.name ? `[Image: ${part.name}]` : '[Image attached]').join('\n')
        : '';
    if (message?.metadata?.type === 'shell') {
        return [content, attachmentSummary].filter(Boolean).join(content && attachmentSummary ? '\n' : '');
    }
    if (templateKind !== 'tool' || rawMode) {
        return [content, attachmentSummary].filter(Boolean).join(content && attachmentSummary ? '\n' : '');
    }
    const toolName = String(message?.metadata?.receipt?.toolName || message?.name || '').trim();
    return summarizeToolDisplayText(toolName, content, 'output') || content;
}

export function buildRenderedLine(
    line: MarkdownLine,
    roleLead: string,
    roleLabel: string,
    renderer: ResolvedMessageRenderer,
    theme: Theme,
    rowSelected: boolean,
    templateKind: MessageTemplateKind,
    inlineRowStyle: InlineRowStyle,
    status: string,
    statusKind: MessageStatus | undefined,
    statusLabel: string,
    statusStyle: Record<string, string>
): RenderedLine {
    const lineStyle = {
        ...inlineRowStyle,
        'white-space': 'normal',
        'overflow-wrap': 'anywhere'
    };
    const defaultTokenStyle = rowSelected
        ? {}
        : resolveMarkdownToneStyle(line.tone || 'default', theme, templateKind);
    const tokens = (line.tokens || [])
        .filter(token => token && token.text)
        .map(token => ({
            ...token,
            style: rowSelected
                ? {}
                : {
                    ...defaultTokenStyle,
                    ...resolveMarkdownToneStyle(token.tone || line.tone || 'default', theme, templateKind)
                }
        }));
    return {
        statusKind,
        statusLabel,
        status,
        statusStyle,
        role: roleLead ? `${roleLead}${roleLabel}` : roleLabel,
        roleStyle: rowSelected ? {} : { ...inlineRowStyle, ...renderer.roleStyle(theme) },
        meta: '',
        metaStyle: {},
        prefix: line.prefix || '',
        prefixStyle: {
            ...inlineRowStyle,
            ...resolveMarkdownPrefixStyle(line, theme, rowSelected)
        },
        content: tokens.map(token => token.text).join(''),
        tokens,
        lineStyle,
        continuationIndent: line.continuationIndent,
        headingLevel: line.headingLevel,
        rule: line.rule,
        listKind: line.listKind,
        listDepth: line.listDepth,
        listMarker: line.listMarker,
        tone: line.tone,
        code: line.code,
        codeData: line.codeData,
        table: line.table,
        tableData: line.tableData
    };
}
