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
import { agentUiChinese, agentUiEnglish, formatUiLabel } from './agent-ui.i18n';
import { RemoteEventBridge } from './RemoteEventBridge';
import { PathProvider } from './PathProvider';

function resolveDefaultLocale(): string {
    const env = getGlobalProcess()?.env || {};
    const lang = String(env.LANG || env.LC_ALL || '').toLowerCase();
    return /^zh|_cn/i.test(lang) ? 'zh-CN' : 'en';
}
import { InputHistoryStore } from './InputHistoryStore';
import { WorkspaceMentionsProvider } from './WorkspaceMentions';
import { Keymap, KeymapStore } from './Keymap';
import { RawModeStore } from './RawMode';
import { SettingsStore } from './SettingsStore';
import { StashStore } from './Stash';
import { ThemeStore } from './Theme';
import { AgentSessionState } from './AgentSessionState';
import { SessionService } from './SessionService';
import { SessionTabsSource } from './SessionTabsSource';
import { TranscriptLayoutResolver, DefaultTranscriptLayoutResolver } from './TranscriptLayout';
import {
    AGENT_CONSOLE_MESSAGE_RENDERER_ROUTES,
    AnswerRenderer,
    ApprovalMessageRenderer,
    AttachmentRenderer,
    ArtifactMessageRenderer,
    CommandMessageRenderer,
    PreambleRenderer,
    PartialRenderer,
    DecisionMessageRenderer,
    DiagnosticMessageRenderer,
    ErrorMessageRenderer,
    FilesMessageRenderer,
    MessageRendererRegistry,
    PlanMessageRenderer,
    QuestionMessageRenderer,
    ThoughtMessageRenderer,
    ToolMessageRenderer,
    ActivityMessageRenderer
    , UserRenderer
} from './MessageRenderers';
import { AgentComponent } from './Component';
import { AgentWorkbench } from './Workbench';
import { WorkbenchTabBarComponent } from './WorkbenchTabBarComponent';
import { ReviewToolbarComponent } from './ReviewToolbarComponent';
import { TeamsComponent } from './TeamsComponent';
import { AutomationsComponent } from './AutomationsComponent';
import { CommandPaletteComponent } from './CommandPaletteComponent';
import { HomeComponent } from './HomeComponent';
import { DirectoryPickerComponent } from './DirectoryPickerComponent';
import { ProjectMenuComponent } from './ProjectMenuComponent';
import { WorkspaceFilesComponent } from './WorkspaceFilesComponent';
import { WorkspaceFileEditorViewComponent, WorkspaceFilePreviewViewComponent } from './WorkspaceFileViews';
import { WorkbenchHostComponent } from './WorkbenchHostComponent';
import { WorkbenchComponent } from './WorkbenchComponent';
import { CssVariablesDirective } from '@tsdi/components/ui/common';
import { MessageRowModule } from '@tsdi/components/ui/message-row';
import { InputModule } from '@tsdi/components/ui/input';
import {
    ActivityPanelComponent,
    BrandPanelComponent,
    CommandOutputsPanelComponent,
    InputPanelComponent,
    AssistantMessageItemComponent,
    ApprovalsPanelComponent,
    MessagePanelComponent,
    MessageLineComponent,
    MessagesPanelComponent,
    ErrorMessageItemComponent,
    SelectPanelComponent,
    CommandDialogPanelComponent,
    WhichKeyPanelComponent,
    HealthPopoverComponent,
    PendingQuestionPanelComponent,
    SettingsCenterPanelComponent,
    ProjectSettingsPanelComponent,
    SessionsPanelComponent,
    StatusPanelComponent,
    TasksPanelComponent,
    JobsPanelComponent,
    SystemMessageItemComponent,
    TextOverlayPanelComponent,
    ToolRunsPanelComponent,
    ToolsPanelComponent,
    ToolMessageItemComponent,
    UserMessageItemComponent,
    WorkingPanelComponent
} from './Panels';
import { ComposerMetaComponent } from './ComposerMeta';
import {
    TimelineEventPanelComponent,
    ReviewPanelComponent,
    GitSnapshotPanelComponent
} from './DetailPanels';
import {
    ApprovalTemplate, CommandTemplate, ErrorTemplate,
    FilesTemplate, PlanTemplate, QuestionTemplate,
    MarkdownComponent, SystemTemplate, ThoughtTemplate,
    ToolTemplate, UserTemplate, RoutedLineComponent,
    RoutedTokensComponent
} from './MessageTemplates';
import { AGENT_CONSOLE_MARKDOWN_COMPONENT } from './MessageComponents';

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
        AgentComponent
    ],
    declarations: [
        AgentComponent,
        AgentWorkbench,
        WorkbenchTabBarComponent,
        ReviewToolbarComponent,
        TeamsComponent,
        AutomationsComponent,
        CommandPaletteComponent,
        HomeComponent,
        DirectoryPickerComponent,
        ProjectMenuComponent,
        WorkspaceFilesComponent,
        WorkspaceFileEditorViewComponent,
        WorkspaceFilePreviewViewComponent,
        WorkbenchHostComponent,
        WorkbenchComponent,
        CssVariablesDirective,
        BrandPanelComponent,
        CommandOutputsPanelComponent,
        StatusPanelComponent,
        ComposerMetaComponent,
        InputPanelComponent,
        WorkingPanelComponent,
        SessionsPanelComponent,
        TasksPanelComponent,
        JobsPanelComponent,
        ApprovalsPanelComponent,
        ToolsPanelComponent,
        ToolRunsPanelComponent,
        TextOverlayPanelComponent,
        PendingQuestionPanelComponent,
        SettingsCenterPanelComponent,
        ProjectSettingsPanelComponent,
            MessageLineComponent,
        RoutedTokensComponent,
        RoutedLineComponent,
        UserTemplate,
        MarkdownComponent,
        ThoughtTemplate,
        ToolTemplate,
        CommandTemplate,
        PlanTemplate,
        FilesTemplate,
        QuestionTemplate,
        ApprovalTemplate,
        ErrorTemplate,
        SystemTemplate,
        UserMessageItemComponent,
        AssistantMessageItemComponent,
        ToolMessageItemComponent,
        ErrorMessageItemComponent,
            SystemMessageItemComponent,
        MessagesPanelComponent,
        MessagePanelComponent,
        TimelineEventPanelComponent,
        ReviewPanelComponent,
        GitSnapshotPanelComponent,
        ActivityPanelComponent,
        SelectPanelComponent,
        CommandDialogPanelComponent,
        WhichKeyPanelComponent,
        HealthPopoverComponent
    ],
    providers: [
        ...I18N_PROVIDERS,
        {
            provide: UI_I18N,
            useFactory: (translator: TranslatorService) => ({
                translate: (key: string, params?: Record<string, any>) =>
                    formatUiLabel(translator, key, key, params)
            }),
            deps: [TranslatorService]
        },
        AgentSessionState,
        SessionService,
        SessionTabsSource,
        { provide: TAB_BAR_SOURCE, useClass: SessionTabsSource },
        ToastService,
        { provide: TranscriptLayoutResolver, useClass: DefaultTranscriptLayoutResolver },
        MessageRendererRegistry,
        { provide: AGENT_CONSOLE_MARKDOWN_COMPONENT, useValue: MarkdownComponent },
        UserRenderer,
        AnswerRenderer,
        PartialRenderer,
        PreambleRenderer,
        DecisionMessageRenderer,
        ArtifactMessageRenderer,
        AttachmentRenderer,
        DiagnosticMessageRenderer,
        ThoughtMessageRenderer,
        ToolMessageRenderer,
        ActivityMessageRenderer,
        CommandMessageRenderer,
        PlanMessageRenderer,
        FilesMessageRenderer,
        QuestionMessageRenderer,
        ApprovalMessageRenderer,
        ErrorMessageRenderer,
        {
            provide: AGENT_CONSOLE_MESSAGE_RENDERER_ROUTES,
            useValue: {
                user: UserRenderer,
                'assistant-final': AnswerRenderer,
                'assistant-partial': PartialRenderer,
                'assistant-preamble': PreambleRenderer,
                thought: ThoughtMessageRenderer,
                tool: ToolMessageRenderer,
                activity: ActivityMessageRenderer,
                command: CommandMessageRenderer,
                event: DiagnosticMessageRenderer,
                question: QuestionMessageRenderer,
                approval: ApprovalMessageRenderer,
                plan: PlanMessageRenderer,
                'file-change': FilesMessageRenderer,
                attachment: AttachmentRenderer,
                error: ErrorMessageRenderer,
                warning: DiagnosticMessageRenderer,
                cancelled: DiagnosticMessageRenderer,
                system: DiagnosticMessageRenderer
            }
        },
        RemoteEventBridge,
        PathProvider,
        InputHistoryStore,
        WorkspaceMentionsProvider,
        Keymap,
        KeymapStore,
        RawModeStore,
        SettingsStore,
        StashStore,
        ThemeStore
    ],
    exports: [
        AgentComponent,
        AgentWorkbench,
        WorkbenchTabBarComponent,
        ReviewToolbarComponent,
        TeamsComponent,
        AutomationsComponent,
        CommandPaletteComponent,
        HomeComponent,
        DirectoryPickerComponent,
        ProjectMenuComponent,
        WorkspaceFilesComponent,
        WorkspaceFileEditorViewComponent,
        WorkspaceFilePreviewViewComponent,
        WorkbenchHostComponent,
        WorkbenchComponent,
        CssVariablesDirective,
        BrandPanelComponent,
        CommandOutputsPanelComponent,
        StatusPanelComponent,
        ComposerMetaComponent,
        InputPanelComponent,
        WorkingPanelComponent,
        SessionsPanelComponent,
        TasksPanelComponent,
        JobsPanelComponent,
        ApprovalsPanelComponent,
        ToolsPanelComponent,
        ToolRunsPanelComponent,
        TextOverlayPanelComponent,
        PendingQuestionPanelComponent,
        SettingsCenterPanelComponent,
        ProjectSettingsPanelComponent,
            MessageLineComponent,
        RoutedTokensComponent,
        RoutedLineComponent,
        UserTemplate,
        MarkdownComponent,
        ThoughtTemplate,
        ToolTemplate,
        CommandTemplate,
        PlanTemplate,
        FilesTemplate,
        QuestionTemplate,
        ApprovalTemplate,
        ErrorTemplate,
        SystemTemplate,
        UserMessageItemComponent,
        AssistantMessageItemComponent,
        ToolMessageItemComponent,
        ErrorMessageItemComponent,
            SystemMessageItemComponent,
        MessagesPanelComponent,
        MessagePanelComponent,
        TimelineEventPanelComponent,
        ReviewPanelComponent,
        GitSnapshotPanelComponent,
        ActivityPanelComponent,
        SelectPanelComponent,
        CommandDialogPanelComponent,
        WhichKeyPanelComponent,
        HealthPopoverComponent,
        AgentSessionState,
        SessionService,
        MessageRendererRegistry,
        RemoteEventBridge,
        InputHistoryStore,
        WorkspaceMentionsProvider,
        Keymap,
        KeymapStore,
        SettingsStore,
        StashStore,
        ThemeStore
    ]
})
export class AgentUiModule {
}
