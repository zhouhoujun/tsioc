import { formatAgentPanelLabel as panelLabel, type AgentUiTranslator } from './agent-ui.i18n';
import type { AgentConsoleSessionState } from './AgentConsoleSessionState';

const COMPOSER_PROVIDER_LABELS: Record<string, string> = {
    deepseek: 'DeepSeek',
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    gemini: 'Gemini',
    ollama: 'Ollama'
};

function formatComposerName(value: string | undefined): string {
    const name = String(value || '').trim();
    return name ? name.charAt(0).toUpperCase() + name.slice(1) : '';
}

function formatComposerProvider(value: string | undefined): string {
    const id = String(value || '').trim();
    if (!id) {
        return '';
    }
    return COMPOSER_PROVIDER_LABELS[id.toLowerCase()] || formatComposerName(id);
}

/** Human label for the active agent profile in the web composer toolbar. */
export function composerAgentLabel(state?: AgentConsoleSessionState | null): string {
    return formatComposerName(state?.activeArchetype || 'build');
}

/** `Provider / model` label for the web composer toolbar. */
export function composerModelLabel(state?: AgentConsoleSessionState | null): string {
    const provider = formatComposerProvider(state?.provider);
    const model = String(state?.model || '').trim();
    return [provider, model].filter(Boolean).join(' / ');
}

export function composerAgentPickerLabel(translator?: AgentUiTranslator | null): string {
    return panelLabel(translator, 'input', 'agentPicker', 'Choose agent');
}

export function composerModelPickerLabel(translator?: AgentUiTranslator | null): string {
    return panelLabel(translator, 'input', 'modelPicker', 'Choose model');
}

export function composerSendLabel(translator: AgentUiTranslator | null | undefined, interrupting: boolean, stopLabel: string): string {
    return interrupting ? stopLabel : panelLabel(translator, 'input', 'send', 'Send');
}

export function composerSendGlyph(interrupting: boolean): string {
    return interrupting ? '■' : '↑';
}

export function composerSendDisabled(state: AgentConsoleSessionState | null | undefined, interrupting: boolean): boolean {
    return !interrupting && !String(state?.input || '').trim();
}

export function openComposerAgentMenu(state?: AgentConsoleSessionState | null): void {
    void state?.openAgentMenuAction?.();
}

export function openComposerModelMenu(state?: AgentConsoleSessionState | null): void {
    void state?.openModelMenuAction?.();
}

export function attachComposerFile(state?: AgentConsoleSessionState | null): void {
    state?.attachAction?.();
}

export function interruptComposerTurn(state?: AgentConsoleSessionState | null): void {
    state?.interruptAction?.();
}
