import { Attribute, Component, EventEmitter } from '@tsdi/components';
import { ButtonModule } from '@tsdi/components/ui/button';
import { InputModule } from '@tsdi/components/ui/input';
import { TextareaModule } from '@tsdi/components/ui/textarea';
import type { AgentConsoleProjectSettingsRow } from './AgentConsoleProjectSettings';

/**
 * Shared project settings form.
 *
 * The schema/load/save logic lives in `AgentConsoleProjectSettings`; this
 * component only renders the rows with the renderer-neutral `components/ui`
 * widgets, so any hosted surface (Web console today, desktop/VS Code later)
 * mounts the same form instead of re-declaring the fields.
 */
@Component({
    selector: 'agent-console-project-settings-form',
    imports: [ButtonModule, InputModule, TextareaModule],
    template: `
    <div class="console-panel console-project-settings" data-project-settings="true">
        <header class="console-project-settings-heading">
            <div class="console-project-settings-titles">
                <h1>{{title}}</h1>
                <p>{{workspace || workspaceUnavailable}}</p>
            </div>
            <ui-button className="console-project-settings-save" :label="busy ? savingLabel : saveLabel"
                size="sm" variant="solid" :disabled="busy" @action="saveFor()"></ui-button>
        </header>
        <div class="console-project-settings-fields" v-if="!error">
            <ui-textarea v-for="row in multilineRows" trackBy="id" :key="row.id" :label="row.label" :value="row.value" :placeholder="row.placeholder"
                :rows="8" :maxLength="row.maxLength" :disabled="busy" @changeAction="changeFor(row.id)"></ui-textarea>
            <ui-input v-for="row in singleLineRows" trackBy="id" :key="row.id" :label="row.label" :value="row.value" :placeholder="row.placeholder"
                :maxLength="row.maxLength" :disabled="busy" @changeAction="changeFor(row.id)"></ui-input>
            <p class="console-project-settings-hint">{{scopeHint}}</p>
            <p class="console-project-settings-error" v-if="saveError">{{saveError}}</p>
            <p class="console-project-settings-success" v-if="saved">{{savedLabel}}</p>
        </div>
        <p class="console-project-settings-error" v-if="error">{{error}}</p>
    </div>`
})
export class AgentConsoleProjectSettingsFormComponent {
    @Attribute() title = '';
    @Attribute() workspace = '';
    @Attribute() workspaceUnavailable = 'Workspace unavailable';
    @Attribute() rows: AgentConsoleProjectSettingsRow[] = [];
    @Attribute() saveLabel = 'Save';
    @Attribute() savingLabel = 'Saving…';
    @Attribute() savedLabel = 'Saved';
    @Attribute() scopeHint = '';
    @Attribute() busy = false;
    @Attribute() saved = false;
    @Attribute() error = '';
    @Attribute() saveError = '';
    @Attribute() changeAction = new EventEmitter<[string, string]>();
    @Attribute() saveAction = new EventEmitter<void>();

    get multilineRows(): AgentConsoleProjectSettingsRow[] {
        return this.rows.filter(row => row.multiline);
    }

    get singleLineRows(): AgentConsoleProjectSettingsRow[] {
        return this.rows.filter(row => !row.multiline);
    }

    /** Bind each row's change handler without inventing a second schema. */
    protected changeFor(id: string): (value: string) => void {
        return (value: string) => this.changeAction.emit([id, value]);
    }

    async submit(): Promise<void> {
        await this.saveAction.emit();
    }

    /** Function attributes are passed through unbound; close over the proxy. */
    saveFor(): () => Promise<void> {
        return () => this.submit();
    }
}
