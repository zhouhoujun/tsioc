import { AgentMessage } from '@tsdi/agent';
import { Inject, Injectable, Injector, Optional, Token, Type, token } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { defaultTimelineLabel, formatUiLabel } from './agent-ui.i18n';
import { AGENT_CONSOLE_MARKDOWN_COMPONENT } from './MessageComponents';
import { Theme, styleTextToObject } from './Theme';
import { resolveMessageRoleLabel, resolveMessageRoleStyle } from './TimelineMeta';
import {
    ContentKind,
    presentSessionContent
} from './SessionContentPresenter';
import {
    ApprovalTemplate, CommandTemplate, ErrorTemplate,
    FilesTemplate, PlanTemplate, QuestionTemplate,
    SystemTemplate, ThoughtTemplate,
    ToolTemplate, UserTemplate,
    ActivityTemplate
} from './MessageTemplates';
import type { MessageTemplateKind, ResolvedMessageRenderer } from './MessageRenderers';

/** IoC extension point for content-specific message display. */
export abstract class MessageRenderer {
    abstract resolve(message: AgentMessage, templateKind: MessageTemplateKind): MessageRenderResponse;
}

export interface MessageRenderRequest {
    message: AgentMessage;
    templateKind: MessageTemplateKind;
}

export interface MessageRenderResponse {
    presentation: ResolvedMessageRenderer;
    component: Type<any>;
}

/** Route map follows the shared request router contract: request path -> handler token. */
export type MessageRendererRoutes = Partial<Record<ContentKind, Token<MessageRenderer>>>;
export const AGENT_CONSOLE_MESSAGE_RENDERER_ROUTES = token<MessageRendererRoutes>('AGENT_CONSOLE_MESSAGE_RENDERER_ROUTES');

@Injectable()
export class MessageRendererRegistry {
    constructor(
        private injector: Injector,
        @Inject(AGENT_CONSOLE_MESSAGE_RENDERER_ROUTES, { defaultValue: {} })
        private routes: MessageRendererRoutes = {}
    ) {}

    resolve(message: AgentMessage, templateKind: MessageTemplateKind): MessageRenderResponse {
        const request: MessageRenderRequest = { message, templateKind };
        const kind = presentSessionContent(message).kind;
        const route = this.routes[kind];
        const renderer = route && !this.injector.destroyed
            ? this.injector.get(route, undefined)
            : undefined;
        return renderer?.resolve(request.message, request.templateKind) || {
            presentation: resolveBuiltinMessageRenderer(request.templateKind),
            component: SystemTemplate
        };
    }
}

abstract class FamilyMessageRenderer extends MessageRenderer {
    resolve(_message: AgentMessage, templateKind: MessageTemplateKind): MessageRenderResponse {
        return {
            presentation: resolveBuiltinMessageRenderer(templateKind),
            component: SystemTemplate
        };
    }
}

@Injectable()
export class UserRenderer extends FamilyMessageRenderer {
    override resolve(message: AgentMessage, templateKind: MessageTemplateKind): MessageRenderResponse {
        return { ...super.resolve(message, templateKind), component: UserTemplate };
    }
}

@Injectable()
export class AnswerRenderer extends FamilyMessageRenderer {
    constructor(@Inject(AGENT_CONSOLE_MARKDOWN_COMPONENT) private markdownComponent: Type<any>) { super(); }
    override resolve(message: AgentMessage, templateKind: MessageTemplateKind): MessageRenderResponse {
        const presentation = super.resolve(message, templateKind).presentation;
        return { component: this.markdownComponent, presentation: {
            ...presentation,
            roleLabel: '',
            itemStyle: (theme, selected) => ({
                ...presentation.itemStyle(theme, selected),
                margin: '0'
            })
        } };
    }
}

@Injectable()
export class PartialRenderer extends FamilyMessageRenderer {
    constructor(@Inject(AGENT_CONSOLE_MARKDOWN_COMPONENT) private markdownComponent: Type<any>) { super(); }
    override resolve(message: AgentMessage, templateKind: MessageTemplateKind): MessageRenderResponse {
        return { ...super.resolve(message, templateKind), component: this.markdownComponent };
    }
}

@Injectable()
export class PreambleRenderer extends FamilyMessageRenderer {
    constructor(@Inject(AGENT_CONSOLE_MARKDOWN_COMPONENT) private markdownComponent: Type<any>) { super(); }
    override resolve(message: AgentMessage, templateKind: MessageTemplateKind): MessageRenderResponse {
        const response = super.resolve(message, templateKind);
        // Preamble is ordinary assistant prose; a `Context ·` label made the
        // same speaker read as two authors (opencode parity).
        return { component: this.markdownComponent, presentation: { ...response.presentation, roleLabel: '' } };
    }
}

@Injectable()
export class DecisionMessageRenderer extends FamilyMessageRenderer {
    override resolve(message: AgentMessage, templateKind: MessageTemplateKind): MessageRenderResponse {
        const response = super.resolve(message, templateKind);
        return { ...response, presentation: { ...response.presentation, roleLabel: 'Decision · ' } };
    }
}

