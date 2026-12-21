import { AGENT_PERSONALITY_PRESETS } from '@tsdi/agent';
import { agentConsoleThemeNames } from './AgentConsoleTheme';
import { formatAgentUiLabel, type AgentUiTranslator } from './agent-ui.i18n';
import { activateAgentConsoleMcpTool, manageAgentConsolePlugins } from './AgentConsoleSettingsIntegrationActions';
import { applySettingsLanguage, settingsLanguageChoices } from './AgentConsoleSettingsLanguage';
import { AGENT_CONSOLE_SECURITY_LEVELS, securityLevelText } from './AgentConsolePolicyCommands';
import { listAgentProfiles } from './AgentConsoleAgentProfiles';
import { AGENT_CONSOLE_APPROVAL_TIMEOUT_SECONDS, applyApprovalTimeout, pickApprovalTimeout, readApprovalTimeoutSeconds } from './AgentConsoleSettingsApprovalTimeout';
import { actionRow, selectRow, toggleRow } from './AgentConsoleSettingsRowBuilders';
import { describeAgentConsoleWorkspaceTrust, trustAgentConsoleWorkspace } from './AgentConsoleSettingsWorkspaceTrust';
import { showAgentConsoleHooksDetail, showAgentConsoleSkillsDetail } from './AgentConsoleSettingsDetailViews';
import { openApprovalRulesPanel, readEffectiveApprovalRules } from './AgentConsoleApprovalRuleCommands';
import { applySettingsModelValue, readSettingsFastProfileChoices, readSettingsFastProfileValue, readSettingsModelChoices, readSettingsModelValue } from './AgentConsoleSettingsModel';

/**
 * Settings center schema.
 *
 * Every row is declared once here: label/description, scope (workspace /
 * global / session), effect (immediate / next turn / restart / none), the value
 * shown in the list and the action that applies it. The TUI center and the web
 * settings page render this schema, so adding a setting no longer means editing
 * the store, the command file, the i18n catalog and the web adapter separately.
 */

export type AgentConsoleSettingsSectionId =
    | 'general'
    | 'model'
    | 'permissions'
    | 'agents'
    | 'mcp'
    | 'plugins'
    | 'skills'
    | 'hooks'
    | 'keybinds'
    | 'data';

export type AgentConsoleSettingsScope = 'workspace' | 'global' | 'session';
export type AgentConsoleSettingsEffect = 'immediate' | 'next-turn' | 'restart' | 'none';

export interface AgentConsoleSettingsSection {
    id: AgentConsoleSettingsSectionId;
    labelKey: string;
    labelFallback: string;
    icon?: string;
    descriptionKey?: string;
    descriptionFallback?: string;
}

export interface AgentConsoleSettingsLabelHost {
    translator?: AgentUiTranslator | null;
}

export interface AgentConsoleSettingsHost extends AgentConsoleSettingsLabelHost {
    state: any;
    options: any;
    activeThemeName: string;
    yoloMode: boolean;
    modelReasoningEffort: string;
    runThemeCommand(args?: string): Promise<any>;
    runVimCommand(args?: string): Promise<any>;
    runDisplayCommand(args?: string): Promise<any>;
    runSteerCommand(args?: string): Promise<any>;
    runRawModeCommand(args?: string): Promise<any>;
    runFastCommand(args?: string): Promise<any>;
    runStatusCommand(): Promise<any>;
    runKeymapCommand(args: string): Promise<any>;
    runPermissionsCommand(args?: string): Promise<any>;
    runArchetypeCommand(args: string): Promise<any>;
    runPlanCommand(args: string): Promise<any>;
    runPersonalityCommand(args?: string): Promise<any>;
    runMemoriesCommand(args?: string): Promise<any>;
    runMcpCommand(args?: string): Promise<any>;
    runPluginsCommand(args?: string): Promise<any>;
    runSkillsCommand(args?: string): Promise<any>;
    runHooksCommand(): Promise<any>;
    openModelSwitcher(): Promise<any>;
    /** Apply one model/profile choice from the web settings `<select>`. */
    applySettingsModelProfile?(name: string): Promise<any>;
    openSettingsThinkingLevel(): Promise<boolean>;
    applySettingsThinkingLevel(level: string): Promise<any>;
    readSettingsSandboxMode(): Promise<string>;
    readSettingsDelegationMode(): Promise<string>;
    openSettingsLanguage(): Promise<boolean>;
    openSettingsKeybindsTab(): Promise<boolean>;
    setYoloMode(enabled: boolean, notify?: boolean): Promise<void>;
    select(title: string, options: Array<{ label: string; value: string; description?: string }>, index: number, hint?: string): Promise<string | undefined>;
    invokeTool?(name: string, input: any): Promise<any>;
    appRpc?: any;
    runtime?: any;
    /** DI application context (workspace trust resolver). */
    app?: any;
    /**
     * Browser/gateway hosts have no local trust resolver: read the workspace
     * trust flag through `project.trust_status` (null when unavailable).
     */
    readSettingsWorkspaceTrust?(): Promise<boolean | null>;
    /** Browser/gateway hosts grant trust through `project.trust`. */
    trustSettingsWorkspace?(): Promise<boolean>;
    /** Browser/gateway hosts revoke trust through `project.trust` (`untrust: true`). */
    untrustSettingsWorkspace?(): Promise<boolean>;
    persistSettings(patch: Record<string, any>): Promise<void>;
    runInternalCommand(command: string): Promise<any>;
    notify(message: string): void;
    rpcRequestContext?(): any;
}

