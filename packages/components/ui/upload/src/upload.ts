import { Attribute, Component, ElementRef, EventEmitter } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { installPlainButtonStyles } from '@tsdi/components/ui/common';
import { installUploadStyles } from './upload.styles';
import { UI_I18N, UiI18n, uiText } from '@tsdi/components/ui/common';
import { UI_GLYPHS } from '@tsdi/components/ui/common';

export interface UploadFile {
    name: string;
    size?: string | number;
    status?: 'ready' | 'uploading' | 'done' | 'error';
}

/**
 * Upload surface (Ant Design Upload).
 *
 * File I/O stays with the host: `pickAction` opens the platform picker, while
 * this component renders the trigger, hint and removable file list identically
 * in browsers and terminals.
 */
@Component({
    selector: 'ui-upload',
    template: `
    <div class="ui-upload {{uploadClass}}" role="group" aria-label="{{ariaText}}">
        <span class="ui-upload-trigger" role="button"
            tabindex="{{disabled ? -1 : 0}}" focusable="{{!disabled}}"
            aria-disabled="{{disabled}}"
            @click="pick" @keydown="onTriggerKeydown($event)">
            <span class="ui-upload-glyph" aria-hidden="true">${UI_GLYPHS.plus}</span>
            <span class="ui-upload-label">{{labelText}}</span>
        </span>
        <span class="ui-upload-hint" v-if="hint">{{hint}}</span>
        <span class="ui-upload-file" v-for="file in viewFiles" trackBy="name">
            <span class="ui-upload-name">{{file.name}}</span>
            <span class="ui-upload-size" v-if="file.size">{{file.size}}</span>
            <button class="ui-upload-remove ui-plain-button" type="button" data-plain="true"
                v-if="!disabled" aria-label="{{removeLabelText}}" @click="remove(file, $event)"
                @keydown="onRemoveKeydown($event, file)">{{removeGlyph}}</button>
        </span>
    </div>`
})
export class UploadComponent {
    constructor(@Optional() protected elementRef?: ElementRef, @Optional() @Inject(UI_I18N) protected i18n?: UiI18n | null) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        const doc = (this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument;
        installUploadStyles(doc);
        installPlainButtonStyles(doc);
    }

    @Attribute() label = 'Upload';
    @Attribute() hint = '';
    @Attribute() accept = '';
    @Attribute() removeLabel = 'Remove file';
    @Attribute() ariaLabel = 'Upload';
    @Attribute() className = '';
    @Attribute() files: Array<UploadFile | string> = [];
    get labelText(): string { return uiText(this.i18n, 'ui.common.upload', this.label); }
    get removeLabelText(): string { return uiText(this.i18n, 'ui.common.remove', this.removeLabel); }
    get ariaText(): string { return uiText(this.i18n, 'ui.common.upload', this.ariaLabel); }

    @Attribute() pickAction = new EventEmitter<void>();
    @Attribute() removeAction = new EventEmitter<string>();

    private _disabled = false;
    private _multiple = false;

    @Attribute()
    get disabled(): boolean { return this._disabled; }
    set disabled(value: boolean | string) { this._disabled = normalizeBoolean(value); }

    @Attribute()
    get multiple(): boolean { return this._multiple; }
    set multiple(value: boolean | string) { this._multiple = normalizeBoolean(value); }

    get removeGlyph(): string {
        return UI_GLYPHS.close;
    }

    get uploadClass(): string {
        return [this._disabled ? 'is-disabled' : '', this.className].filter(Boolean).join(' ');
    }

    get viewFiles(): UploadFile[] {
        return (Array.isArray(this.files) ? this.files : []).map(file => {
            if (typeof file === 'string') {
                return { name: file };
            }
            return {
                name: String(file?.name ?? ''),
                size: file?.size == null ? '' : String(file.size),
                status: file?.status || 'ready'
            };
        });
    }

    pick(): void {
        if (this._disabled) {
            return;
        }
        this.pickAction.emit();
    }

    remove(file: UploadFile, event?: Event): void {
        event?.stopPropagation?.();
        if (this._disabled) {
            return;
        }
        this.removeAction.emit(file.name);
    }

    onTriggerKeydown(event: any): void {
        if (event?.key === 'Enter' || event?.key === ' ' || event?.key === 'Spacebar') {
            event.preventDefault?.();
            this.pick();
        }
    }

    onRemoveKeydown(event: any, file: UploadFile): void {
        if (event?.key === 'Enter' || event?.key === ' ' || event?.key === 'Spacebar') {
            event.preventDefault?.();
            this.remove(file, event);
        }
    }
}
