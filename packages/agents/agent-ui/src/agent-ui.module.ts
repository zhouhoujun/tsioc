import { Module } from '@tsdi/ioc';
import { TransformModule } from '@tsdi/core';import { ComponentsModule } from '@tsdi/components';
import { BaseComponentsModule, UI_I18N } from '@tsdi/components/ui/common';
import { ToastModule, ToastService } from '@tsdi/components/ui/toast';
import { TAB_BAR_SOURCE, TabBarModule } from '@tsdi/components/ui/tab-bar';
import { TabsModule } from '@tsdi/components/ui/tabs';
import { DialogModule } from '@tsdi/components/ui/dialog';
import { SelectModule } from '@tsdi/components/ui/select';
import { ListModule } from '@tsdi/components/ui/list';
import { PanelModule } from '@tsdi/components/ui/panel';
import { KeymapPanelModule } from '@tsdi/components/ui/keymap';
import { StatusListModule } from '@tsdi/components/ui/status-list';
import { MarkdownModule } from '@tsdi/components/ui/markdown';

import { AgentModule } from '@tsdi/agent';
import { I18nModule, I18N_PROVIDERS, TranslatorService } from '@tsdi/i18n';
import { getGlobalProcess } from './global-process';
import { agentUiChinese, agentUiEnglish, formatAgentUiLabel } from './agent-ui.i18n';
import { AgentConsoleEventBridge } from './AgentConsoleEventBridge';
import { AgentConsolePathProvider } from './AgentConsolePathProvider';