@Injectable()
export class ArtifactMessageRenderer extends FamilyMessageRenderer {
}

type KindRendererTone = 'muted' | 'accent' | 'attention' | 'error';

/** IoC route handler for one semantic content kind. */
export abstract class KindRenderer extends MessageRenderer {
    constructor(@Optional() @Inject(TranslatorService) protected translator?: TranslatorService) { super(); }
    abstract readonly kind: ContentKind;
    abstract readonly label: string;
    abstract readonly component: Type<any>;
    readonly tone: KindRendererTone = 'muted';

    resolve(_message: AgentMessage, templateKind: MessageTemplateKind): MessageRenderResponse {
        const builtin = resolveBuiltinMessageRenderer(templateKind);
        return { component: this.component, presentation: {
            ...builtin,
            roleLabel: this.label === defaultTimelineLabel(this.kind) ? formatUiLabel(this.translator, `agent.timeline.${this.kind}`, this.label) : this.label,
            roleStyle: theme => ({
                ...styleTextToObject(this.tone === 'error' ? theme.statusErrorValue
                    : this.tone === 'attention' ? theme.statusBusyValue
                        : this.tone === 'accent' ? theme.toolsAccent : theme.statusLabel),
                ...(this.tone === 'muted' ? {} : { 'font-weight': 'bold' })
            }),
            itemStyle: (theme, selected) => ({ ...builtin.itemStyle(theme, selected), margin: '0' })
        } };
    }
}

@Injectable()
export class ThoughtMessageRenderer extends KindRenderer {
    readonly kind = 'thought' as const;
    readonly label = 'Thought · ';
    readonly component = ThoughtTemplate;
}

@Injectable()
export class ToolMessageRenderer extends KindRenderer {
    readonly kind = 'tool' as const;
    readonly label = 'Tool · ';
    readonly component = ToolTemplate;
}

@Injectable()
export class ActivityMessageRenderer extends KindRenderer {
    readonly kind = 'activity' as const;
    readonly label = 'Activity · ';
    readonly component = ActivityTemplate;
}

@Injectable()
export class CommandMessageRenderer extends KindRenderer {
    readonly kind = 'command' as const;
    readonly label = '$ ';
    readonly component = CommandTemplate;
}

@Injectable()
export class PlanMessageRenderer extends KindRenderer {
    readonly kind = 'plan' as const;
    // opencode's todo block is titled by its content (`# Todos`), not a role label.
    readonly label = '';
    readonly component = PlanTemplate;
    override readonly tone = 'accent' as const;
}

@Injectable()
export class FilesMessageRenderer extends KindRenderer {
    readonly kind = 'file-change' as const;
    readonly label = 'Files · ';
    readonly component = FilesTemplate;
    override readonly tone = 'accent' as const;
}

@Injectable()
export class QuestionMessageRenderer extends KindRenderer {
    readonly kind = 'question' as const;
    readonly label = 'Question · ';
    readonly component = QuestionTemplate;
    override readonly tone = 'attention' as const;
}

@Injectable()
export class ApprovalMessageRenderer extends KindRenderer {
    readonly kind = 'approval' as const;
    readonly label = 'Approval · ';
    readonly component = ApprovalTemplate;
    override readonly tone = 'attention' as const;
}

@Injectable()
export class ErrorMessageRenderer extends KindRenderer {
    readonly kind = 'error' as const;
    readonly label = 'Error · ';
    readonly component = ErrorTemplate;
    override readonly tone = 'error' as const;
}

@Injectable()
export class DiagnosticMessageRenderer extends FamilyMessageRenderer {
    constructor(@Optional() @Inject(TranslatorService) private translator?: TranslatorService) { super(); }

    resolve(message: AgentMessage, templateKind: MessageTemplateKind): MessageRenderResponse {
        const builtin = resolveBuiltinMessageRenderer(templateKind);
        const metadata = message.metadata || {};
        const kind = presentSessionContent(message).kind;
        const text = (kind: string, fallback: string) => formatUiLabel(this.translator, `agent.timeline.${kind}`, fallback);
        const labels: Partial<Record<ContentKind, string>> = {
            error: text('error', 'Error · '), warning: text('warning', 'Warning · '), cancelled: text('cancelled', 'Cancelled · '),
            system: text('system', 'System · '), event: text('event', 'Event · ')
        };
        return { component: kind === 'error' || kind === 'warning' ? ErrorTemplate : SystemTemplate, presentation: {
            ...builtin,
            roleLabel: metadata.backgroundSummary === true ? 'Background · ' : labels[kind] || 'Diagnostic · ',
            roleStyle: theme => styleTextToObject(
                kind === 'error' ? theme.statusErrorValue
                    : kind === 'warning' ? theme.statusBusyValue : theme.statusLabel
            ),
            itemStyle: (theme, selected) => ({
                ...builtin.itemStyle(theme, selected),
                margin: '0.35em 0'
            })
        } };
    }
}

@Injectable()
export class AttachmentRenderer extends FamilyMessageRenderer {}

