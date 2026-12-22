import { Directive, ElementRef, NoReactive, unwrapReactive } from '@tsdi/components';
import type { AgentWebWorkbenchWidthKind } from './ui-prefs';

interface AgentWebWorkbenchResizePreview {
    workspace: string;
    chatWidth?: number;
    explorerWidth?: number;
}

/**
 * Browser platform directive for the resizable workbench split panes.
 *
 * Owns the transient per-workspace width previews and CSS custom property
 * writes so pointer frames can update layout directly without re-running the
 * page template; committed widths are still stored by the page state.
 */
@Directive({ selector: '[agent-web-workbench-resize]' })
export class AgentWebWorkbenchResizeDirective {
    @NoReactive() private preview?: AgentWebWorkbenchResizePreview;

    constructor(private readonly elementRef: ElementRef) { }

    previewWidth(workspace: string, kind: AgentWebWorkbenchWidthKind, fallback: number): number {
        const value = this.preview?.workspace === workspace ? this.preview[kind] : undefined;
        return typeof value === 'number' ? value : fallback;
    }

    setPreviewWidth(workspace: string, kind: AgentWebWorkbenchWidthKind, value: number): void {
        const base = this.preview?.workspace === workspace ? this.preview : { workspace };
        this.preview = { ...base, workspace, [kind]: value };
        this.applyWidth(kind, value);
    }

    clearPreview(): void {
        this.preview = undefined;
    }

    applyWidth(kind: AgentWebWorkbenchWidthKind, value: number): void {
        const { view, surface } = this.elements();
        const name = kind === 'chatWidth'
            ? '--agent-web-workbench-chat-width'
            : '--agent-web-workbench-explorer-width';
        const css = `${value}px`;
        view?.style?.setProperty(name, css);
        surface?.style?.setProperty(name, css);
    }

    /** Keep the shell grid in lockstep with the committed chat rail width. */
    syncChatWidth(value: number): void {
        const { surface } = this.elements();
        surface?.style?.setProperty('--agent-web-workbench-chat-width', `${value}px`);
    }

    /** Toggle the active drag class; returns true when a previous resize ended. */
    setResizing(resizing: boolean): boolean {
        const { view, surface } = this.elements();
        const wasResizing = !!surface?.classList?.contains('is-workbench-resizing');
        if (resizing) {
            surface?.classList?.add('is-workbench-resizing');
            view?.classList?.add('is-workbench-resizing');
            return false;
        }
        surface?.classList?.remove('is-workbench-resizing');
        view?.classList?.remove('is-workbench-resizing');
        if (wasResizing) {
            const doc = surface?.ownerDocument;
            if (doc?.dispatchEvent) {
                const EventCtor = doc.defaultView?.Event || Event;
                doc.dispatchEvent(new EventCtor('agent-web-workbench-resize-end'));
            }
        }
        return wasResizing;
    }

    private elements(): { view?: HTMLElement; surface?: HTMLElement | null } {
        const root = this.hostElement();
        const view = (root?.closest?.('.agent-web-session-view') as HTMLElement | null | undefined)
            || (root?.matches?.('.agent-web-session-view') ? root : undefined)
            || (root?.querySelector?.('.agent-web-session-view') as HTMLElement | undefined)
            || (root?.ownerDocument?.querySelector?.('.agent-web-session-view') as HTMLElement | undefined)
            || root;
        const surface = (root?.closest?.('.agent-web-surface')
            || root?.ownerDocument?.querySelector?.('.agent-web-surface')) as HTMLElement | null | undefined;
        return { view, surface };
    }

    private hostElement(): HTMLElement | undefined {
        const ref = unwrapReactive(this.elementRef) as { nativeElement?: HTMLElement } | undefined;
        return unwrapReactive(ref?.nativeElement) as HTMLElement | undefined;
    }
}
