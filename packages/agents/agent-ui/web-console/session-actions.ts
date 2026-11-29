import type { AgentConsoleSessionItem } from '@tsdi/agent-ui';

export interface AgentConsoleWebSessionActionsHost {
    document: Document;
    /** Sidebar translator (`sidebar` panel namespace). */
    label(key: string, fallback: string): string;
    /** Run a console command (`/pin <id>`, `/archive <id>`, `/delete <id>`). */
    runCommand(command: string): Promise<boolean> | void;
    /** Rename by id; the Rename item is hidden when the host omits it. */
    renameSession?(sessionId: string, title: string): Promise<void> | void;
    /** Re-render the session list once an inline rename settles. */
    render(): void;
}

export interface AgentConsoleWebSessionActionsHandle {
    /** Open the action menu under the `⋯` trigger of one session row. */
    open(anchor: HTMLElement, session: AgentConsoleSessionItem, wrap: HTMLElement): void;
    close(): void;
    dispose(): void;
}

/**
 * Per-session action menu for the web sidebar: rename (inline), pin/unpin,
 * archive and delete. Pin/archive/delete dispatch the console commands with an
 * explicit session id, so a row is managed in place without switching tabs;
 * delete keeps the `/delete` confirmation dialog.
 */
export function createSessionActionsMenu(host: AgentConsoleWebSessionActionsHost): AgentConsoleWebSessionActionsHandle {
    const doc = host.document;
    let menu: HTMLElement | null = null;
    let trigger: HTMLElement | null = null;

    const close = (): void => {
        if (!menu) return;
        const hadFocus = menu.contains(doc.activeElement);
        menu.remove();
        menu = null;
        const anchor = trigger;
        trigger = null;
        if (hadFocus) {
            anchor?.focus?.();
        }
    };

    const menuItem = (
        panel: HTMLElement,
        key: string,
        fallback: string,
        run: () => void,
        danger = false
    ): void => {
        const button = doc.createElement('button');
        button.type = 'button';
        button.className = 'agent-web-sidebar-menu-item';
        button.setAttribute('role', 'menuitem');
        if (danger) {
            button.classList.add('is-danger');
        }
        button.textContent = host.label(key, fallback);
        button.addEventListener('click', event => {
            event.stopPropagation();
            close();
            run();
        });
        panel.appendChild(button);
    };

    const beginRename = (session: AgentConsoleSessionItem, wrap: HTMLElement): void => {
        if (!host.renameSession) return;
        const nameEl = wrap.querySelector('.agent-web-sidebar-main');
        if (!nameEl) return;
        const original = String(session.title || session.summary || '').trim();
        const input = doc.createElement('input');
        input.type = 'text';
        input.className = 'agent-web-sidebar-rename';
        input.value = original;
        input.setAttribute('aria-label', host.label('rename', 'Rename'));
        nameEl.replaceWith(input);
        input.focus?.();
        input.select?.();
        let settled = false;
        const finish = (commit: boolean): void => {
            if (settled) return;
            settled = true;
            const title = input.value.trim();
            if (commit && title && title !== original) {
                // Optimistic label; the host persists and refreshes the index.
                session.title = title;
                void Promise.resolve(host.renameSession?.(session.id, title)).catch(() => undefined);
            }
            host.render();
        };
        input.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                event.stopPropagation();
                finish(true);
            } else if (event.key === 'Escape') {
                event.stopPropagation();
                finish(false);
            }
        });
        input.addEventListener('blur', () => finish(true));
        input.addEventListener('click', event => event.stopPropagation());
    };

    const open = (anchor: HTMLElement, session: AgentConsoleSessionItem, wrap: HTMLElement): void => {
        close();
        const panel = doc.createElement('div');
        panel.className = 'agent-web-sidebar-menu';
        panel.setAttribute('role', 'menu');
        panel.setAttribute('aria-label', host.label('sessionActions', 'Session actions'));
        if (host.renameSession) {
            menuItem(panel, 'rename', 'Rename', () => beginRename(session, wrap));
        }
        menuItem(
            panel,
            session.pinned ? 'unpin' : 'pin',
            session.pinned ? 'Unpin' : 'Pin',
            () => { void host.runCommand(`/${session.pinned ? 'unpin' : 'pin'} ${session.id}`); }
        );
        menuItem(panel, 'archive', 'Archive', () => { void host.runCommand(`/archive ${session.id}`); });
        menuItem(panel, 'delete', 'Delete', () => { void host.runCommand(`/delete ${session.id}`); }, true);
        doc.body?.appendChild(panel);
        // Anchor under the trigger, right-aligned to it and kept on screen.
        const rect = anchor.getBoundingClientRect?.();
        const width = 152;
        const viewWidth = Number(doc.defaultView?.innerWidth || 0);
        const left = Math.max(8, Number(rect?.right || 0) - width);
        panel.style.left = `${viewWidth && left + width > viewWidth ? Math.max(8, viewWidth - width - 8) : left}px`;
        panel.style.top = `${Number(rect?.bottom || 0) + 4}px`;
        menu = panel;
        trigger = anchor;
        (panel.querySelector('button') as HTMLElement | null)?.focus?.();
    };

    const onPointerDown = (event: Event): void => {
        if (!menu) return;
        const target = event.target as Node | null;
        if (target && menu.contains(target)) return;
        close();
    };
    const onKeydown = (event: Event): void => {
        if (!menu || (event as KeyboardEvent).key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        close();
    };
    doc.addEventListener?.('pointerdown', onPointerDown, true);
    doc.addEventListener?.('keydown', onKeydown, true);

    return {
        open,
        close,
        dispose: () => {
            close();
            doc.removeEventListener?.('pointerdown', onPointerDown, true);
            doc.removeEventListener?.('keydown', onKeydown, true);
        }
    };
}
