import { AfterViewInit, Attribute, Component, ElementRef, EventEmitter, NoReactive, OnDestroy, ViewChild, unwrapReactive } from '@tsdi/components';
import {
    AGENT_CONSOLE_IMAGE_MIME_TYPES,
    formatAgentUiNotice,
    resolveAgentConsoleAttachmentType,
    supportedAgentConsoleAttachmentFormats,
    type AgentConsoleAttachmentType,
    type AgentConsolePendingAttachment,
    type AgentConsoleSessionState
} from '@tsdi/agent-ui';

/** Per-file ceiling before base64 inflation; keeps one RPC payload sane. */
export const AGENT_WEB_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

/** Fall back to the browser MIME when the name has no known extension. */
function typeFromMime(mime: string): AgentConsoleAttachmentType | undefined {
    const normalized = String(mime || '').trim().toLowerCase();
    if (!normalized) {
        return undefined;
    }
    if (normalized.startsWith('image/')) {
        const known = Object.values(AGENT_CONSOLE_IMAGE_MIME_TYPES).includes(normalized);
        return known ? { kind: 'image', mediaType: normalized } : undefined;
    }
    if (normalized === 'application/pdf' || normalized.startsWith('text/')) {
        return { kind: 'file', mediaType: normalized };
    }
    return undefined;
}

function dragCarriesFiles(event: Event): boolean {
    const types = (event as DragEvent).dataTransfer?.types;
    return !!types && Array.from(types as ArrayLike<string>).includes('Files');
}

/**
 * Browser attachment intake component.
 *
 * Drop files on the console host, paste a file from the clipboard (screenshot
 * tools put images there), or pick through the hidden native input rendered by
 * this component. Bytes are read with FileReader into data URLs, so pending
 * attachments match the terminal `/attach` payload without a gateway upload.
 */
@Component({
    selector: 'agent-web-attachment-intake',
    template: `<input #picker type="file" class="agent-web-attachment-picker" multiple hidden aria-hidden="true"
        [attr.accept]="accept" @change="onPickerChange($event)" />`
})
export class AgentWebAttachmentIntakeComponent implements AfterViewInit, OnDestroy {
    @Attribute() @NoReactive() document?: Document;
    /** Element that accepts drops; defaults to the enclosing console mount. */
    @Attribute() @NoReactive() mount?: HTMLElement | null;
    @Attribute() state?: AgentConsoleSessionState;
    @Attribute() notifyAction = new EventEmitter<string>();

    @ViewChild('picker', ElementRef) @NoReactive() private picker?: ElementRef;

    @NoReactive() private dragging = false;
    @NoReactive() private listeners: Array<() => void> = [];
    @NoReactive() private attached = false;

    constructor(private readonly elementRef: ElementRef) {}

    get accept(): string {
        return supportedAgentConsoleAttachmentFormats()
            .split(', ')
            .filter(Boolean)
            .map(extension => `.${extension}`)
            .join(',');
    }

    /** Open the browser file picker; selection feeds the same intake as drops. */
    pick(): void {
        const picker = this.resolvePicker();
        picker?.click?.();
    }

    onAfterViewInit(): void {
        this.attach();
    }

    protected attach(): void {
        if (this.attached) {
            return;
        }
        const doc = this.ownerDocument();
        const mount = this.resolveMount();
        if (!doc || !mount) {
            return;
        }
        this.attached = true;
        this.mount = mount;
        const on = (target: EventTarget | null | undefined, type: string, handler: (event: any) => void, options?: boolean): void => {
            if (!target?.addEventListener) {
                return;
            }
            target.addEventListener(type, handler, options);
            this.listeners.push(() => target.removeEventListener?.(type, handler, options));
        };
        on(mount, 'dragenter', (event: Event) => this.onDragEnter(event));
        on(mount, 'dragover', (event: Event) => this.onDragOver(event));
        on(mount, 'dragleave', (event: Event) => this.onDragLeave(event));
        on(mount, 'drop', (event: Event) => this.onDrop(event));
        on(doc, 'paste', (event: Event) => this.onPaste(event), true);
    }

    protected resolveMount(): HTMLElement | null {
        const rawMount = unwrapReactive(this.mount);
        if (rawMount) {
            return rawMount;
        }
        const host = unwrapReactive(this.elementRef)?.nativeElement as HTMLElement | undefined;
        const doc = this.ownerDocument();
        return host?.closest?.('#agent-console') as HTMLElement | null
            ?? doc?.getElementById?.('agent-console')
            ?? host?.parentElement
            ?? null;
    }

    protected resolvePicker(): HTMLInputElement | null {
        const ref = unwrapReactive(this.picker) as { nativeElement?: HTMLInputElement } | undefined;
        return unwrapReactive(ref?.nativeElement) ?? null;
    }

    protected ownerDocument(): Document | undefined {
        const rawDocument = unwrapReactive(this.document);
        if (rawDocument) {
            return rawDocument;
        }
        const host = unwrapReactive(this.elementRef)?.nativeElement as HTMLElement | undefined;
        return host?.ownerDocument ?? (globalThis as { document?: Document }).document;
    }

    protected setDragging(active: boolean): void {
        if (active === this.dragging) {
            return;
        }
        this.dragging = active;
        unwrapReactive(this.mount)?.classList?.toggle('agent-web-drop-target', active);
    }

