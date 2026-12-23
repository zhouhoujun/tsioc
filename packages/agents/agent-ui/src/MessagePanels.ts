import { Attribute, Component, ReactiveEffect, reactive } from '@tsdi/components';
import { DialogComponent } from '@tsdi/components/ui/dialog';
import { formatCompactNumber } from '@tsdi/core';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { formatUiLabel, formatKeymapActionLabel, formatPanelLabel as panelLabel, formatPanelStatusLabel as panelStatusLabel } from './agent-ui.i18n';
import { formatInputBadges } from './InputBadges';
import { formatScheduledTaskDetailLines } from './ScheduledTaskFormat';
import { formatSessionAge, formatSessionHint } from './Formatters';
import { formatReviewHeaderMeta, formatReviewSelectionMeta, formatReviewStatsMeta } from './ReviewPanelFormat';
import { resolveMessageRowOffset } from './TranscriptLayout';
import { AgentMessage, basenameAgentPath, ScheduledAgentTask } from '@tsdi/agent';
import {
    Activity,
    HealthItem,
    HealthStatus,
    PlanTodoItem,
    ReviewWorker,
    ReviewTaskItem,
    SessionItem,
    SelectMenu,
    AgentSessionState,
    TokenUsage,
    ToolItem,
    ToolRun,
    CommandOutputEntry
} from './AgentSessionState';
import { isSuggestionMenu } from './Suggestions';
import { formatToolPanelInactiveSuffix, formatToolPanelLastRun, formatToolPanelStatus, formatToolPanelTitle } from './ToolPanelText';
import {
    MarkdownLine,
    MarkdownToken,
    MarkdownTone,
    renderMarkdownLines
} from './Markdown';
import {
    RenderedLine,
    RenderedMessageItem,
    renderMessageItems,
    MessageRendererRegistry,
    resolveMarkdownToneStyle
} from './MessageRenderers';
import { MessageOutletDirective } from './MessageOutlet';
import {
    Theme,
    ThemeStyles,
    defaultTheme,
    styleTextToObject
} from './Theme';
import { DIALOG_CLOSE_STYLE, menuShellStyle, resolvePanelThemeStyles, resolveSectionFrameStyle } from './PanelStyles';
import { StatuslineField } from './Statusline';
import { DEFAULT_TIMELINE_LABELS, resolveTimelineWindowLedger, TimelineWindowMode } from './TimelineWindow';
import {
    buildBrandBlock as buildTerminalBrandBlock,
    resolveEnterAction as resolveConsoleEnterAction,
    resolveListWindow as resolveConsoleListWindow,
    resolveSelectWindow as resolveConsoleSelectWindow,
} from '@tsdi/components/ui/input';
import {
    PanelComponent,
} from '@tsdi/components/ui/panel';
import {
    ListComponent,
} from '@tsdi/components/ui/list';
import {
    SelectComponent,
} from '@tsdi/components/ui/select';
import { messageItemsCache } from './MessageCache';
import { TextareaComponent } from '@tsdi/components/ui/textarea';
import { MessageRowComponent } from '@tsdi/components/ui/message-row';
@Component({
    selector: 'agent-message-line',
    imports: [MessageRowComponent],
    template: `
    <message-row :tokens="contentTokens" :status="status" :role="role" :prefix="prefix" :meta="meta" :toggleContent="toggleContent" :ariaLabel="ariaLabel" :hoverable="!!line?.toggleMode" @toggleAction="toggleMessageDetail"></message-row>
    `
})
export class MessageLineComponent {
    @Attribute() line?: RenderedLine;

    constructor(private state: AgentSessionState) {}

    get role(): string {
        return this.line?.role || '';
    }

    get status(): string {
        return this.line?.status || '';
    }

    get prefix(): string {
        return this.line?.prefix || '';
    }

    get meta(): string {
        return this.line?.meta || '';
    }

    get ariaLabel(): string {
        return this.line?.ariaLabel || '';
    }

    get toggleContent(): string { return this.line?.toggleContent || ''; }
    toggleMessageDetail(): void {
        if (this.state.messageLayout !== 'viewport') return;
        const messageId = String(this.line?.messageId || '').trim();
        if (!messageId) return;
        if (this.line?.toggleMode === 'inline') {
            this.state.setSelectedMessageId(messageId);
            this.state.toggleMessageExpanded(messageId);
            return;
        }
        if (this.line?.toggleMode === 'detail') {
            this.state.setSelectedMessageId(messageId);
            if (this.state.messageDetailOpen) {
                this.state.closeMessageDetail();
            }
            return;
        }
        this.state.setMessagesFocused(true);
        if (!this.toggleContent) return;
        this.state.setSelectedMessageId(messageId);
        this.state.openMessageDetail(false);
    }
    get tokens(): Array<MarkdownToken & { style: Record<string, string> }> {
        return this.line?.tokens || [];
    }

    get contentTokens(): Array<MarkdownToken & { style: Record<string, string> }> {
        return this.line?.previewCollapsed ? [] : this.tokens;
    }

}

const MESSAGE_ITEM_TEMPLATE = `
    <div class="message-block-spacing" v-if="spacerBefore">​</div>
    <div class="message-item-block {{blockClass}}">
        <agent-message-line v-for="line in lines" :line="line"></agent-message-line>
    </div>
`;

abstract class MessageItemComponentBase {
    protected item?: RenderedMessageItem;

    get lines(): RenderedLine[] {
        return this.item?.lines || [];
    }

    get spacerBefore(): boolean {
        return !!this.item?.spacerBefore;
    }

    get blockClass(): string {
        return this.item?.blockPadding ? 'is-block-padded' : '';
    }
}

@Component({
    selector: 'agent-user-message-item',
    imports: [MessageLineComponent],
    template: MESSAGE_ITEM_TEMPLATE
})
export class UserMessageItemComponent extends MessageItemComponentBase {
    @Attribute() item?: RenderedMessageItem;
}

@Component({
    selector: 'agent-assistant-message-item',
    imports: [MessageLineComponent],
    template: MESSAGE_ITEM_TEMPLATE
})
export class AssistantMessageItemComponent extends MessageItemComponentBase {
    @Attribute() item?: RenderedMessageItem;
}

@Component({
    selector: 'agent-tool-message-item',
    imports: [MessageLineComponent],
    template: MESSAGE_ITEM_TEMPLATE
})
export class ToolMessageItemComponent extends MessageItemComponentBase {
    @Attribute() item?: RenderedMessageItem;
}

@Component({
    selector: 'agent-error-message-item',
    imports: [MessageLineComponent],
    template: MESSAGE_ITEM_TEMPLATE
})
export class ErrorMessageItemComponent extends MessageItemComponentBase {
    @Attribute() item?: RenderedMessageItem;
}

@Component({
    selector: 'agent-system-message-item',
    imports: [MessageLineComponent],
    template: MESSAGE_ITEM_TEMPLATE
})
export class SystemMessageItemComponent extends MessageItemComponentBase {
    @Attribute() item?: RenderedMessageItem;
}
export * from './MessageListPanels';