export type AgentConsoleSettingsFieldKind = 'toggle' | 'action' | 'select';

/** Reasoning-effort tiers shared by the picker and the web select. */
const AGENT_CONSOLE_EFFORT_TIERS = ['low', 'medium', 'high', 'max'] as const;

/** One choice of a `select` row (web renders a native `<select>`). */
export interface AgentConsoleSettingsChoice {
    value: string;
    label: string;
}

export interface AgentConsoleSettingsField {
    id: string;
    section: AgentConsoleSettingsSectionId;
    labelKey: string;
    labelFallback: string;
    descriptionKey: string;
    descriptionFallback: string;
    scope: AgentConsoleSettingsScope;
    effect: AgentConsoleSettingsEffect;
    /**
     * Renderer hint: a switch (toggleRow), a button that opens a picker/action,
     * or a native `<select>` (selectRow). The terminal renders every row the
     * same way and uses `apply`, so a `select` row keeps its keyboard picker.
     */
    kind: AgentConsoleSettingsFieldKind;
    /** Raw boolean state for switch rendering (toggles only). */
    read?(host: AgentConsoleSettingsHost): boolean;
    /** Choices of a `select` row. Async values are cached by the settings center. */
    options?(host: AgentConsoleSettingsHost): AgentConsoleSettingsChoice[] | Promise<AgentConsoleSettingsChoice[]>;
    /** Current choice of a `select` row (the raw option value). */
    readValue?(host: AgentConsoleSettingsHost): string | Promise<string>;
    /** Apply an explicit choice without opening the picker (`select` rows). */
    applyValue?(host: AgentConsoleSettingsHost, value: string): Promise<unknown>;
    /** Searchable aliases (command names, legacy labels). */
    aliases?: string[];
    value(host: AgentConsoleSettingsHost): string;
    apply(host: AgentConsoleSettingsHost): Promise<unknown>;
    /** Restore the declared default (toggles only); absent for action rows. */
    reset?(host: AgentConsoleSettingsHost): Promise<unknown>;
}

/** Normalize the Extensions query / tab selection for the Integrations section. */

export const AGENT_CONSOLE_SETTINGS_SECTIONS: AgentConsoleSettingsSection[] = [
    { id: 'general', labelKey: 'agent.menu.settings.sectionGeneral', labelFallback: 'General', icon: 'sliders', descriptionKey: 'agent.menu.settings.sectionGeneralDescription', descriptionFallback: 'Theme, language and input behavior' },
    { id: 'model', labelKey: 'agent.menu.settings.sectionModel', labelFallback: 'Model', icon: 'sparkles', descriptionKey: 'agent.menu.settings.sectionModelDescription', descriptionFallback: 'Model profiles and reasoning effort' },
    { id: 'permissions', labelKey: 'agent.menu.settings.sectionPermissions', labelFallback: 'Permissions', icon: 'shield', descriptionKey: 'agent.menu.settings.sectionPermissionsDescription', descriptionFallback: 'Approval policy and workspace access' },
    { id: 'agents', labelKey: 'agent.menu.settings.sectionAgents', labelFallback: 'Agents', icon: 'users', descriptionKey: 'agent.menu.settings.sectionAgentsDescription', descriptionFallback: 'Agent behavior and context injection' },
    { id: 'mcp', labelKey: 'agent.menu.settings.sectionMcp', labelFallback: 'MCP', icon: 'mcp', descriptionKey: 'agent.menu.settings.sectionMcpDescription', descriptionFallback: 'MCP servers and active tools' },
    { id: 'plugins', labelKey: 'agent.menu.settings.sectionPlugins', labelFallback: 'Plugins', icon: 'puzzle', descriptionKey: 'agent.menu.settings.sectionPluginsDescription', descriptionFallback: 'Inspect, activate or remove plugins' },
    { id: 'skills', labelKey: 'agent.menu.settings.sectionSkills', labelFallback: 'Skills', icon: 'graduation-cap', descriptionKey: 'agent.menu.settings.sectionSkillsDescription', descriptionFallback: 'Browse installed skills' },
    { id: 'hooks', labelKey: 'agent.menu.settings.sectionHooks', labelFallback: 'Hooks', icon: 'hook', descriptionKey: 'agent.menu.settings.sectionHooksDescription', descriptionFallback: 'Registered lifecycle hooks' },
    { id: 'keybinds', labelKey: 'agent.menu.settings.sectionKeybinds', labelFallback: 'Keybinds', icon: 'keyboard', descriptionKey: 'agent.menu.settings.sectionKeybindsDescription', descriptionFallback: 'Record, unbind and reset key bindings' },
    { id: 'data', labelKey: 'agent.menu.settings.sectionData', labelFallback: 'Data & tooling', icon: 'database', descriptionKey: 'agent.menu.settings.sectionDataDescription', descriptionFallback: 'Runtime configuration, diagnostics and tooling' }
];

