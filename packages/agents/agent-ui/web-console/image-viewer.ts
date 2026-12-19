import type { AgentConsoleMessageImage } from '@tsdi/agent-ui';
import { createIconElement } from '@tsdi/components/ui/icon';

export interface AgentConsoleImageViewerOptions {
    document: Document;
    /** Console root; the overlay inherits the active theme variables from it. */
    container: HTMLElement;
    /** Localized close label; resolved on open so a theme/locale change applies. */
    label?: () => string;
}

export interface AgentConsoleImageViewer {
    open(image: AgentConsoleMessageImage): void;
    close(): void;
    dispose(): void;
}

/**
 * Browser image attachment viewer.
 *
 * The shared message template only emits `<img class="message-image">` for
 * messages that carry image parts; the terminal ignores the markup. In the
 * browser a click opens this overlay at full size. It is deliberately a plain
 * DOM element (not a console dialog): the transcript binding must not re-run,
 * and the image is the only content that needs to scale.
 */
export function createAgentConsoleImageViewer(options: AgentConsoleImageViewerOptions): AgentConsoleImageViewer {
    const doc = options.document;
    let host: HTMLElement | null = null;
    let image: HTMLImageElement | null = null;
    let caption: HTMLElement | null = null;
    let closeButton: HTMLButtonElement | null = null;
    let previousFocus: HTMLElement | null = null;
    let keydown: ((event: KeyboardEvent) => void) | null = null;
    let disposed = false;

    const label = (): string => {
        try {
            return String(options.label?.() || '').trim() || 'Close image';
        } catch {
            return 'Close image';
        }
    };

    const ensureHost = (): HTMLElement => {
        if (host) {
            return host;
        }
        const element = doc.createElement('div');
        element.className = 'agent-image-viewer';
        element.setAttribute('role', 'dialog');
        element.setAttribute('aria-modal', 'true');
        element.hidden = true;

        const close = doc.createElement('button');
        close.type = 'button';
        close.className = 'agent-image-viewer-close';
        close.appendChild(createIconElement(doc, 'close', { size: 'md' }));
        close.addEventListener('click', () => viewer.close());

        const bitmap = doc.createElement('img');
        bitmap.className = 'agent-image-viewer-image';
        bitmap.alt = '';

        const name = doc.createElement('div');
        name.className = 'agent-image-viewer-caption';

        element.append(close, bitmap, name);
        // Clicking the backdrop closes; the bitmap and caption keep the viewer open.
        element.addEventListener('click', event => {
            if (event.target === element) {
                viewer.close();
            }
        });
        options.container.appendChild(element);

        host = element;
        image = bitmap;
        caption = name;
        closeButton = close;
        return element;
    };

    const close = (): void => {
        if (!host || host.hidden) {
            return;
        }
        host.hidden = true;
        host.classList.remove('is-open');
        if (image) {
            image.removeAttribute('src');
        }
        if (caption) {
            caption.textContent = '';
        }
        if (keydown) {
            doc.removeEventListener('keydown', keydown, true);
            keydown = null;
        }
        const target = previousFocus;
        previousFocus = null;
        target?.focus?.();
    };

    const viewer: AgentConsoleImageViewer = {
        open(next: AgentConsoleMessageImage): void {
            const url = String(next?.url || '').trim();
            if (disposed || !url) {
                return;
            }
            const element = ensureHost();
            previousFocus = (doc.activeElement as HTMLElement | null) ?? null;
            if (image) {
                image.src = url;
                image.alt = String(next?.name || '');
                image.title = String(next?.name || '');
            }
            if (caption) {
                const name = String(next?.name || '').trim();
                caption.textContent = name;
                caption.hidden = !name;
            }
            if (closeButton) {
                const text = label();
                closeButton.setAttribute('aria-label', text);
                closeButton.title = text;
            }
            element.hidden = false;
            element.classList.add('is-open');
            if (!keydown) {
                keydown = (event: KeyboardEvent): void => {
                    if (event.key === 'Escape') {
                        event.preventDefault();
                        event.stopPropagation();
                        viewer.close();
                    }
                };
                doc.addEventListener('keydown', keydown, true);
            }
            closeButton?.focus?.();
        },
        close,
        dispose(): void {
            disposed = true;
            close();
            host?.remove?.();
            host = null;
            image = null;
            caption = null;
            closeButton = null;
        }
    };
    return viewer;
}