const agentConsoleMessageRenderers: ResolvedMessageRenderer[] = [
    {
        templateKind: 'error',
        roleLabel: resolveMessageRoleLabel('error'),
        roleStyle: theme => resolveMessageRoleStyle(theme, 'error'),
        itemStyle: (theme, rowSelected) => resolveMessageRowStyle(theme, rowSelected, theme.messagesShell, 'error'),
        lead: () => '',
        continuationLead: () => ''
    },
    {
        templateKind: 'tool',
        roleLabel: resolveMessageRoleLabel('tool'),
        roleStyle: theme => resolveMessageRoleStyle(theme, 'tool'),
        itemStyle: (theme, rowSelected) => resolveMessageRowStyle(theme, rowSelected, theme.messagesShell, 'tool'),
        lead: () => '',
        continuationLead: () => ''
    },
    {
        templateKind: 'assistant',
        roleLabel: resolveMessageRoleLabel('assistant'),
        roleStyle: theme => resolveMessageRoleStyle(theme, 'assistant'),
        itemStyle: (theme, rowSelected) => resolveMessageRowStyle(theme, rowSelected, theme.messagesShell, 'assistant'),
        lead: () => '',
        continuationLead: () => ''
    },
    {
        templateKind: 'user',
        roleLabel: resolveMessageRoleLabel('user'),
        roleStyle: theme => resolveMessageRoleStyle(theme, 'user'),
        itemStyle: (theme, rowSelected) => resolveMessageRowStyle(theme, rowSelected, theme.messagesUser, 'user'),
        lead: () => '',
        continuationLead: () => ''
    },
    {
        templateKind: 'planTodo',
        roleLabel: '',
        roleStyle: theme => styleTextToObject(theme.toolsAccent),
        itemStyle: (theme, rowSelected) => resolveMessageRowStyle(theme, rowSelected, theme.messagesShell, 'system'),
        lead: () => '',
        continuationLead: () => ''
    },
    {
        templateKind: 'fileChange',
        roleLabel: 'Δ ',
        roleStyle: theme => styleTextToObject(theme.toolsAccent),
        itemStyle: (theme, rowSelected) => resolveMessageRowStyle(theme, rowSelected, theme.messagesShell, 'system'),
        lead: () => '',
        continuationLead: () => '  '
    },
    {
        templateKind: 'timelineBoundary',
        roleLabel: '├ ',
        roleStyle: theme => ({
            ...styleTextToObject(theme.toolsAccent),
            'font-weight': 'bold'
        }),
        itemStyle: (theme, rowSelected) => ({
            ...resolveMessageRowStyle(theme, rowSelected, theme.messagesShell, 'system'),
            'font-weight': 'bold',
            margin: '0'
        }),
        lead: () => '',
        continuationLead: () => ''
    },
    {
        templateKind: 'timelineHeader',
        roleLabel: '┌ ',
        roleStyle: theme => styleTextToObject(theme.statusTitle),
        itemStyle: (theme, rowSelected) => ({
            ...resolveMessageRowStyle(theme, rowSelected, theme.messagesShell, 'system'),
            margin: '0'
        }),
        lead: () => '',
        continuationLead: () => ''
    },
    {
        templateKind: 'timelineFooter',
        roleLabel: '└ ',
        roleStyle: theme => styleTextToObject(theme.statusTitle),
        itemStyle: (theme, rowSelected) => ({
            ...resolveMessageRowStyle(theme, rowSelected, theme.messagesShell, 'system'),
            margin: '0'
        }),
        lead: () => '',
        continuationLead: () => ''
    },
    {
        templateKind: 'timelineCollapsed',
        roleLabel: '⋮ ',
        roleStyle: theme => styleTextToObject(theme.statusTitle),
        itemStyle: (theme, rowSelected) => ({
            ...resolveMessageRowStyle(theme, rowSelected, theme.messagesShell, 'system'),
            margin: '0'
        }),
        lead: () => '',
        continuationLead: () => ''
    },
    {
        templateKind: 'system',
        roleLabel: resolveMessageRoleLabel('system'),
        roleStyle: theme => resolveMessageRoleStyle(theme, 'system'),
        itemStyle: (theme, rowSelected) => resolveMessageRowStyle(theme, rowSelected, theme.messagesShell, 'system'),
        lead: () => '',
        continuationLead: () => ''
    }
];


export function resolveBuiltinMessageRenderer(templateKind: MessageTemplateKind): ResolvedMessageRenderer {
    return agentConsoleMessageRenderers.find(renderer => renderer.templateKind === templateKind)
        || agentConsoleMessageRenderers[agentConsoleMessageRenderers.length - 1];
}

function resolveMessageRowStyle(
    theme: Theme,
    rowSelected: boolean,
    baseStyleText: string,
    templateKind: MessageTemplateKind
): Record<string, string> {
    const rowStyleText = rowSelected
        ? theme.messagesSelected
        : templateKind === 'user'
            ? baseStyleText
            : '';
    return {
        padding: '0.6em 1ch',
        display: 'block',
        'box-sizing': 'border-box',
        'white-space': 'normal',
        'overflow-wrap': 'anywhere',
        margin: '0 0 0.25em 0',
        ...(rowStyleText ? styleTextToObject(rowStyleText) : {})
    };
}