function resolveDefaultLocale(): string {
    const env = getGlobalProcess()?.env || {};
    const lang = String(env.LANG || env.LC_ALL || '').toLowerCase();
    return /^zh|_cn/i.test(lang) ? 'zh-CN' : 'en';
}
import { AgentConsoleInputHistoryStore } from './AgentConsoleInputHistoryStore';
import { AgentConsoleWorkspaceMentionsProvider } from './AgentConsoleWorkspaceMentions';
import { AgentConsoleKeymap, AgentConsoleKeymapStore } from './AgentConsoleKeymap';
import { AgentConsoleRawModeStore } from './AgentConsoleRawMode';
import { AgentConsoleSettingsStore } from './AgentConsoleSettingsStore';
import { AgentConsoleStashStore } from './AgentConsoleStash';
import { AgentConsoleThemeStore } from './AgentConsoleTheme';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';
import { AgentConsoleSessionService } from './AgentConsoleSessionService';
import { AgentConsoleSessionTabsSource } from './AgentConsoleSessionTabsSource';
import { AgentConsoleTranscriptLayoutResolver, DefaultAgentConsoleTranscriptLayoutResolver } from './AgentConsoleTranscriptLayout';
import {
    AGENT_CONSOLE_MESSAGE_RENDERER_ROUTES,
    AgentConsoleAnswerRenderer,
    AgentConsoleApprovalMessageRenderer,
    AgentConsoleAttachmentRenderer,
    AgentConsoleArtifactMessageRenderer,
    AgentConsoleCommandMessageRenderer,
    AgentConsolePreambleRenderer,
    AgentConsolePartialRenderer,
    AgentConsoleDecisionMessageRenderer,
    AgentConsoleDiagnosticMessageRenderer,
    AgentConsoleErrorMessageRenderer,
    AgentConsoleFilesMessageRenderer,
    AgentConsoleMessageRendererRegistry,
    AgentConsolePlanMessageRenderer,
    AgentConsoleQuestionMessageRenderer,
    AgentConsoleThoughtMessageRenderer,
    AgentConsoleToolMessageRenderer,
    AgentConsoleActivityMessageRenderer
    , AgentConsoleUserRenderer
} from './AgentConsoleMessageRenderers';
import { AgentConsoleComponent } from './AgentConsoleComponent';
import { AgentWorkbenchComponent } from './AgentWorkbenchComponent';
import { AgentWorkbenchTabBarComponent } from './AgentWorkbenchTabBarComponent';
import { AgentReviewToolbarComponent } from './AgentReviewToolbarComponent';
import { AgentTeamsComponent } from './AgentTeamsComponent';
import { AgentAutomationsComponent } from './AgentAutomationsComponent';
import { AgentCommandPaletteComponent } from './AgentCommandPaletteComponent';
import { AgentHomeComponent } from './AgentHomeComponent';
import { AgentDirectoryPickerComponent } from './AgentDirectoryPickerComponent';
import { AgentProjectMenuComponent } from './AgentProjectMenuComponent';
import { AgentWorkspaceFilesComponent } from './AgentWorkspaceFilesComponent';
import { AgentWorkspaceFileEditorViewComponent, AgentWorkspaceFilePreviewViewComponent } from './AgentWorkspaceFileViews';
import { AgentConsoleWorkbenchHostComponent } from './AgentConsoleWorkbenchHostComponent';
import { CssVariablesDirective } from '@tsdi/components/ui/common';
import { MessageRowModule } from '@tsdi/components/ui/message-row';
import { InputModule } from '@tsdi/components/ui/input';
import {
    AgentConsoleActivityPanelComponent,
    AgentConsoleBrandPanelComponent,
    AgentConsoleCommandOutputsPanelComponent,
    AgentConsoleInputPanelComponent,
    AgentConsoleAssistantMessageItemComponent,
    AgentConsoleApprovalsPanelComponent,
    AgentConsoleMessagePanelComponent,
    AgentConsoleMessageLineComponent,
    AgentConsoleMessagesPanelComponent,
    AgentConsoleErrorMessageItemComponent,
    AgentConsoleSelectPanelComponent,
    AgentConsoleCommandDialogPanelComponent,
    AgentConsoleWhichKeyPanelComponent,
    AgentConsoleHealthPopoverComponent,
    AgentConsolePendingQuestionPanelComponent,
    AgentConsoleSettingsCenterPanelComponent,
    AgentConsoleProjectSettingsPanelComponent,
    AgentConsoleSessionsPanelComponent,
    AgentConsoleStatusPanelComponent,
    AgentConsoleTasksPanelComponent,
    AgentConsoleJobsPanelComponent,
    AgentConsoleSystemMessageItemComponent,
    AgentConsoleTextOverlayPanelComponent,
    AgentConsoleToolRunsPanelComponent,
    AgentConsoleToolsPanelComponent,
    AgentConsoleToolMessageItemComponent,
    AgentConsoleUserMessageItemComponent,
    AgentConsoleWorkingPanelComponent
} from './AgentConsolePanels';
import { AgentConsoleComposerMetaComponent } from './AgentConsoleComposerMeta';
import {
    AgentConsoleTimelineEventPanelComponent,
    AgentConsoleReviewPanelComponent,
    AgentConsoleGitSnapshotPanelComponent
} from './AgentConsoleDetailPanels';
import {
    AgentConsoleApprovalTemplate, AgentConsoleCommandTemplate, AgentConsoleErrorTemplate,
    AgentConsoleFilesTemplate, AgentConsolePlanTemplate, AgentConsoleQuestionTemplate,
    AgentConsoleMarkdownComponent, AgentConsoleSystemTemplate, AgentConsoleThoughtTemplate,
    AgentConsoleToolTemplate, AgentConsoleUserTemplate, AgentConsoleRoutedLineComponent,
    AgentConsoleRoutedTokensComponent
} from './AgentConsoleMessageTemplates';
import { AGENT_CONSOLE_MARKDOWN_COMPONENT } from './AgentConsoleMessageComponents';

/**
 * `AgentModule` is the real Node module; the browser build aliases
 * `@tsdi/agent` to `web-entry`, whose `AgentModule` is an empty placeholder.
 */