export function settingsCenterLabel(
    translator: AgentUiTranslator | null | undefined,
    key: string,
    fallback: string,
    params?: Record<string, any>
): string {
    return formatAgentUiLabel(translator, key, fallback, params);
}

/**
 * Row labels in the settings list/page carry only the setting name: the
 * current value is rendered in its own column. Some label templates still end
 * with `: {value}` (shared with command pickers), so drop the value suffix
 * including any unresolved/blanked placeholders.
 */
export function settingsCenterRowLabel(
    translator: AgentUiTranslator | null | undefined,
    key: string,
    fallback: string
): string {
    const label = settingsCenterLabel(translator, key, fallback);
    return label.replace(/[:：].*$/, '').trim() || fallback.replace(/[:：].*$/, '').trim() || fallback;
}

export const AGENT_CONSOLE_SETTINGS_FIELDS: AgentConsoleSettingsField[] = [
    // General / appearance / interaction
    selectRow('theme', 'general', 'agent.menu.settings.themeLabel', 'Theme: {name}', 'agent.menu.settings.themeDescription', 'apply and save a UI theme', 'global', {
        options: host => [...agentConsoleThemeNames, ...(host.state.customThemeNames || [])]
            .map(name => ({ value: name, label: name })),
        readValue: host => String(host.activeThemeName || 'dark'),
        applyValue: (host, value) => host.runThemeCommand(value),
        apply: host => host.runThemeCommand(),
        aliases: ['/theme']
    }),
    selectRow('language', 'general', 'agent.menu.settings.languageLabel', 'Language: {name}', 'agent.menu.settings.languageDescription', 'switch UI language', 'workspace', {
        options: host => settingsLanguageChoices(host).map(locale => ({ value: locale, label: locale })),
        readValue: host => host.translator?.currentLocale || 'en',
        applyValue: (host, value) => applySettingsLanguage(host, value),
        apply: host => host.openSettingsLanguage(),
        aliases: ['/language']
    }),
    toggleRow('vim', 'general', 'agent.menu.settings.vimLabel', 'Vim mode: {state}', 'agent.menu.settings.vimDescription', 'vim-style normal/insert input mode', 'workspace',
        host => !!host.state.vimMode,
        async host => {
            await host.runVimCommand('');
            await host.persistSettings({ vimMode: host.state.vimMode });
        }, { aliases: ['/vim'], defaultValue: false }),
    toggleRow('raw', 'general', 'agent.menu.settings.rawLabel', 'Raw mode: {state}', 'agent.menu.settings.rawDescription', 'plain-text scrollback rendering', 'global',
        host => !!host.state.rawMode,
        async (host, next) => {
            await host.runRawModeCommand(next ? 'on' : 'off');
        }, { aliases: ['/raw'], defaultValue: false }),
    toggleRow('thinking', 'general', 'agent.menu.settings.thinkingLabel', 'Thinking: {state}', 'agent.menu.settings.thinkingDescription', 'reasoning message visibility', 'workspace',
        host => !!host.state.showThinking,
        async host => {
            host.state.setShowThinking(!host.state.showThinking);
            await host.persistSettings({ showThinking: host.state.showThinking });
        }, { shownHidden: true, aliases: ['/thinking'], defaultValue: true }),
    toggleRow('yolo', 'general', 'agent.menu.settings.yoloLabel', 'Yolo mode: {state}', 'agent.menu.settings.yoloDescription', 'automatically approve gated tools', 'workspace',
        host => host.yoloMode === true,
        host => host.setYoloMode(!host.yoloMode), { aliases: ['/yolo'], defaultValue: false }),
    toggleRow('timestamps', 'general', 'agent.menu.settings.timestampsLabel', 'Timestamps: {state}', 'agent.menu.settings.timestampsDescription', 'message timestamp visibility', 'workspace',
        host => !!host.state.showTimestamps,
        async (host, next) => {
            await host.runDisplayCommand(next ? 'on' : 'off');
        }, { shownHidden: true, defaultValue: true }),
    selectRow('activity', 'general', 'agent.menu.settings.activityLabel', 'Activity verbosity: {level}', 'agent.menu.settings.activityDescription', 'collapse finished tool/reasoning runs into one row', 'workspace', {
        options: host => (['low', 'medium', 'high'] as const).map(level => ({
            value: level,
            label: settingsCenterLabel(
                host.translator,
                `agent.menu.settings.option${level[0].toUpperCase()}${level.slice(1)}`,
                level
            )
        })),
        readValue: host => String(host.state.activityVerbosity || 'medium'),
        applyValue: (host, value) => host.runDisplayCommand(`activity ${value}`),
        apply: host => host.runDisplayCommand('activity'),
        aliases: ['/display activity']
    }),
    toggleRow('steer', 'general', 'agent.menu.settings.steerLabel', 'Steer mode: {state}', 'agent.menu.settings.steerDescription', 'Enter interrupts the running turn instead of queueing', 'workspace',
        host => host.state.steerMode === true,
        async (host, next) => {
            await host.runSteerCommand(next ? 'on' : 'off');
        }, { aliases: ['/steer'], defaultValue: false }),
    toggleRow('queueMode', 'general', 'agent.menu.settings.queueModeLabel', 'Queue mode: {state}', 'agent.menu.settings.queueModeDescription', 'Enter during a running turn queues instead of cancelling', 'workspace',
        host => host.options.ui?.queueMode !== false,
        async host => {
            const next = host.options.ui?.queueMode === false;
            host.options.ui = { ...(host.options.ui || {}), queueMode: next };
            await host.persistSettings({ queueMode: next });
        }, { defaultValue: true, aliases: ['/queue'] }),
    selectRow('transcriptWindow', 'general', 'agent.menu.settings.transcriptWindowLabel', 'Transcript window', 'agent.menu.settings.transcriptWindowDescription', 'rows rendered while following the latest message', 'workspace', {
        options: host => [20, 40, 80, 120].map(size => ({
            value: String(size),
            label: settingsCenterLabel(host.translator, 'agent.menu.settings.optionMessages', '{count} messages', { count: size })
        })),
        readValue: host => String(Number(host.state.consoleOptions?.transcriptWindowMessages) || 40),
        applyValue: async (host, value) => {
            const size = Number(value) as 20 | 40 | 80 | 120;
            host.state.consoleOptions = { ...host.state.consoleOptions, transcriptWindowMessages: size };
            await host.persistSettings({ transcriptWindowMessages: size });
        },
        apply: async host => {
            const sizes = [20, 40, 80, 120];
            const current = Number(host.state.consoleOptions?.transcriptWindowMessages) || 40;
            const picked = await host.select(
                settingsCenterLabel(host.translator, 'agent.menu.settings.transcriptWindowTitle', 'Settings · Transcript window'),
                sizes.map(size => ({
                    label: `${settingsCenterLabel(host.translator, 'agent.menu.settings.optionMessages', '{count} messages', { count: size })}${size === current ? ' ●' : ''}`,
                    value: String(size),
                    description: settingsCenterLabel(host.translator, 'agent.menu.settings.transcriptWindowOption', 'keep the newest {count} rows in the viewport', { count: size })
                })),
                Math.max(0, sizes.indexOf(current)),
                settingsCenterLabel(host.translator, 'agent.hint.enterApplyClose', 'enter apply   esc close')
            );
            if (!picked) return;
            const size = Number(picked) as 20 | 40 | 80 | 120;
            host.state.consoleOptions = { ...host.state.consoleOptions, transcriptWindowMessages: size };
            await host.persistSettings({ transcriptWindowMessages: size });
        },
        aliases: ['/display window']
    }),
    selectRow('pagerSize', 'general', 'agent.menu.settings.pagerSizeLabel', 'Message page size: {count}', 'agent.menu.settings.pagerSizeDescription', 'rows moved by page up/down in transcript navigation', 'workspace', {
        options: host => [4, 6, 10].map(size => ({
            value: String(size),
            label: settingsCenterLabel(host.translator, 'agent.menu.settings.optionRows', '{count} rows', { count: size })
        })),
        readValue: host => String(Number(host.state.consoleOptions?.messageSelectionPageSize) || 6),
        applyValue: async (host, value) => {
            const size = Number(value) as 4 | 6 | 10;
            host.state.consoleOptions = { ...host.state.consoleOptions, messageSelectionPageSize: size };
            await host.persistSettings({ messageSelectionPageSize: size });
        },
        apply: async host => {
            const sizes = [4, 6, 10];
            const current = Number(host.state.consoleOptions?.messageSelectionPageSize) || 6;
            const picked = await host.select(
                settingsCenterLabel(host.translator, 'agent.menu.settings.pagerSizeTitle', 'Settings · Message page size'),
                sizes.map(size => ({
                    label: `${settingsCenterLabel(host.translator, 'agent.menu.settings.optionRows', '{count} rows', { count: size })}${size === current ? ' ●' : ''}`,
                    value: String(size),
                    description: settingsCenterLabel(host.translator, 'agent.menu.settings.pagerSizeOption', 'jump {count} messages per page', { count: size })
                })),
                Math.max(0, sizes.indexOf(current)),
                settingsCenterLabel(host.translator, 'agent.hint.enterApplyClose', 'enter apply   esc close')
            );
            if (!picked) return;
            const size = Number(picked) as 4 | 6 | 10;
            host.state.consoleOptions = { ...host.state.consoleOptions, messageSelectionPageSize: size };
            await host.persistSettings({ messageSelectionPageSize: size });
        },
        aliases: ['/display pager']
    }),
    toggleRow('tooloutput', 'general', 'agent.menu.settings.toolOutputLabel', 'Tool output: {state}', 'agent.menu.settings.toolOutputDescription', 'tool output visibility in messages', 'workspace',
        host => !!host.state.showToolOutput,
        async host => {
            host.state.setShowToolOutput(!host.state.showToolOutput);
            await host.persistSettings({ showToolOutput: host.state.showToolOutput });
        }, { shownHidden: true, defaultValue: true }),
    toggleRow('username', 'general', 'agent.menu.settings.usernameLabel', 'Username: {state}', 'agent.menu.settings.usernameDescription', 'username label visibility', 'workspace',
        host => !!host.state.showUsername,
        async host => {
            host.state.setShowUsername(!host.state.showUsername);
            await host.persistSettings({ showUsername: host.state.showUsername });
        }, { shownHidden: true, defaultValue: true }),
    toggleRow('title', 'general', 'agent.menu.settings.windowTitleLabel', 'Window title: {state}', 'agent.menu.settings.windowTitleDescription', 'terminal/document title sync', 'workspace',
        host => host.options.ui?.terminalTitle !== false,
        async host => {
            host.options.ui = { ...(host.options.ui || {}), terminalTitle: !(host.options.ui?.terminalTitle !== false) };
        }),
    toggleRow('highlights', 'general', 'agent.menu.settings.highlightsLabel', 'Release highlights: {state}', 'agent.menu.settings.highlightsDescription', 'show what changed after an upgrade', 'workspace',
        host => host.options.ui?.highlights !== false,
        async (host, next: boolean) => {
            host.options.ui = { ...(host.options.ui || {}), highlights: next };
            await host.persistSettings({ highlights: next });
        }, { defaultValue: true }),
    toggleRow('touch', 'general', 'agent.menu.settings.touchLabel', 'Touch mode: {state}', 'agent.menu.settings.touchDescription', 'swipe scrolls; taps still click', 'workspace',
        host => host.state.consoleOptions?.touchMode === true,
        async host => {
            const next = host.state.consoleOptions?.touchMode !== true;
            host.state.setConsoleOptions({ touchMode: next });
            await host.persistSettings({ touchMode: next });
        }),

    // Model
    selectRow('model', 'model', 'agent.menu.settings.fieldModel', 'Model: {name}', 'agent.menu.settings.fieldModelDescription', 'switch the active model profile', 'global', {
        options: host => readSettingsModelChoices(host),
        readValue: host => readSettingsModelValue(host),
        applyValue: (host, value) => applySettingsModelValue(host, value),
        value: host => String(host.options?.model?.model || '-'),
        apply: host => host.openModelSwitcher(),
        effect: 'next-turn',
        aliases: ['/model']
    }),
    selectRow('thinkingLevel', 'model', 'agent.menu.settings.providerThinkingLevel', 'Thinking level: {level}', 'agent.menu.settings.providerThinkingLevelDescription', 'set model reasoning effort', 'global', {
        options: host => AGENT_CONSOLE_EFFORT_TIERS.map(tier => {
            const fallback = `${tier[0].toUpperCase()}${tier.slice(1)}`;
            return {
                value: tier,
                label: settingsCenterLabel(host.translator, `agent.menu.settings.option${fallback}`, fallback)
            };
        }),
        readValue: host => String(host.modelReasoningEffort || 'medium'),
        applyValue: (host, value) => host.applySettingsThinkingLevel(value),
        apply: host => host.openSettingsThinkingLevel(),
        effect: 'next-turn',
        aliases: ['/thinking level']
    }),
    selectRow('fast', 'model', 'agent.menu.settings.providerFast', 'Fast/strong profile', 'agent.menu.settings.providerFastDescription', 'switch between fast and strong profiles', 'global', {
        options: host => readSettingsFastProfileChoices(host),
        readValue: host => readSettingsFastProfileValue(host),
        applyValue: (host, value) => applySettingsModelValue(host, value),
        value: host => String(host.state?.modelProfile || ''),
        apply: host => host.runFastCommand(),
        effect: 'next-turn',
        aliases: ['/fast']
    }),
    actionRow('status', 'model', 'agent.menu.settings.providerStatus', 'Session status', 'agent.menu.settings.providerStatusDescription', 'show current model / archetype / modes', 'session', 'none',
        host => host.runStatusCommand(), () => '', ['/status']),

    // Permissions
    selectRow('securityLevel', 'permissions', 'agent.menu.settings.fieldSecurityLevel', 'Security level: {level}', 'agent.menu.settings.fieldSecurityLevelDescription', 'read-only, ask, auto or full access', 'workspace', {
        options: host => AGENT_CONSOLE_SECURITY_LEVELS.map(level => ({
            value: level,
            label: securityLevelText(host.translator, level)
        })),
        readValue: host => String(host.state.securityLevel || (host.yoloMode ? 'auto' : 'ask')),
        applyValue: (host, value) => host.runPermissionsCommand(`level ${value}`),
        apply: host => host.runPermissionsCommand('level'),
        aliases: ['/permissions level']
    }),
    selectRow('sessionSecurityLevel', 'permissions', 'agent.menu.settings.fieldSessionSecurityLevel', 'Session security level: {level}', 'agent.menu.settings.fieldSessionSecurityLevelDescription', 'override the workspace level for this tab only (/permissions session)', 'session', {
        options: host => [
            { value: '', label: settingsCenterLabel(host.translator, 'agent.menu.settings.optionWorkspaceDefault', 'Workspace default') },
            ...AGENT_CONSOLE_SECURITY_LEVELS.map(level => ({ value: level, label: securityLevelText(host.translator, level) }))
        ],
        readValue: host => String(host.state.sessionSecurityLevels?.[host.state.sessionId] || ''),
        applyValue: (host, value) => host.runPermissionsCommand(value ? `session ${value}` : 'session default'),
        apply: host => host.runPermissionsCommand('session'),
        aliases: ['/permissions session']
    }),
    selectRow('sandbox', 'permissions', 'agent.menu.settings.fieldSandbox', 'Sandbox: {mode}', 'agent.menu.settings.fieldSandboxDescription', 'OS-level isolation for executed commands', 'session', {
        options: host => [
            { value: 'default', label: settingsCenterLabel(host.translator, 'agent.menu.settings.optionSandboxDefault', 'Default') },
            { value: 'off', label: settingsCenterLabel(host.translator, 'agent.menu.settings.optionSandboxOff', 'Off') },
            { value: 'workspace', label: settingsCenterLabel(host.translator, 'agent.menu.settings.optionSandboxWorkspace', 'Workspace') },
            { value: 'network-block', label: settingsCenterLabel(host.translator, 'agent.menu.settings.optionSandboxNetworkBlock', 'Network blocked') }
        ],
        readValue: host => host.readSettingsSandboxMode(),
        applyValue: (host, value) => host.runPermissionsCommand(`sandbox ${value}`),
        apply: host => host.runPermissionsCommand('sandbox'),
        aliases: ['/permissions sandbox']
    }),
    actionRow('approvals', 'permissions', 'agent.menu.settings.fieldApprovals', 'Pending approvals', 'agent.menu.settings.fieldApprovalsDescription', 'review and answer approval requests', 'session', 'none',
        host => host.runInternalCommand('/approvals'), host => String(host.state.pendingApprovals?.length || 0), ['/approvals']),
    selectRow('approvalTimeout', 'permissions', 'agent.menu.settings.approvalTimeoutLabel', 'Approval timeout: {seconds}s', 'agent.menu.settings.approvalTimeoutDescription', 'how long an approval waits before it times out', 'workspace', {
        options: host => AGENT_CONSOLE_APPROVAL_TIMEOUT_SECONDS.map(value => ({
            value: String(value),
            label: settingsCenterLabel(host.translator, 'agent.menu.settings.optionSeconds', '{count}s', { count: value })
        })),
        readValue: host => String(readApprovalTimeoutSeconds(host)),
        value: host => `${readApprovalTimeoutSeconds(host)}s`,
        applyValue: (host, value) => applyApprovalTimeout(host, Number(value)),
        apply: host => pickApprovalTimeout(host),
        aliases: ['/permissions timeout']
    }),
    actionRow('approvalRules', 'permissions', 'agent.menu.settings.approvalRulesLabel', 'Approval rules: {count}', 'agent.menu.settings.approvalRulesDescription', 'ordered ask/allow/deny rules (last match wins)', 'workspace', 'immediate',
        host => openApprovalRulesPanel(host as any),
        host => String(readEffectiveApprovalRules(host.options).length), ['/permissions rules']),
    actionRow('sessionApprovalRules', 'permissions', 'agent.menu.settings.sessionApprovalRulesLabel', 'Session approval rules: {count}', 'agent.menu.settings.sessionApprovalRulesDescription', 'override workspace rules for this tab only (workspace deny still wins)', 'session', 'immediate',
        host => host.runPermissionsCommand('rules session panel'), host => String((host.state.sessionApprovalRules?.[host.state.sessionId] || []).length), ['/permissions rules session']),
    toggleRow('readOnlyShell', 'permissions', 'agent.menu.settings.readOnlyShellLabel', 'Skip approval for read-only commands: {state}', 'agent.menu.settings.readOnlyShellDescription', 'git status, ls and cat run without prompting; pipes, redirects and writes still ask', 'workspace',
        host => host.options?.policy?.approval?.readOnlyShell === true,
        async host => {
            const next = host.options?.policy?.approval?.readOnlyShell !== true;
            try {
                if (host.appRpc) {
                    await host.appRpc.request('settings.ui.set', { readOnlyShell: next }).catch(() => undefined);
                }
                host.options.policy = {
                    ...(host.options.policy || {}),
                    approval: { ...(host.options.policy?.approval || {}), readOnlyShell: next }
                };
                await host.persistSettings({ readOnlyShell: next });
            } catch (error: any) {
                host.notify(error?.message || String(error));
            }
        },
        { defaultValue: false }),
    actionRow('workspaceTrust', 'permissions', 'agent.menu.settings.trustLabel', 'Workspace trust: {state}', 'agent.menu.settings.trustDescription', 'mutating tools are blocked until the workspace is trusted', 'workspace', 'immediate',
        host => trustAgentConsoleWorkspace(host), host => describeAgentConsoleWorkspaceTrust(host), ['/permissions trust']),
    actionRow('permissionsInspect', 'permissions', 'agent.menu.settings.fieldPermissionsInspect', 'Permission inspector', 'agent.menu.settings.fieldPermissionsInspectDescription', 'explain why a tool would be allowed or denied', 'workspace', 'none',
        host => host.runPermissionsCommand('inspect'), () => '', ['/permissions inspect']),

    // Agents
    selectRow('archetype', 'agents', 'agent.menu.settings.fieldArchetype', 'Agent profile: {name}', 'agent.menu.settings.fieldArchetypeDescription', 'default archetype for this session', 'session', {
        options: async host => (await listAgentProfiles(host as any))
            .filter(profile => profile.mode !== 'subagent')
            .map(profile => ({
                value: profile.name,
                label: profile.description ? `${profile.name} — ${profile.description}` : profile.name
            })),
        readValue: host => String(host.state.activeArchetype || 'build'),
        applyValue: (host, value) => host.runArchetypeCommand(value),
        apply: host => host.runArchetypeCommand(''),
        effect: 'next-turn',
        aliases: ['/archetype']
    }),
    toggleRow('plan', 'agents', 'agent.menu.settings.fieldPlan', 'Plan mode: {state}', 'agent.menu.settings.fieldPlanDescription', 'read-only planning before implementation', 'session',
        host => !!host.state.planMode,
        async (host, next) => {
            await host.runPlanCommand(next ? 'on' : 'off');
        }, { aliases: ['/plan'], defaultValue: false }),
    selectRow('personality', 'agents', 'agent.menu.settings.fieldPersonality', 'Personality: {name}', 'agent.menu.settings.fieldPersonalityDescription', 'response style for this workspace', 'workspace', {
        options: host => [
            { value: '', label: settingsCenterLabel(host.translator, 'agent.menu.settings.optionNone', 'None') },
            ...Object.keys(AGENT_PERSONALITY_PRESETS).map(name => ({ value: name, label: name }))
        ],
        readValue: host => String(host.options?.ui?.personality || ''),
        applyValue: (host, value) => host.runPersonalityCommand(value ? `set ${value}` : 'unset'),
        apply: host => host.runPersonalityCommand(''),
        effect: 'next-turn',
        aliases: ['/personality']
    }),
    toggleRow('memories', 'agents', 'agent.menu.settings.fieldMemories', 'Project memories: {state}', 'agent.menu.settings.fieldMemoriesDescription', 'inject project memory into turns', 'workspace',
        host => host.options?.ui?.memoryInjection !== false,
        async (host, next) => {
            await host.runMemoriesCommand(next ? 'on' : 'off');
        }, { aliases: ['/memories'], defaultValue: true }),
    toggleRow('crossSessionMessages', 'agents', 'agent.menu.settings.crossSessionMessagesLabel', 'Cross-session messages: {state}', 'agent.menu.settings.crossSessionMessagesDescription', 'allow /msg between sessions (agent teams)', 'workspace',
        host => host.state.crossSessionMessages === true,
        async (host, next: boolean) => {
            host.state.crossSessionMessages = next;
            await host.persistSettings({ crossSessionMessages: next });
        }, { defaultValue: false }),
    selectRow('delegation', 'agents', 'agent.menu.settings.fieldDelegation', 'Delegation mode: {mode}', 'agent.menu.settings.fieldDelegationDescription', 'how sub-agents may be delegated', 'session', {
        options: host => [
            { value: 'default', label: settingsCenterLabel(host.translator, 'agent.menu.settings.optionDelegationDefault', 'Workspace default') },
            { value: 'disabled', label: settingsCenterLabel(host.translator, 'agent.menu.settings.optionDelegationDisabled', 'Disabled') },
            { value: 'explicit', label: settingsCenterLabel(host.translator, 'agent.menu.settings.optionDelegationExplicit', 'Explicit') },
            { value: 'proactive', label: settingsCenterLabel(host.translator, 'agent.menu.settings.optionDelegationProactive', 'Proactive') }
        ],
        readValue: host => host.readSettingsDelegationMode(),
        applyValue: (host, value) => host.runInternalCommand(`/delegation mode ${value}`),
        apply: host => host.runInternalCommand('/delegation mode'),
        effect: 'next-turn',
        aliases: ['/delegation mode']
    }),

    // MCP
    actionRow('mcp', 'mcp', 'agent.menu.settings.fieldMcp', 'MCP servers', 'agent.menu.settings.fieldMcpDescription', 'list MCP servers and active tools', 'session', 'none',
        host => host.runMcpCommand(''), host => String((host.state.tools || []).filter((tool: any) => String(tool?.name || '').startsWith('mcp.')).length), ['/mcp']),
    selectRow('mcpToolActivate', 'mcp', 'agent.menu.settings.mcpActivateTitle', 'Activate MCP tool', 'agent.menu.settings.mcpActivateToolDescription', 'enable an inactive MCP tool for this session', 'session', {
        options: host => {
            const inactive = (host.state.tools || [])
                .filter((tool: any) => String(tool?.name || '').startsWith('mcp.') && !tool.active);
            return inactive.length
                ? inactive.map((tool: any) => ({ value: String(tool.name), label: String(tool.name) }))
                : [{ value: '', label: settingsCenterLabel(host.translator, 'agent.menu.settings.mcpAllToolsActive', 'All MCP tools active') }];
        },
        readValue: () => '',
        value: host => String((host.state.tools || []).filter((tool: any) => String(tool?.name || '').startsWith('mcp.') && tool.active).length) + ' active',
        applyValue: (host, value) => value ? activateAgentConsoleMcpTool(host, value) : Promise.resolve(),
        apply: host => activateAgentConsoleMcpTool(host),
        aliases: ['/mcp activate']
    }),

    // Plugins
    actionRow('plugins', 'plugins', 'agent.menu.settings.fieldPlugins', 'Plugins', 'agent.menu.settings.fieldPluginsDescription', 'inspect, activate or remove plugins', 'workspace', 'none',
        host => manageAgentConsolePlugins(host), () => '', ['/plugins']),

    // Skills
    actionRow('skills', 'skills', 'agent.menu.settings.fieldSkills', 'Skills', 'agent.menu.settings.fieldSkillsDescription', 'browse installed skills', 'workspace', 'none',
        host => showAgentConsoleSkillsDetail(host), () => '', ['/skills']),

    // Hooks
    actionRow('hooks', 'hooks', 'agent.menu.settings.fieldHooks', 'Hooks', 'agent.menu.settings.fieldHooksDescription', 'registered lifecycle hooks', 'workspace', 'none',
        host => showAgentConsoleHooksDetail(host), () => '', ['/hooks']),

    // Keybinds
    actionRow('keybindsOpen', 'keybinds', 'agent.menu.settings.keybindsTitle', 'Keybinds', 'agent.menu.settings.keybindsListDescription', 'list, record or reset key bindings', 'workspace', 'immediate',
        host => host.openSettingsKeybindsTab(), () => '', ['/keymap']),
    actionRow('keybindsList', 'keybinds', 'agent.menu.settings.keybindsList', 'List bindings', 'agent.menu.settings.keybindsListDescription', 'show effective key bindings', 'workspace', 'none',
        host => host.runKeymapCommand('list'), () => '', ['/keymap list']),
    actionRow('keybindsReset', 'keybinds', 'agent.menu.settings.keybindsReset', 'Reset to defaults', 'agent.menu.settings.keybindsResetDescription', 'restore default key bindings', 'workspace', 'immediate',
        host => host.runKeymapCommand('reset'), () => '', ['/keymap reset']),

    // Data & tooling
    actionRow('sessions', 'data', 'agent.menu.settings.dataSessions', 'Sessions', 'agent.menu.settings.dataSessionsDescription', 'switch, archive or resume sessions', 'workspace', 'none',
        host => host.runInternalCommand('/sessions'), () => '', ['/sessions']),
    actionRow('remoteCenters', 'data', 'agent.menu.settings.dataRemotes', 'Remote centers: {count}', 'agent.menu.settings.dataRemotesDescription', 'read-only session lists from other gateways', 'workspace', 'none',
        host => host.runInternalCommand('/remotes'), host => String(host.state.remoteCenters?.length || 0), ['/remotes']),
    actionRow('export', 'data', 'agent.menu.settings.dataExport', 'Export transcript', 'agent.menu.settings.dataExportDescription', 'write the session transcript to a file', 'workspace', 'none',
        host => host.runInternalCommand('/export'), () => '', ['/export']),
    actionRow('diagnostics', 'data', 'agent.menu.settings.dataDiagnostics', 'Diagnostics', 'agent.menu.settings.dataDiagnosticsDescription', 'environment, models and health checks', 'workspace', 'none',
        host => host.runInternalCommand('/diagnostics'), () => '', ['/diagnostics']),
    actionRow('reload', 'data', 'agent.menu.settings.dataReload', 'Reload configuration', 'agent.menu.settings.dataReloadDescription', 're-read workspace settings, theme and keymap', 'workspace', 'immediate',
        host => host.runInternalCommand('/reload'), () => '', ['/reload']),
    actionRow('debugConfig', 'data', 'agent.menu.settings.dataDebugConfig', 'Debug config', 'agent.menu.settings.dataDebugConfigDescription', 'show the resolved runtime configuration', 'workspace', 'none',
        host => host.runInternalCommand('/debug-config'), () => '', ['/debug-config']),
    actionRow('restart', 'data', 'agent.menu.settings.dataRestart', 'Restart', 'agent.menu.settings.dataRestartDescription', 'restart the CLI in-process', 'workspace', 'none',
        host => host.runInternalCommand('/restart'), () => '', ['/restart'])
];

export function describeSettingsScope(
    translator: AgentUiTranslator | null | undefined,
    scope: AgentConsoleSettingsScope
): string {
    if (scope === 'global') {
        return settingsCenterLabel(translator, 'agent.menu.settings.scopeGlobal', 'global');
    }
    if (scope === 'session') {
        return settingsCenterLabel(translator, 'agent.menu.settings.scopeSession', 'session');
    }
    return settingsCenterLabel(translator, 'agent.menu.settings.scopeWorkspace', 'workspace');
}

export function describeSettingsEffect(
    translator: AgentUiTranslator | null | undefined,
    effect: AgentConsoleSettingsEffect
): string {
    if (effect === 'next-turn') {
        return settingsCenterLabel(translator, 'agent.menu.settings.effectNextTurn', 'next turn');
    }
    if (effect === 'restart') {
        return settingsCenterLabel(translator, 'agent.menu.settings.effectRestart', 'needs restart');
    }
    if (effect === 'none') {
        return '';
    }
    return settingsCenterLabel(translator, 'agent.menu.settings.effectImmediate', 'immediate');
}
