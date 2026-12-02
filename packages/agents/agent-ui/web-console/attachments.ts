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

export interface AgentConsoleWebAttachmentsHost {
    document: Document;
    /** Element that accepts drops (the console mount). */
    mount: HTMLElement;
    /** Merge attachments into the pending list (host dedupes by name). */
    add(attachments: AgentConsolePendingAttachment[]): void;
    /** Rejection/info feedback. */
    notify(message: string): void;
    /** Shared notice formatter (`formatAgentUiNotice` with the console translator). */
    notice(key: string, params?: Record<string, any>): string;
}

export interface AgentConsoleWebAttachmentsHandle {
    /** Open the browser file picker; selection feeds the same intake as drops. */
    pick(): void;
    dispose(): void;
}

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
 * Browser attachment intake: dropping files on the console or pasting a file
 * from the clipboard (screenshot tools put images there). The bytes are read
 * with `FileReader` into a data URL, so the pending attachment is identical to
 * one produced by the terminal `/attach` path and no gateway upload is needed.
 */
export function installAgentConsoleWebAttachments(host: AgentConsoleWebAttachmentsHost): AgentConsoleWebAttachmentsHandle {
    const doc = host.document;
    const mount = host.mount;
    let dragging = false;

    const setDragging = (active: boolean): void => {
        if (active === dragging) {
            return;
        }
        dragging = active;
        mount.classList.toggle('agent-web-drop-target', active);
    };

    /**
     * Read the bytes as a data URL under the media type the attachment table
     * resolved: `FileReader` uses the blob type, which is often empty for
     * dropped files and would disagree with the part the gateway receives.
     */
    const readDataUrl = (file: File, mediaType: string): Promise<string> => {
        const Reader = (doc.defaultView as (Window & typeof globalThis) | null | undefined)?.FileReader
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
    };

    const ingest = async (files: File[]): Promise<void> => {
        const accepted: AgentConsolePendingAttachment[] = [];
        for (const file of files) {
            const name = String(file?.name || '').trim() || 'attachment';
            const type = resolveAgentConsoleAttachmentType(name) ?? typeFromMime(file?.type || '');
            if (!type) {
                host.notify(host.notice('unsupportedAttachmentFormat', {
                    targetPath: name,
                    formats: supportedAgentConsoleAttachmentFormats()
                }));
                continue;
            }
            if (Number(file?.size) > AGENT_WEB_ATTACHMENT_MAX_BYTES) {
                host.notify(host.notice('attachmentTooLarge', {
                    name,
                    limit: Math.round(AGENT_WEB_ATTACHMENT_MAX_BYTES / (1024 * 1024))
                }));
                continue;
            }
            let dataUrl: string;
            try {
                dataUrl = await readDataUrl(file, type.mediaType);
            } catch {
                host.notify(host.notice('attachmentReadFailed', { name }));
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
            host.add(accepted);
        }
    };

    const onDragEnter = (event: Event): void => {
        if (!dragCarriesFiles(event)) {
            return;
        }
        event.preventDefault();
        setDragging(true);
    };
    const onDragOver = (event: Event): void => {
        if (!dragCarriesFiles(event)) {
            return;
        }
        // Claim the drop; text drags keep their default behaviour.
        event.preventDefault();
        const transfer = (event as DragEvent).dataTransfer;
        if (transfer) {
            transfer.dropEffect = 'copy';
        }
        setDragging(true);
    };
    const onDragLeave = (event: Event): void => {
        if (!dragging) {
            return;
        }
        const related = (event as DragEvent).relatedTarget as Node | null;
        if (related && mount.contains(related)) {
            return;
        }
        setDragging(false);
    };
    const onDrop = (event: Event): void => {
        if (!dragCarriesFiles(event)) {
            return;
        }
        event.preventDefault();
        setDragging(false);
        const list = (event as DragEvent).dataTransfer?.files;
        void ingest(list ? Array.from(list as ArrayLike<File>) : []);
    };
    const onPaste = (event: Event): void => {
        const target = event.target as Node | null;
        if (!target || !mount.contains(target)) {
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
        void ingest(files);
    };

    // The composer attach chip opens a native picker; its files follow the same
    // read/validate/merge path as drops and pastes.
    const picker = doc.createElement('input');
    picker.type = 'file';
    picker.multiple = true;
    picker.hidden = true;
    picker.className = 'agent-web-attachment-picker';
    picker.setAttribute('aria-hidden', 'true');
    picker.accept = supportedAgentConsoleAttachmentFormats()
        .split(', ')
        .filter(Boolean)
        .map(extension => `.${extension}`)
        .join(',');
    const onPickerChange = (): void => {
        const files = Array.from((picker.files ?? []) as ArrayLike<File>);
        picker.value = '';
        if (files.length) {
            void ingest(files);
        }
    };
    picker.addEventListener('change', onPickerChange);
    mount.appendChild(picker);

    mount.addEventListener('dragenter', onDragEnter);
    mount.addEventListener('dragover', onDragOver);
    mount.addEventListener('dragleave', onDragLeave);
    mount.addEventListener('drop', onDrop);
    doc.addEventListener('paste', onPaste, true);

    return {
        pick: () => picker.click(),
        dispose: () => {
            setDragging(false);
            mount.removeEventListener('dragenter', onDragEnter);
            mount.removeEventListener('dragover', onDragOver);
            mount.removeEventListener('dragleave', onDragLeave);
            mount.removeEventListener('drop', onDrop);
            doc.removeEventListener('paste', onPaste, true);
            picker.removeEventListener('change', onPickerChange);
            picker.remove();
        }
    };
}

export interface AgentConsoleWebAttachmentWiring {
    document: Document;
    mount: HTMLElement;
    state: AgentConsoleSessionState;
    /** Console notice/toast sink (the component's `notify`). */
    notify(message: string): void;
}

/** Wire the console session state into the intake (shared by the web mount). */
export function createAgentConsoleWebAttachmentIntake(
    wiring: AgentConsoleWebAttachmentWiring
): AgentConsoleWebAttachmentsHandle {
    const { state } = wiring;
    return installAgentConsoleWebAttachments({
        document: wiring.document,
        mount: wiring.mount,
        notify: message => wiring.notify(message),
        notice: (key, params) => formatAgentUiNotice(state.translator, key, params),
        add: attachments => {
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
    });
}