    protected readDataUrl(file: File, mediaType: string): Promise<string> {
        const doc = this.ownerDocument();
        const Reader = (doc?.defaultView as (Window & typeof globalThis) | null | undefined)?.FileReader
            ?? (globalThis as { FileReader?: typeof FileReader }).FileReader;
        if (!Reader) {
            return Promise.reject(new Error('FileReader unavailable'));
        }
        return new Promise<string>((resolve, reject) => {
            const reader = new Reader();
            reader.onload = () => {
                const raw = String(reader.result || '');
                const comma = raw.indexOf(',');
                const header = comma >= 0 ? raw.slice(0, comma) : '';
                const payload = comma >= 0 ? raw.slice(comma + 1) : '';
                resolve(/;base64/i.test(header) || !header
                    ? `data:${mediaType};base64,${payload}`
                    : `data:${mediaType},${payload}`);
            };
            reader.onerror = () => reject(reader.error ?? new Error('read failed'));
            reader.readAsDataURL(file);
        });
    }

    protected async ingest(files: File[]): Promise<void> {
        const accepted: AgentConsolePendingAttachment[] = [];
        for (const file of files) {
            const name = String(file?.name || '').trim() || 'attachment';
            const type = resolveAgentConsoleAttachmentType(name) ?? typeFromMime(file?.type || '');
            if (!type) {
                this.report('unsupportedAttachmentFormat', {
                    targetPath: name,
                    formats: supportedAgentConsoleAttachmentFormats()
                });
                continue;
            }
            if (Number(file?.size) > AGENT_WEB_ATTACHMENT_MAX_BYTES) {
                this.report('attachmentTooLarge', {
                    name,
                    limit: Math.round(AGENT_WEB_ATTACHMENT_MAX_BYTES / (1024 * 1024))
                });
                continue;
            }
            let dataUrl: string;
            try {
                dataUrl = await this.readDataUrl(file, type.mediaType);
            } catch {
                this.report('attachmentReadFailed', { name });
                continue;
            }
            const base = {
                id: `web-attachment-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                path: name,
                name,
                mediaType: type.mediaType
            };
            accepted.push(type.kind === 'image'
                ? { ...base, kind: 'image', imageUrl: dataUrl }
                : { ...base, kind: 'file', dataUrl });
        }
        if (accepted.length) {
            this.mergeAttachments(accepted);
        }
    }

    protected report(key: string, params?: Record<string, any>): void {
        const state = this.state;
        const message = state ? formatAgentUiNotice(state.translator, key, params) : '';
        if (message) {
            this.notifyAction.emit(message);
        }
    }

    protected mergeAttachments(attachments: AgentConsolePendingAttachment[]): void {
        const state = this.state;
        if (!state) {
            return;
        }
        const merged = (state.pendingAttachments || []).slice();
        for (const attachment of attachments) {
            const index = merged.findIndex((item: { name: string }) => item.name === attachment.name);
            if (index >= 0) {
                merged[index] = attachment;
            } else {
                merged.push(attachment);
            }
        }
        state.setPendingAttachments(merged);
    }

    protected onDragEnter(event: Event): void {
        if (!dragCarriesFiles(event)) {
            return;
        }
        event.preventDefault();
        this.setDragging(true);
    }

    protected onDragOver(event: Event): void {
        if (!dragCarriesFiles(event)) {
            return;
        }
        // Claim the drop; text drags keep their default behaviour.
        event.preventDefault();
        const transfer = (event as DragEvent).dataTransfer;
        if (transfer) {
            transfer.dropEffect = 'copy';
        }
        this.setDragging(true);
    }

    protected onDragLeave(event: Event): void {
        if (!this.dragging) {
            return;
        }
        const mount = this.resolveMount();
        const related = (event as DragEvent).relatedTarget as Node | null;
        if (related && mount?.contains?.(related)) {
            return;
        }
        this.setDragging(false);
    }

    protected onDrop(event: Event): void {
        if (!dragCarriesFiles(event)) {
            return;
        }
        event.preventDefault();
        this.setDragging(false);
        const list = (event as DragEvent).dataTransfer?.files;
        void this.ingest(list ? Array.from(list as ArrayLike<File>) : []);
    }

    protected onPaste(event: Event): void {
        const mount = this.resolveMount();
        const target = event.target as Node | null;
        if (!target || !mount?.contains?.(target)) {
            return;
        }
        const clipboard = (event as ClipboardEvent).clipboardData;
        if (!clipboard) {
            return;
        }
        const files = Array.from((clipboard.files ?? []) as ArrayLike<File>);
        if (!files.length) {
            for (const item of Array.from((clipboard.items ?? []) as ArrayLike<DataTransferItem>)) {
                if (item?.kind !== 'file') {
                    continue;
                }
                const file = item.getAsFile?.();
                if (file) {
                    files.push(file);
                }
            }
        }
        if (!files.length) {
            return;
        }
        // The filename text must not also land in the composer.
        event.preventDefault();
        void this.ingest(files);
    }

    protected onPickerChange(event?: Event): void {
        const picker = (event?.target as HTMLInputElement | null) ?? this.resolvePicker();
        if (!picker) {
            return;
        }
        const files = Array.from((picker.files ?? []) as ArrayLike<File>);
        picker.value = '';
        if (files.length) {
            void this.ingest(files);
        }
    }

    onDestroy(): void {
        this.setDragging(false);
        this.listeners.splice(0).forEach(dispose => dispose());
        this.attached = false;
    }
}
