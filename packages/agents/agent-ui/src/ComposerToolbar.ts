import { formatPanelLabel as panelLabel, type UiTranslator } from './agent-ui.i18n';
import type { AgentSessionState } from './AgentSessionState';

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
export function composerLabel(state?: AgentSessionState | null): string {
    return formatComposerName(state?.activeArchetype || 'build');
}

/** `Provider / model` label for the web composer toolbar. */
export function composerModelLabel(state?: AgentSessionState | null): string {
    const provider = formatComposerProvider(state?.provider);
    const model = String(state?.model || '').trim();
    return [provider, model].filter(Boolean).join(' / ');
}

export function composerPickerLabel(translator?: UiTranslator | null): string {
    return panelLabel(translator, 'input', 'agentPicker', 'Choose agent');
}

export function composerModelPickerLabel(translator?: UiTranslator | null): string {
    return panelLabel(translator, 'input', 'modelPicker', 'Choose model');
}

export function composerSendLabel(translator: UiTranslator | null | undefined, interrupting: boolean, stopLabel: string): string {
    return interrupting ? stopLabel : panelLabel(translator, 'input', 'send', 'Send');
}

export function composerSendDisabled(state: AgentSessionState | null | undefined, interrupting: boolean): boolean {
    return !interrupting && !String(state?.input || '').trim();
}

export function openComposerMenu(state?: AgentSessionState | null): void {
    void state?.openAgentMenuAction?.();
}

export function openComposerModelMenu(state?: AgentSessionState | null): void {
    void state?.openModelMenuAction?.();
}

export function attachComposerFile(state?: AgentSessionState | null): void {
    state?.attachAction?.();
}

export function interruptComposerTurn(state?: AgentSessionState | null): void {
    state?.interruptAction?.();
}