@Module({
    imports: [
        ComponentsModule,
        BaseComponentsModule,
        TabBarModule,
        TabsModule,
        DialogModule,
        ToastModule,
        SelectModule,
        ListModule,
        PanelModule,
        KeymapPanelModule,
        StatusListModule,
        MarkdownModule,
        MessageRowModule,
        InputModule,
        TransformModule,
        AgentModule,
        I18nModule.withLocales({
            en: agentUiEnglish,
            'zh-CN': agentUiChinese
        }, resolveDefaultLocale())
    ],
    bootstrap: [
        AgentConsoleComponent
    ],
    declarations: [
        AgentConsoleComponent,
        AgentWorkbenchComponent,
        AgentWorkbenchTabBarComponent,
        AgentReviewToolbarComponent,
        AgentTeamsComponent,
        AgentAutomationsComponent,
        AgentCommandPaletteComponent,
        AgentHomeComponent,
        AgentDirectoryPickerComponent,
        AgentProjectMenuComponent,
        AgentWorkspaceFilesComponent,
        AgentWorkspaceFileEditorViewComponent,
        AgentWorkspaceFilePreviewViewComponent,
        AgentConsoleWorkbenchHostComponent,
        CssVariablesDirective,
        AgentConsoleBrandPanelComponent,
        AgentConsoleCommandOutputsPanelComponent,
        AgentConsoleStatusPanelComponent,
        AgentConsoleComposerMetaComponent,
        AgentConsoleInputPanelComponent,
        AgentConsoleWorkingPanelComponent,
        AgentConsoleSessionsPanelComponent,
        AgentConsoleTasksPanelComponent,
        AgentConsoleJobsPanelComponent,
        AgentConsoleApprovalsPanelComponent,
        AgentConsoleToolsPanelComponent,
        AgentConsoleToolRunsPanelComponent,
        AgentConsoleTextOverlayPanelComponent,
        AgentConsolePendingQuestionPanelComponent,
        AgentConsoleSettingsCenterPanelComponent,
        AgentConsoleProjectSettingsPanelComponent,
            AgentConsoleMessageLineComponent,
        AgentConsoleRoutedTokensComponent,
        AgentConsoleRoutedLineComponent,
        AgentConsoleUserTemplate,
        AgentConsoleMarkdownComponent,
        AgentConsoleThoughtTemplate,
        AgentConsoleToolTemplate,
        AgentConsoleCommandTemplate,
        AgentConsolePlanTemplate,
        AgentConsoleFilesTemplate,
        AgentConsoleQuestionTemplate,
        AgentConsoleApprovalTemplate,
        AgentConsoleErrorTemplate,
        AgentConsoleSystemTemplate,
        AgentConsoleUserMessageItemComponent,
        AgentConsoleAssistantMessageItemComponent,
        AgentConsoleToolMessageItemComponent,
        AgentConsoleErrorMessageItemComponent,
            AgentConsoleSystemMessageItemComponent,
        AgentConsoleMessagesPanelComponent,
        AgentConsoleMessagePanelComponent,
        AgentConsoleTimelineEventPanelComponent,
        AgentConsoleReviewPanelComponent,
        AgentConsoleGitSnapshotPanelComponent,
        AgentConsoleActivityPanelComponent,
        AgentConsoleSelectPanelComponent,
        AgentConsoleCommandDialogPanelComponent,
        AgentConsoleWhichKeyPanelComponent,
        AgentConsoleHealthPopoverComponent
    ],
    providers: [
        ...I18N_PROVIDERS,
        {
            provide: UI_I18N,
            useFactory: (translator: TranslatorService) => ({
                translate: (key: string, params?: Record<string, any>) =>
                    formatAgentUiLabel(translator, key, key, params)
            }),
            deps: [TranslatorService]
        },
        AgentConsoleSessionState,
        AgentConsoleSessionService,
        AgentConsoleSessionTabsSource,
        { provide: TAB_BAR_SOURCE, useClass: AgentConsoleSessionTabsSource },
        ToastService,
        { provide: AgentConsoleTranscriptLayoutResolver, useClass: DefaultAgentConsoleTranscriptLayoutResolver },
        AgentConsoleMessageRendererRegistry,
        { provide: AGENT_CONSOLE_MARKDOWN_COMPONENT, useValue: AgentConsoleMarkdownComponent },
        AgentConsoleUserRenderer,
        AgentConsoleAnswerRenderer,
        AgentConsolePartialRenderer,
        AgentConsolePreambleRenderer,
        AgentConsoleDecisionMessageRenderer,
        AgentConsoleArtifactMessageRenderer,
        AgentConsoleAttachmentRenderer,
        AgentConsoleDiagnosticMessageRenderer,
        AgentConsoleThoughtMessageRenderer,
        AgentConsoleToolMessageRenderer,
        AgentConsoleActivityMessageRenderer,
        AgentConsoleCommandMessageRenderer,
        AgentConsolePlanMessageRenderer,
        AgentConsoleFilesMessageRenderer,
        AgentConsoleQuestionMessageRenderer,
        AgentConsoleApprovalMessageRenderer,
        AgentConsoleErrorMessageRenderer,
        {
            provide: AGENT_CONSOLE_MESSAGE_RENDERER_ROUTES,
            useValue: {
                user: AgentConsoleUserRenderer,
                'assistant-final': AgentConsoleAnswerRenderer,
                'assistant-partial': AgentConsolePartialRenderer,
                'assistant-preamble': AgentConsolePreambleRenderer,
                thought: AgentConsoleThoughtMessageRenderer,
                tool: AgentConsoleToolMessageRenderer,
                activity: AgentConsoleActivityMessageRenderer,
                command: AgentConsoleCommandMessageRenderer,
                event: AgentConsoleDiagnosticMessageRenderer,
                question: AgentConsoleQuestionMessageRenderer,
                approval: AgentConsoleApprovalMessageRenderer,
                plan: AgentConsolePlanMessageRenderer,
                'file-change': AgentConsoleFilesMessageRenderer,
                attachment: AgentConsoleAttachmentRenderer,
                error: AgentConsoleErrorMessageRenderer,
                warning: AgentConsoleDiagnosticMessageRenderer,
                cancelled: AgentConsoleDiagnosticMessageRenderer,
                system: AgentConsoleDiagnosticMessageRenderer
            }
        },
        AgentConsoleEventBridge,
        AgentConsolePathProvider,
        AgentConsoleInputHistoryStore,
        AgentConsoleWorkspaceMentionsProvider,
        AgentConsoleKeymap,
        AgentConsoleKeymapStore,
        AgentConsoleRawModeStore,
        AgentConsoleSettingsStore,
        AgentConsoleStashStore,
        AgentConsoleThemeStore
    ],
    exports: [
        AgentConsoleComponent,
        AgentWorkbenchComponent,
        AgentWorkbenchTabBarComponent,
        AgentReviewToolbarComponent,
        AgentTeamsComponent,
        AgentAutomationsComponent,
        AgentCommandPaletteComponent,
        AgentHomeComponent,
        AgentDirectoryPickerComponent,
        AgentProjectMenuComponent,
        AgentWorkspaceFilesComponent,
        AgentWorkspaceFileEditorViewComponent,
        AgentWorkspaceFilePreviewViewComponent,
        AgentConsoleWorkbenchHostComponent,
        CssVariablesDirective,
        AgentConsoleBrandPanelComponent,
        AgentConsoleCommandOutputsPanelComponent,
        AgentConsoleStatusPanelComponent,
        AgentConsoleComposerMetaComponent,
        AgentConsoleInputPanelComponent,
        AgentConsoleWorkingPanelComponent,
        AgentConsoleSessionsPanelComponent,
        AgentConsoleTasksPanelComponent,
        AgentConsoleJobsPanelComponent,
        AgentConsoleApprovalsPanelComponent,
        AgentConsoleToolsPanelComponent,
        AgentConsoleToolRunsPanelComponent,
        AgentConsoleTextOverlayPanelComponent,
        AgentConsolePendingQuestionPanelComponent,
        AgentConsoleSettingsCenterPanelComponent,
        AgentConsoleProjectSettingsPanelComponent,
            AgentConsoleMessageLineComponent,
        AgentConsoleRoutedTokensComponent,
        AgentConsoleRoutedLineComponent,
        AgentConsoleUserTemplate,
        AgentConsoleMarkdownComponent,
        AgentConsoleThoughtTemplate,
        AgentConsoleToolTemplate,
        AgentConsoleCommandTemplate,
        AgentConsolePlanTemplate,
        AgentConsoleFilesTemplate,
        AgentConsoleQuestionTemplate,
        AgentConsoleApprovalTemplate,
        AgentConsoleErrorTemplate,
        AgentConsoleSystemTemplate,
        AgentConsoleUserMessageItemComponent,
        AgentConsoleAssistantMessageItemComponent,
        AgentConsoleToolMessageItemComponent,
        AgentConsoleErrorMessageItemComponent,
            AgentConsoleSystemMessageItemComponent,
        AgentConsoleMessagesPanelComponent,
        AgentConsoleMessagePanelComponent,
        AgentConsoleTimelineEventPanelComponent,
        AgentConsoleReviewPanelComponent,
        AgentConsoleGitSnapshotPanelComponent,
        AgentConsoleActivityPanelComponent,
        AgentConsoleSelectPanelComponent,
        AgentConsoleCommandDialogPanelComponent,
        AgentConsoleWhichKeyPanelComponent,
        AgentConsoleHealthPopoverComponent,
        AgentConsoleSessionState,
        AgentConsoleSessionService,
        AgentConsoleMessageRendererRegistry,
        AgentConsoleEventBridge,
        AgentConsoleInputHistoryStore,
        AgentConsoleWorkspaceMentionsProvider,
        AgentConsoleKeymap,
        AgentConsoleKeymapStore,
        AgentConsoleSettingsStore,
        AgentConsoleStashStore,
        AgentConsoleThemeStore
    ]
})
export class AgentUiModule {
}
