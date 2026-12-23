import type { Options } from './StateTypes';
import { EN_MESSAGE_STATUS_LABELS, ZH_CONSOLE_HINTS, ZH_MESSAGE_STATUS_LABELS } from './StateTypes';
import { DEFAULT_TIMELINE_LABELS, EN_TIMELINE_LABELS } from './TimelineWindow';
import { agentConsoleAllCommandHints } from './CommandRegistry';
import { InputHistoryController, DefaultInputHistoryController } from './InputHistory';
import { FocusLayers, DefaultFocusLayers } from './FocusLayers';
import { OverlayController } from './Overlay';
import type { ReviewAnnotation } from './StateTypes';
import { formatUiLabel } from './agent-ui.i18n';
import {
    getAnnotationCache as getAnnotationCacheInState,
    setAnnotationCache as setAnnotationCacheInState
} from './ReviewAnnotations';
import type { AgentSessionState } from './AgentSessionState';
import { SessionActionsHost } from './SessionActionsHost';

/** Locale defaults, translated labels and annotation cache facade. */
export abstract class SessionLocaleHost extends SessionActionsHost {
    /** Optional host-owned locale state shared across independently mounted views. */
    localeState?: { locale: string };
    /** Bumped on every locale switch so bindings in sibling views can track it. */
    localeRevision = 0;
    protected localeOptionOverrides: Partial<Required<Options>> = {};
    protected hostProvidedOptions = new Set<string>();
    protected abstract self(): AgentSessionState;
    abstract translator?: import('@tsdi/i18n').TranslatorService;

    get inputFocused(): boolean {
        return !this.focusLayers.blocksComposerInput();
    }

    /** Align built-in labels and keyboard hints with the resolved host locale. */
    applyLocaleDefaults(locale?: string): void {
        if (locale && this.localeState) this.localeState.locale = locale;
        if (locale) this.localeRevision = (this.localeRevision || 0) + 1;
        const normalized = String(locale || '').trim().toLowerCase();
        this.localeOptionOverrides = normalized.startsWith('zh')
            ? { ...ZH_CONSOLE_HINTS, messageStatusLabels: ZH_MESSAGE_STATUS_LABELS, timelineLabels: DEFAULT_TIMELINE_LABELS }
            : normalized
                ? { messageStatusLabels: EN_MESSAGE_STATUS_LABELS, timelineLabels: EN_TIMELINE_LABELS }
                : {};
        for (const key of Object.keys(this.localeOptionOverrides)) {
            if (!this.hostProvidedOptions.has(key)) (this.consoleOptions as any)[key] = (this.localeOptionOverrides as any)[key];
        }
        // The plan row is built from translated copy; rebuild it when the host locale arrives.
        if (this.planTodos.length) this.planMessage = this.buildPlanMessage();
    }
    readonly inputHistoryController: InputHistoryController = new DefaultInputHistoryController(this as unknown as AgentSessionState);
    readonly focusLayers: FocusLayers = new DefaultFocusLayers(this as unknown as AgentSessionState);

    /** Derived from the focus layer stack: the composer owns the keyboard unless a layer claims it. */
    /** Localized labels for the inline suggestion menu (command groups, mention kinds). */
    suggestionLabels(): import('./Suggestions').SuggestionLabels {
        const label = (key: string, fallback: string) => this.translateLabel(key, undefined, fallback);
        return {
            describe: (key: string, fallback: string) => this.translateLabel(key, undefined, fallback),
            groupLabels: Object.fromEntries((['core', 'session', 'display', 'input', 'review', 'hooks', 'delegation', 'system'] as const)
                .map(group => [group, label(`agent.command.group.${group}`, group)])),
            mentionKinds: {
                folder: label('agent.mention.folder', 'folder'),
                directory: label('agent.mention.folder', 'folder'),
                file: label('agent.mention.file', 'file'),
                skill: label('agent.mention.skill', 'skill'),
                plugin: label('agent.mention.plugin', 'plugin')
            }
        };
    }

    /** Localized label for derived status/error strings (see formatUiLabel). */
    translateLabel(key: string, params: Record<string, any> | undefined, fallback: string): string {
        return formatUiLabel(this.translator, key, fallback, params);
    }

    getAnnotationCache(): Record<string, Record<string, ReviewAnnotation>> {
        return getAnnotationCacheInState(this.self());
    }
    setAnnotationCache(cache: Record<string, Record<string, ReviewAnnotation>>): void {
        setAnnotationCacheInState(this.self(), cache);
    }
    get timelineMode(): boolean {
        return this.timelineViewMode !== 'off';
    }
    get commandHints(): string[] {
        return agentConsoleAllCommandHints(this.injectedCommandHints);
    }

    setSuppressSuggestionMenu(suppressed: boolean): void { this.suppressSuggestionMenu = suppressed; }
    overlayController = new OverlayController();
}
