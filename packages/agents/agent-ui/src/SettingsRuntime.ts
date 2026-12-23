import type { SettingsData } from './SettingsStore';
import { applyPersistedModelProfile, applyPersistedPreferences } from './SettingsStore';
import { agentConsoleThemeNames, isThemeName, resolveTheme, type ThemeName } from './Theme';
import type { AgentUIOptions } from '@tsdi/agent';
import type { AgentSessionState } from './AgentSessionState';
import { buildThemeCatalog } from './CustomThemes';
import { CONSOLE_KEYMAP_CONTEXTS, KeymapContext } from './Keymap';
import { formatUiNotice } from './agent-ui.i18n';
import { applyPersistedLayout } from './SettingsCommands';
import { maybeShowHighlights } from './Highlights';

export function initializeTheme(state: AgentSessionState, ui?: AgentUIOptions): ThemeName {
    state.systemColorScheme = ui?.systemColorScheme === 'light' ? 'light' : 'dark';
    const name = ui?.themeName;
    if (name && isThemeName(name)) {
        state.setTheme(resolveTheme(name, state.systemColorScheme));
        return name;
    }
    state.setTheme(ui?.theme);
    return 'dark';
}

export async function restoreGlobalKeymap(self: any): Promise<void> {
        const persisted = await self.keymapStore?.load(self.state.workspace) || {};
        self.globalKeymap!.configure({ ...(self.options.ui?.keymap || {}), ...persisted });
        const contexts = await self.keymapStore?.loadContexts(self.state.workspace) || {};
        CONSOLE_KEYMAP_CONTEXTS.forEach(context => {
            if (context !== 'global' && contexts[context]) {
                self.globalKeymap!.configureContext(context, contexts[context]);
            }
        });
    }

export async function persistGlobalKeymap(self: any): Promise<void> {
        const contexts: Partial<Record<KeymapContext, Record<string, string | null>>> = {};
        CONSOLE_KEYMAP_CONTEXTS.forEach(context => {
            if (context !== 'global') {
                const bindings = self.globalKeymap!.customBindingsFor(context);
                if (Object.keys(bindings).length) contexts[context] = bindings;
            }
        });
        await self.keymapStore?.save(self.state.workspace, self.globalKeymap!.customBindings, contexts);
    }

export async function restoreTheme(self: any): Promise<void> {
        const workspace = self.resolveHistoryWorkspace();
        const definitions = self.themeStore?.loadDefinitions
            ? await self.themeStore.loadDefinitions(workspace).catch(() => [])
            : [];
        const catalog = buildThemeCatalog(definitions);
        self.state.customThemeNames = catalog.names;
        self.state.customThemes = catalog.themes;
        self.state.customThemeAnchors = catalog.anchors;
        self.state.themeCatalogErrors = catalog.errors;
        const persisted = await self.themeStore?.load(workspace);
        const theme = persisted ? self.state.customThemes[persisted] || resolveTheme(persisted, self.state.systemColorScheme) : undefined;
        if (persisted && theme) {
            self.activeThemeName = persisted;
            self.state.setTheme(theme);
        }
    }

export async function applyTheme(self: any, value: string): Promise<boolean> {
        const theme = self.state.customThemes?.[value] || resolveTheme(value, self.state.systemColorScheme);
        if (!theme) {
            const names = [...agentConsoleThemeNames, ...(self.state.customThemeNames || [])];
            self.notify(formatUiNotice(self.translator, 'unknownThemeValue', { value: value, names: names.join(', ') }));
            return true;
        }
        self.activeThemeName = value;
        self.state.setTheme(theme);
        try {
            await self.themeStore?.save(self.resolveHistoryWorkspace(), value);
        } catch (error: any) {
            self.notify(error?.message || formatUiNotice(self.translator, 'themeApplySaveFailed', { theme: value }));
            return true;
        }
        self.notify(formatUiNotice(self.translator, 'themeSet', { value: value }));
        return true;
    }

export async function restoreStatusline(self: any): Promise<void> {
        const persisted = await self.statuslineStore?.load(self.resolveHistoryWorkspace());
        if (persisted) {
            self.state.setStatusline(persisted);
        }
    }

export async function restoreTitle(self: any): Promise<void> {
        const persisted = await self.titleStore?.load(self.resolveHistoryWorkspace());
        if (persisted) {
            self.state.setTitleFields(persisted);
        }
    }

export async function restoreRawMode(self: any): Promise<void> {
        const persisted = await self.rawModeStore?.load(self.resolveHistoryWorkspace());
        if (persisted) {
            self.state.setRawMode(persisted);
        }
    }

