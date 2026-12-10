import { Attribute, Component, EventEmitter } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { Translator } from '@tsdi/i18n';
import { translateWorkflow } from '../i18n';
import { WorkflowNodeRegistry } from '../node-registry';
import { WorkflowDesigner } from '../workflow-designer';
import { configNodeInfos, WorkflowConfigNodeInfo } from '../workflow-config-nodes';

/** What the host should do with the selected config node. */
export type WorkflowConfigNodeAction = 'edit' | 'add' | 'open';

export interface WorkflowConfigNodeGroupView {
    /** Resource this group creates (`mqtt-broker`, `tls`, ...). */
    resource: string;
    /** Registered type behind the group's create button. */
    type: string;
    label: string;
    items: WorkflowConfigNodeInfo[];
}

/**
 * Configuration-node list.
 *
 * Config nodes remain real document nodes so workflows stay self-contained,
 * but they have no canvas box: runtime nodes select them through reference
 * fields. This panel is their index, showing usage counts and create/edit
 * actions, and derives everything from the document through the shared
 * `workflow-config-nodes` helpers.
 */
@Component({
    selector: 'workflow-config-nodes',
    template: `
    <div class="workflow-config-nodes-host" v-show="visible">
    <div class="workflow-publish workflow-config-nodes" v-if="visible">
        <div class="workflow-publish-panel workflow-config-nodes-panel">
            <div class="workflow-publish-head">
                <span class="workflow-publish-title">{{title}}</span>
                <button class="workflow-btn workflow-publish-close" type="button"
                    [aria-label]="closeLabel" [title]="closeLabel" @click="close">✕</button>
            </div>
            <div class="workflow-config-nodes-body">
            <div class="workflow-config-node-group" v-for="group in groups" data-config-group="{{group.resource}}">
                <div class="workflow-config-node-group-head">
                    <span class="workflow-config-node-group-label">{{group.label}}</span>
                    <button class="workflow-btn workflow-config-node-add" type="button"
                        data-config-add="{{group.type}}" @click="add(group.type)">{{addLabel}}</button>
                </div>
                <div class="workflow-config-node-row" v-for="item in group.items" data-config-id="{{item.id}}">
                    <button class="workflow-config-node-main" type="button" @click="openRecord(item.id)">
                        <span class="workflow-config-node-name">{{item.name}}</span>
                        <span class="workflow-config-node-summary" v-if="item.summary">{{item.summary}}</span>
                    </button>
                    <span [class]="usageClass(item)">{{usageLabel(item)}}</span>
                    <button class="workflow-btn workflow-config-node-edit" type="button"
                        data-config-edit="{{item.id}}" [title]="editLabel(item)"
                        [aria-label]="editLabel(item)" @click="edit(item.id)">✎</button>
                </div>
                <div class="workflow-config-node-empty" v-if="!group.items.length">{{emptyLabel}}</div>
            </div>
            </div>
            <div class="workflow-publish-actions">
                <button class="workflow-btn" type="button" @click="close">{{closeLabel}}</button>
            </div>
        </div>
    </div>
    </div>`
})
export class WorkflowConfigNodesComponent {
    @Attribute() designer!: WorkflowDesigner;
    @Attribute() registry!: WorkflowNodeRegistry;
    @Attribute() locale = 'zh-CN';
    /** Host callback; the panel never edits the document itself. */
    @Attribute() action = new EventEmitter<[WorkflowConfigNodeAction, string]>();

    visible = false;

    constructor(@Optional() private translator?: Translator) { }

    open(): void {
        this.visible = true;
    }

    close(): void {
        this.visible = false;
    }

    /** Config nodes have no canvas box; the row opens their editor instead. */
    openRecord(id: string): void {
        this.close();
        this.action.emit(['open', id]);
    }

    edit(id: string): void {
        this.action.emit(['edit', id]);
    }

    add(type: string): void {
        this.action.emit(['add', type]);
    }

    /**
     * One group per registered config-node type, in registry order, so a
     * resource with no entries still offers its create button.
     */
    get groups(): WorkflowConfigNodeGroupView[] {
        const designer = this.designer;
        const registry = this.registry;
        if (!designer || !registry) {
            return [];
        }
        const infos = configNodeInfos(designer.definition, registry);
        return registry.list()
            .filter(definition => definition.configNode === true)
            .map(definition => ({
                resource: definition.resource || definition.type,
                type: definition.type,
                label: registry.nodeLabel(definition.type, this.locale as any, this.translator),
                items: infos.filter(info => info.type === definition.type)
            }));
    }

    usageLabel(item: WorkflowConfigNodeInfo): string {
        return item.used
            ? this.t('configNodeUsage', '{count} refs', { count: item.usedBy.length })
            : this.t('configNodeUnused', 'unused');
    }

    usageClass(item: WorkflowConfigNodeInfo): string {
        return `workflow-config-node-usage ${item.used ? 'is-used' : 'is-unused'}`;
    }

    get title(): string { return this.t('configNodes', 'Configuration nodes'); }
    get emptyLabel(): string { return this.t('configNodeEmpty', 'No entries yet.'); }
    get addLabel(): string { return this.t('configNodeAdd', 'New'); }
    get closeLabel(): string { return this.t('close', 'Close'); }

    editLabel(item: WorkflowConfigNodeInfo): string {
        return this.t('editConfigNode', 'Edit {name}', { name: item.name });
    }

    private t(key: string, fallback: string, params?: Record<string, any>): string {
        return translateWorkflow(
            this.translator,
            String(this.locale || '').toLowerCase().startsWith('en') ? 'en' : 'zh-CN',
            `workflow.ui.${key}`,
            fallback,
            params
        );
    }
}
