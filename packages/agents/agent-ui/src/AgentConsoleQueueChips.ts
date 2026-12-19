import { Component } from '@tsdi/components';
import { IconDirective } from '@tsdi/components/ui/icon';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { formatQueuedPromptPreview } from './AgentConsoleQueuedPrompts';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';

/**
 * Composer queue dock: queued prompts stay visible above the input while a
 * turn runs. Clicking a chip loads it back into the draft (removing it from
 * the queue); ✕ drops it. The terminal hides this block and keeps `/queue`
 * plus the queue count in its meta rail.
 */
@Component({
    selector: 'agent-console-queue-chips',
    imports: [IconDirective],
    template: `
    <div class="input-queue" v-show="items.length" role="list" aria-label="{{listLabel}}">
        <div class="input-queue-chip" v-for="(item, index) in items" role="listitem" :title="chipLabel(item, index)">
            <button type="button" class="input-queue-edit" aria-label="{{editLabelFor(index)}}" @click="edit(index)">
                <span class="input-queue-index">{{index + 1}}</span>
                <span class="input-queue-text">{{preview(item)}}</span>
            </button>
            <button type="button" class="input-queue-remove" aria-label="{{removeLabelFor(index)}}" @click="remove(index)"><icon name="close" size="xs" aria-hidden="true"></icon></button>
        </div>
    </div>
    `
})
export class AgentConsoleQueueChipsComponent {
    constructor(private state?: AgentConsoleSessionState, @Optional() private translator?: TranslatorService) {}

    get items() {
        return this.state?.queuedPromptItems || [];
    }

    preview(item: { input?: string }): string {
        return formatQueuedPromptPreview(item?.input || '', 72);
    }

    get label(): string {
        return this.translator?.translate('agent.message.queuedPrompt') || 'Queued prompt';
    }

    get listLabel(): string {
        return this.translator?.translate('agent.message.queuedPrompts') || 'Queued prompts';
    }

    chipLabel(item: { input?: string }, index: number): string {
        return `${this.label} ${index + 1}: ${this.preview(item)}`;
    }

    editLabelFor(index: number): string {
        return `${this.translator?.translate('agent.message.editQueuedPrompt') || 'Edit queued prompt'} ${index + 1}`;
    }

    removeLabelFor(index: number): string {
        return `${this.translator?.translate('agent.message.removeQueuedPrompt') || 'Remove queued prompt'} ${index + 1}`;
    }

    edit(index: number): void {
        void this.state?.queueEditAction?.(index);
    }

    remove(index: number): void {
        void this.state?.queueRemoveAction?.(index);
    }
}