export async function restoreSettings(self: any): Promise<void> {
        const persisted = await self.settingsStore?.load(self.resolveHistoryWorkspace());
        if (!persisted) {
            return;
        }
        if (persisted.language && self.translator?.availableLocales.includes(persisted.language)) {
            self.translator.setLocale(persisted.language);
            self.state.applyLocaleDefaults?.(persisted.language);
        }
        if (typeof persisted.vimMode === 'boolean') {
            self.state.setVimMode(persisted.vimMode);
        }
        if (typeof persisted.showThinking === 'boolean') {
            self.state.setShowThinking(persisted.showThinking);
        }
        if (typeof persisted.showTimestamps === 'boolean') {
            self.state.setShowTimestamps(persisted.showTimestamps);
        }
        if (typeof persisted.showToolOutput === 'boolean') {
            self.state.setShowToolOutput(persisted.showToolOutput);
        }
        if (typeof persisted.showUsername === 'boolean') {
            self.state.setShowUsername(persisted.showUsername);
        }
        if (typeof persisted.steerMode === 'boolean') {
            self.state.setSteerMode(persisted.steerMode);
        }
        if (typeof persisted.queueMode === 'boolean') {
            self.options.ui = { ...(self.options.ui || {}), queueMode: persisted.queueMode };
        }
        if (persisted.approvalTimeoutMs) {
            (self.runtime as any)?.setApprovalTimeout?.(persisted.approvalTimeoutMs);
        }
        if (Array.isArray(persisted.approvalAllowRules)) {
            try {
                (self.resolvedApprovalManager as any)?.setAllowRules?.(persisted.approvalAllowRules);
            } catch {
                // Optional runtime surface; the next project approval will retry.
            }
        }
        if (Array.isArray(persisted.recentCommands)) {
            self.state.recentCommands = [...persisted.recentCommands];
        }
        if (persisted.sessionApprovalRules) {
            self.state.sessionApprovalRules = { ...persisted.sessionApprovalRules };
            const manager: any = self.resolvedApprovalManager;
            for (const [sessionId, rules] of Object.entries(persisted.sessionApprovalRules)) {
                try {
                    manager?.setSessionRules?.(sessionId, rules as any);
                } catch {
                    // Optional runtime surface; the session keeps workspace rules.
                }
            }
        }
        if (persisted.messageSelectionPageSize) {
            self.state.consoleOptions = {
                ...self.state.consoleOptions,
                messageSelectionPageSize: persisted.messageSelectionPageSize
            };
        }
        if (persisted.transcriptWindowMessages) {
            self.state.consoleOptions = {
                ...self.state.consoleOptions,
                transcriptWindowMessages: persisted.transcriptWindowMessages
            };
        }
        if (persisted.activityVerbosity) {
            self.state.setActivityVerbosity(persisted.activityVerbosity);
        }
        if (persisted.timelineViewMode) {
            self.state.setTimelineMode(persisted.timelineViewMode);
        } else if (typeof persisted.timelineMode === 'boolean') {
            self.state.setTimelineMode(persisted.timelineMode ? 'compact' : 'off');
        }
        if (typeof persisted.touchMode === 'boolean') {
            // Replace the options instance instead of mutating the shared
            // default; the TUI surface reads touchMode live from this object.
            self.state.consoleOptions = { ...self.state.consoleOptions, touchMode: persisted.touchMode };
            self.options.ui = {
                ...(self.options.ui || {}),
                console: { ...(self.options.ui?.console || {}), touchMode: persisted.touchMode }
            };
        }
        applyPersistedLayout(self.state, persisted, () => self.surfaceAccessor?.restartRendering?.()); applyPersistedPreferences(self.options, persisted);
        if (!(self.options.model as any)?.explicitModel) {
            const persistedProfile = String(persisted.modelProfile || '').trim();
            const directProfile = persistedProfile.includes('/');
            const profileExists = !!persistedProfile && !!(self.options.model as any)?.profiles?.[persistedProfile];
            if (directProfile) {
                if (applyPersistedModelProfile(self.options, persistedProfile)) {
                    // The runtime holds its own options object; sync it before
                    // `openSession` reads `app.state` (otherwise the restored
                    // catalog model is overwritten by the runtime default).
                    self.runtime?.updateModelOptions?.(self.options.model);
                    self.state.setModelProfile(persistedProfile);
                } else {
                    self.state.setModelProfile('');
                    self.updateTerminalTitle();
                }
            } else if (persistedProfile) {
                if (profileExists) {
                    applyPersistedModelProfile(self.options, persistedProfile);
                }
                // Bare names may refer to profiles only the gateway knows about.
                self.state.setModelProfile(persistedProfile);
            }
        }
        if (persisted.thinkingLevel) {
            self.modelReasoningEffort = persisted.thinkingLevel;
            self.options.model = self.options.model || {};
            self.options.model.reasoningEffort = persisted.thinkingLevel;
        }
        if (typeof persisted.yoloMode === 'boolean') {
            await self.setYoloMode(persisted.yoloMode, false);
        }
        if (persisted.securityLevel) {
            self.state.securityLevel = persisted.securityLevel;
            self.state.workspaceSecurityLevel = persisted.securityLevel;
        }
        if (Array.isArray(persisted.remotes)) {
            self.state.remoteCenters = persisted.remotes;
        }
        if (typeof persisted.crossSessionMessages === 'boolean') {
            self.state.crossSessionMessages = persisted.crossSessionMessages;
        }
        // restore task & plan filter state
        if (persisted.taskFilter) {
            self.state.selectedTaskFilter = persisted.taskFilter;
            self.state.selectedTaskLineageRootId = persisted.taskLineageRootId || '';
        }
        if (persisted.planTodoFilter) { self.state.planTodoFilter = persisted.planTodoFilter; }
        if (Array.isArray(persisted.openSessionIds)) { self.state.setOpenSessionIds(persisted.openSessionIds); }
        await maybeShowHighlights(self, persisted);
    }

const settingsPersistenceQueues = new Map<string, Promise<void>>();

export async function persistSettings(self: any, patch: Partial<SettingsData>): Promise<void> {
        const workspace = self.resolveHistoryWorkspace();
        // Serialize read-modify-write per workspace: a rapid toggle followed by
        // the exit snapshot must not overwrite the other change, and overlapping
        // writes must not interleave in the settings file.
        const previous = settingsPersistenceQueues.get(workspace) || Promise.resolve();
        const next = previous.catch(() => undefined).then(async () => {
            const current = await self.settingsStore?.load(workspace) || {};
            await self.settingsStore?.save(workspace, { ...current, ...patch });
        });
        settingsPersistenceQueues.set(workspace, next);
        try {
            await next;
        } finally {
            if (settingsPersistenceQueues.get(workspace) === next) {
                settingsPersistenceQueues.delete(workspace);
            }
        }
    }
