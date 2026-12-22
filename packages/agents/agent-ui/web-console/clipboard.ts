import type { AgentWebSessionCopyItem } from '../src/AgentSessionCopyModel';

export interface AgentWebClipboardEnvironment {
    clipboard?: { writeText?(text: string): Promise<void> } | null;
    document?: Document | null;
}

/** Browser-safe clipboard write: async Clipboard API first, selection copy fallback. */
export async function writeAgentWebClipboard(
    text: string,
    environment: AgentWebClipboardEnvironment = defaultClipboardEnvironment()
): Promise<boolean> {
    const value = String(text ?? '');
    const clipboard = environment.clipboard;
    if (clipboard?.writeText) {
        try {
            await clipboard.writeText(value);
            return true;
        } catch {
            // Fall through to the selection copy path (insecure host / denied permission).
        }
    }
    const doc = environment.document;
    if (!doc?.body || typeof doc.createElement !== 'function') {
        return false;
    }
    let area: HTMLTextAreaElement | undefined;
    try {
        area = doc.createElement('textarea');
        area.value = value;
        area.setAttribute('readonly', '');
        area.className = 'agent-web-clipboard-fallback';
        area.style.position = 'fixed';
        area.style.left = '-9999px';
        area.style.top = '-9999px';
        area.style.width = '1px';
        area.style.height = '1px';
        area.style.opacity = '0';
        doc.body.appendChild(area);
        if (typeof area.select === 'function') {
            area.select();
        }
        return typeof doc.execCommand === 'function' ? doc.execCommand('copy') : false;
    } catch {
        return false;
    } finally {
        area?.remove?.();
    }
}

function defaultClipboardEnvironment(): AgentWebClipboardEnvironment {
    const scope = globalThis as {
        navigator?: { clipboard?: { writeText?(text: string): Promise<void> } };
        document?: Document;
    };
    try {
        return { clipboard: scope.navigator?.clipboard, document: scope.document };
    } catch {
        return { document: scope.document };
    }
}

export interface AgentWebSessionCopyHost {
    sessionMenuOpen: boolean;
    webText(key: string, params?: Record<string, unknown>): string;
    showToast(message: string): void;
}

export async function copyAgentWebSessionItem(
    host: AgentWebSessionCopyHost,
    item: AgentWebSessionCopyItem,
    environment?: AgentWebClipboardEnvironment
): Promise<boolean> {
    host.sessionMenuOpen = false;
    const copied = await writeAgentWebClipboard(item.value, environment);
    host.showToast(copied ? item.toast : host.webText('copyFailed', { value: item.value }));
    return copied;
}
