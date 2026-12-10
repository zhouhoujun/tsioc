import { Attribute, Component, EventEmitter } from '@tsdi/components';

/**
 * Renderer-neutral composer input field. The host owns editing semantics and
 * state; the console/html renderers own textarea sizing, cursor painting and
 * wrapping.
 *
 * `inputAction`, `cursorAction` and `keydownAction` are outputs; hosts
 * subscribe with `@inputAction`, `@cursorAction` and `@keydownAction`.
 */
@Component({
    selector: 'input-field, ui-input-field',
    template: `
    <textarea
        class="agent-input"
        value="{{value}}"
        prompt="{{prompt}}"
        placeholder="{{placeholder}}"
        cursor=" "
        cursorPos="{{cursorPos}}"
        [focused]="focused"
        showCursor="false"
        cursorTarget="input"
        continuationPrompt="{{continuationPrompt}}"
        mask="{{mask}}" data-hover="none"
        @input="emitInput($event)"
        @click="emitCursor($event)"
        @keyup="emitCursor($event)"
        @keydown="emitKeydown($event)"></textarea>`
})
export class InputFieldComponent {
    @Attribute() value = '';
    @Attribute() prompt = '';
    @Attribute() placeholder = '';
    @Attribute() cursorPos = 0;
    @Attribute() focused = true;
    @Attribute() continuationPrompt = '  ';
    @Attribute() mask = false;
    @Attribute() inputAction = new EventEmitter<Event>();
    @Attribute() cursorAction = new EventEmitter<Event>();
    @Attribute() keydownAction = new EventEmitter<KeyboardEvent>();

    emitInput(event: Event): void {
        this.inputAction.emit(event);
    }

    emitCursor(event: Event): void {
        this.cursorAction.emit(event);
    }

    emitKeydown(event: KeyboardEvent): void {
        this.keydownAction.emit(event);
    }
}
