import { Attribute, Component } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { SplitButtonComponent, type SplitButtonItem } from '@tsdi/components/common/split-button';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../web-console/web-config';
import { createAgentWebTranslator, type AgentWebTranslator } from './web-i18n';

/**
 * Session header actions.
 *
 * Review is a split button: the primary side opens the review workspace, the
 * menu keeps diff/share reachable without crowding the header. Files stays a
 * plain button so the drawer toggle keeps its single-click affordance.
 */
@Component({
    selector: 'agent-web-header-actions',
    imports: [SplitButtonComponent],
    template: `
    <ui-split-button class="agent-web-header-split" :label="reviewLabel" :ariaLabel="reviewLabel"
        :menuLabel="actionsLabel" :items="reviewItems" :action="reviewAction"
        :selectAction="reviewSelectAction"></ui-split-button>
    <button type="button" class="agent-web-header-action" @click="runFiles">{{webText('workspaceFiles')}}</button>
    `
})
export class AgentWebHeaderActionsComponent {
    @Attribute() runCommandAction?: (command: string) => void;
    @Attribute() filesAction?: () => void;

    readonly webTranslator: AgentWebTranslator;

    constructor(@Inject(AGENT_WEB_CONFIG) config: AgentWebConfig) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
    }

    webText(key: string): string {
        return this.webTranslator.text(key);
    }

    runFiles(): void {
        this.filesAction?.();
    }

    get reviewLabel(): string {
        return this.webText('review');
    }

    get actionsLabel(): string {
        return this.webText('sessionActions');
    }

    get reviewItems(): SplitButtonItem[] {
        return [
            { id: 'review', label: this.webText('review') },
            { id: 'diff', label: this.webText('diff') },
            { id: 'share', label: this.webText('share') }
        ];
    }

    get reviewAction(): () => void {
        return () => this.runCommandAction?.('/review diff');
    }

    get reviewSelectAction(): (item: SplitButtonItem) => void {
        return item => {
            const command = item.id === 'diff' ? '/diff' : item.id === 'share' ? '/share' : '/review diff';
            this.runCommandAction?.(command);
        };
    }
}
