import { Module } from '@tsdi/ioc';
import { WorkflowServiceRegistry } from './plugins/service-registry';
import { WorkflowPluginRegistry } from './plugins/plugin-registry';
import { AopModule } from '@tsdi/aop';
import { ComponentsModule } from '@tsdi/components';
import { BaseComponentsModule } from '@tsdi/components/ui/common';
import { TabBarModule } from '@tsdi/components/ui/tab-bar';
import { AccordionModule } from '@tsdi/components/ui/accordion';
import { MenuBarModule } from '@tsdi/components/ui/menu-bar';
import { IconModule } from '@tsdi/components/ui/icon';
import { DYNAMIC_FORM_WIDGETS, DynamicFormModule } from '@tsdi/components/ui/dynamic-form';
import { WorkflowReferenceWidgetComponent } from './visual/components/workflow-reference-widget';
import { WorkflowReferenceMultiWidgetComponent } from './visual/components/workflow-reference-multi-widget';
import { WorkflowTypedValueWidgetComponent } from './visual/components/workflow-typed-value-widget';
import { WorkspaceLayoutModule } from '@tsdi/components/ui/layout';
import { EmptyStateModule } from '@tsdi/components/ui/empty-state';
import { StatModule } from '@tsdi/components/ui/stat';
import { BadgeModule } from '@tsdi/components/ui/badge';
import { ButtonModule } from '@tsdi/components/ui/button';
import { DataTableModule } from '@tsdi/components/ui/data-table';
import { BreadcrumbModule } from '@tsdi/components/ui/breadcrumb';
import { KeymapPanelModule } from '@tsdi/components/ui/keymap';
import { ToastModule } from '@tsdi/components/ui/toast';
import { ProgressModule } from '@tsdi/components/ui/progress';
import { FormsModule } from '@tsdi/components/forms';
import {
    VisualWorkflowService,
    VisualWorkflowBuilder,
    WorkflowNodeRegistry,
    WorkflowDesignerI18nModule,
    WorkflowToolbarComponent,
    WorkflowPaletteComponent,
    WorkflowCanvasComponent,
    WorkflowInspectorComponent,
    WorkflowRunHistoryComponent,
    WorkflowRunLogComponent,
    WorkflowLibraryComponent,
    WorkflowCredentialPanelComponent,
    WorkflowAuditPanelComponent,
    WorkflowMetricsPanelComponent,
    WorkflowDeploymentsPanelComponent,
    WorkflowSettingsPanelComponent,
    WorkflowEnvEditorComponent,
    WorkflowPublishPanelComponent,
    WorkflowExpressionPanelComponent,
    WorkflowRenamePanelComponent,
    WorkflowVersionPanelComponent,
    WorkflowDesignerComponent,
    WorkflowDesignerPreviewComponent,
    WorkflowConfigDialogComponent,
    WorkflowConfigNodesComponent,
    WorkflowGroupSettingsComponent,
    WorkflowManagementMenuComponent
} from './visual';

/**
 * Slim module for embedding the visual workflow designer in a browser product.
 *
 * It contains the designer UI, the generic visual execution engine and the
 * shared component/form/AOP infrastructure. The full `WorkflowModule` keeps
 * declaring every Activity class for server-side workflow authors; product
 * shells that only run registry-defined visual nodes use this module to keep
 * browser payloads small.
 */
@Module({
    imports: [
        AopModule,
        ComponentsModule,
        BaseComponentsModule,
        TabBarModule,
        AccordionModule,
        MenuBarModule,
        IconModule,
        DynamicFormModule,
        WorkspaceLayoutModule,
        EmptyStateModule,
        StatModule,
        BadgeModule,
        ButtonModule,
        DataTableModule,
        BreadcrumbModule,
        KeymapPanelModule,
        ToastModule,
        ProgressModule,
        FormsModule,
        WorkflowDesignerI18nModule
    ],
    providers: [
        VisualWorkflowService,
        VisualWorkflowBuilder,
        WorkflowNodeRegistry,
        WorkflowServiceRegistry,
        WorkflowPluginRegistry,
        { provide: DYNAMIC_FORM_WIDGETS, useValue: [
            { type: 'workflow-reference', component: WorkflowReferenceWidgetComponent },
            { type: 'workflow-reference-multi', component: WorkflowReferenceMultiWidgetComponent },
            { type: 'workflow-typed-value', component: WorkflowTypedValueWidgetComponent }
        ] }
    ],
    declarations: [
        WorkflowToolbarComponent,
        WorkflowPaletteComponent,
        WorkflowCanvasComponent,
        WorkflowInspectorComponent,
        WorkflowRunHistoryComponent,
        WorkflowRunLogComponent,
        WorkflowLibraryComponent,
        WorkflowCredentialPanelComponent,
        WorkflowAuditPanelComponent,
        WorkflowMetricsPanelComponent,
        WorkflowDeploymentsPanelComponent,
        WorkflowSettingsPanelComponent,
        WorkflowEnvEditorComponent,
        WorkflowPublishPanelComponent,
        WorkflowExpressionPanelComponent,
        WorkflowRenamePanelComponent,
        WorkflowVersionPanelComponent,
        WorkflowDesignerPreviewComponent,
        WorkflowConfigDialogComponent,
        WorkflowConfigNodesComponent,
        WorkflowGroupSettingsComponent,
        WorkflowManagementMenuComponent,
        WorkflowDesignerComponent
    ],
    exports: [
        AopModule,
        ComponentsModule,
        BaseComponentsModule,
        TabBarModule,
        AccordionModule,
        MenuBarModule,
        IconModule,
        DynamicFormModule,
        WorkspaceLayoutModule,
        FormsModule,
        WorkflowDesignerI18nModule,
        VisualWorkflowService,
        VisualWorkflowBuilder,
        WorkflowNodeRegistry,
        WorkflowServiceRegistry,
        WorkflowPluginRegistry,
        WorkflowToolbarComponent,
        WorkflowPaletteComponent,
        WorkflowCanvasComponent,
        WorkflowInspectorComponent,
        WorkflowRunHistoryComponent,
        WorkflowRunLogComponent,
        WorkflowLibraryComponent,
        WorkflowCredentialPanelComponent,
        WorkflowAuditPanelComponent,
        WorkflowMetricsPanelComponent,
        WorkflowDeploymentsPanelComponent,
        WorkflowSettingsPanelComponent,
        WorkflowEnvEditorComponent,
        WorkflowPublishPanelComponent,
        WorkflowExpressionPanelComponent,
        WorkflowRenamePanelComponent,
        WorkflowVersionPanelComponent,
        WorkflowDesignerPreviewComponent,
        WorkflowConfigDialogComponent,
        WorkflowConfigNodesComponent,
        WorkflowGroupSettingsComponent,
        WorkflowManagementMenuComponent,
        WorkflowDesignerComponent
    ]
})
export class WorkflowDesignerModule { }
