import { dismissBackgroundPanels } from './AgentConsoleDialogExclusivity';
import type { AgentConsoleKeymapContext } from './AgentConsoleKeymap';
import type { AgentConsoleSettingsKeybinding } from './AgentConsoleSettingsKeybinds';
import { applyAgentConsoleWorkspaceTrust, refreshAgentConsoleWorkspaceTrust } from './AgentConsoleSettingsTrust';
import { applyAgentConsoleSettingsPluginAction, clearAgentConsoleSettingsCardActions, installAgentConsoleSettingsCardActions, readAgentConsoleSettingsSkillDetail, refreshSettingsIntegrations, type AgentConsoleSettingsPluginAction } from './AgentConsoleSettingsIntegrationActions';
import { applyAgentConsoleSettingsApprovalRule, refreshSettingsApprovalRules, type AgentConsoleSettingsApprovalRuleAction, type AgentConsoleSettingsApprovalRulesView } from './AgentConsoleSettingsApprovalRulesView';
import { syncAgentConsoleSettingsDiagnostics } from './AgentConsoleSettingsDiagnosticsView';
import { refreshSettingsOpenSection, refreshSettingsSectionChange } from './AgentConsoleSettingsSectionRefresh';
import type { AgentConsoleSettingsHook, AgentConsoleSettingsMcpServer, AgentConsoleSettingsPlugin, AgentConsoleSettingsSkill } from './AgentConsoleSettingsIntegrations';
import {
    AGENT_CONSOLE_SETTINGS_FIELDS,
    AGENT_CONSOLE_SETTINGS_SECTIONS,
    AgentConsoleSettingsChoice,
    AgentConsoleSettingsField,
    AgentConsoleSettingsHost,
    AgentConsoleSettingsIntegrationTab,
    AgentConsoleSettingsSectionId,
    describeSettingsEffect,
    describeSettingsScope,
    normalizeAgentConsoleSettingsIntegrationTab,
    settingsCenterLabel,
    settingsCenterRowLabel
} from './AgentConsoleSettingsSchema';

/** One rendered row of the settings center (list item + badges). */
export interface AgentConsoleSettingsRow {
    id: string;
    section: AgentConsoleSettingsSectionId;
    label: string;
    value: string;
    description: string;
    scope: string;
    effect: string;
    aliases: string;
    selected: boolean;
    /** Switch, button, or native select in the web settings page. */
    kind: 'toggle' | 'action' | 'select';
    /** Raw toggle state (ignores the localized on/off label). */
    checked: boolean;
    /** Choices of a `select` row. */
    options?: AgentConsoleSettingsChoice[];
    /** Current choice of a `select` row (raw option value). */
    currentValue?: string;
    /** Toggle rows with a declared default expose a reset action. */
    canReset: boolean;
}

export interface AgentConsoleSettingsCenterState {
    closeTextOverlay?(): void;
    settingsCenterOpen: boolean;
    settingsCenterSection: AgentConsoleSettingsSectionId;
    settingsCenterQuery: string;
    settingsCenterIndex: number;
    /** First visible dialog section when paged; -1 follows the active section. */
    settingsCenterSectionStart: number;
    settingsPageIntegrationTab?: AgentConsoleSettingsIntegrationTab;
    settingsCenterRows: AgentConsoleSettingsRow[];
    settingsCenterTitle: string;
    settingsCenterMeta: string;
    settingsCenterHint: string;
    settingsCenterPickAction?: (id: string) => void | Promise<void>;
    settingsCenterSectionPickAction?: (id: AgentConsoleSettingsSectionId) => void | Promise<void>;
    settingsPageOpen: boolean;
    settingsPagePickAction?: (id: string) => void | Promise<void>;
    settingsPageResetAction?: (id: string) => void | Promise<void>;
    settingsPageSectionAction?: (id: AgentConsoleSettingsSectionId, integrationTab?: AgentConsoleSettingsIntegrationTab) => void | Promise<void>;
    /** Web page: pick a `select` row choice without opening the terminal picker. */
    settingsPageValueAction?: (id: string, value: string) => void | Promise<void>;
    settingsPageQueryAction?: (query: string) => void | Promise<void>;
    settingsPageCloseAction?: () => void | Promise<void>;
    /** Web settings page: rebind (or unbind with `null`) one effective binding. */
    settingsPageKeybindAction?: (binding: AgentConsoleSettingsKeybinding, sequence: string | null) => void | Promise<void>;
    /** Web settings page: grant (`false`) or revoke (`true`) workspace trust from the permissions card. */
    settingsPageTrustAction?: (untrust?: boolean) => void | Promise<void>;
    /** Web settings page: activate, remove or inspect one installed plugin in place. */
    settingsPagePluginAction?: (plugin: AgentConsoleSettingsPlugin, action: AgentConsoleSettingsPluginAction) => Promise<{ id: string; lines: string[] } | null>;
    /** Expanded plugin detail on the integrations card (`null` when collapsed). */
    settingsPluginDetail: { id: string; lines: string[] } | null;
    /** Web settings page: read one skill's details for inline expansion. */
    settingsPageSkillInspectAction?: (skill: AgentConsoleSettingsSkill) => Promise<{ id: string; lines: string[] } | null>;
    /** Expanded skill detail on the integrations card (`null` when collapsed). */
    settingsSkillDetail: { id: string; lines: string[] } | null;
    /** Web settings page: grant trust for every declared lifecycle hook. */
    settingsPageHooksTrustAction?: () => Promise<void>;
    /** Web settings page: revoke trust for every declared lifecycle hook. */
    settingsPageHooksUntrustAction?: () => Promise<void>;
    /** Web settings page: apply one workspace/session approval-rule edit. */
    settingsPageApprovalRuleAction?: (input: AgentConsoleSettingsApprovalRuleAction) => Promise<void>;
    /** Ordered workspace/session approval rules shown by the permissions card. */
    settingsApprovalRulesView: AgentConsoleSettingsApprovalRulesView | null;
    /** Gateway-reported workspace trust (`null` unknown); TUI uses its resolver. */
    settingsWorkspaceTrusted: boolean | null;
    appRpc?: any; // gateway client; trust is read remotely only when present
    /** Web settings page: effective keybindings (keybinds section). */
    settingsKeybinds: AgentConsoleSettingsKeybinding[];
    settingsPlugins: AgentConsoleSettingsPlugin[];
    settingsSkills: AgentConsoleSettingsSkill[];
    settingsHooks: AgentConsoleSettingsHook[];
    settingsMcpServers: AgentConsoleSettingsMcpServer[];
    closeSettingsCenter(): void;
    syncDerivedInputFocus(): void;
}

export interface AgentConsoleSettingsCenterHost extends AgentConsoleSettingsHost {
    state: AgentConsoleSettingsCenterState;
    /** Effective keybindings for the web page (terminal uses `/keymap list`). */
    readSettingsKeybindings?(): Promise<AgentConsoleSettingsKeybinding[]>;
    /** Installed plugins / skills / hooks for the integrations section cards. */
    readSettingsPlugins?(): Promise<AgentConsoleSettingsPlugin[]>;
    readSettingsSkills?(): Promise<AgentConsoleSettingsSkill[]>;
    readSettingsHooks?(): Promise<AgentConsoleSettingsHook[]>;
    readSettingsMcpServers?(): Promise<AgentConsoleSettingsMcpServer[]>;
    /** Web page: rebind one effective keymap sequence (persists once). */
    bindSettingsKeybinding?(context: AgentConsoleKeymapContext, sequence: string, action: string, previousSequence?: string): Promise<boolean>;
    /** Web page: remove one effective keymap sequence. */
    unbindSettingsKeybinding?(context: AgentConsoleKeymapContext, sequence: string): Promise<boolean>;
    invokeTool?(name: string, input: any): Promise<any>;
}

function sectionLabel(host: AgentConsoleSettingsCenterHost, id: AgentConsoleSettingsSectionId): string {
    const section = AGENT_CONSOLE_SETTINGS_SECTIONS.find(item => item.id === id);
    return section
        ? settingsCenterLabel(host.translator, section.labelKey, section.labelFallback)
        : String(id);
}

/**
 * Async `select` rows (archetype profiles, sandbox mode, ...) resolve outside
 * the synchronous projection. Values are cached per host and invalidated when
 * the surface opens or a row is applied, so the page/section keeps rendering
 * synchronously while the row fills in once its promise settles.
 */
interface AgentConsoleSettingsAsyncCache {
    resolved: Map<string, any>;
    inFlight: Map<string, Promise<void>>;
    rebuildScheduled: boolean;
}

const settingsCenterAsyncCache = new WeakMap<object, AgentConsoleSettingsAsyncCache>();

function asyncCacheFor(host: object): AgentConsoleSettingsAsyncCache {
    let cache = settingsCenterAsyncCache.get(host);
    if (!cache) {
        cache = { resolved: new Map(), inFlight: new Map(), rebuildScheduled: false };
        settingsCenterAsyncCache.set(host, cache);
    }
    return cache;
}

/** Drop cached async values (surface opened, row applied, session switched). */
export function invalidateSettingsCenterAsyncRows(host: object): void {
    const cache = asyncCacheFor(host);
    cache.resolved.clear();
    cache.inFlight.clear();
}

/** Bind/unbind one effective key binding from the settings page. */
export async function applySettingsKeybinding(
    host: AgentConsoleSettingsCenterHost,
    binding: AgentConsoleSettingsKeybinding,
    sequence: string | null
): Promise<void> {
    if (!binding?.editable) {
        return;
    }
    const context = binding.context as AgentConsoleKeymapContext;
    try {
        if (sequence) {
            if (!host.bindSettingsKeybinding) return;
            if (!await host.bindSettingsKeybinding(context, sequence, binding.actionId, binding.key)) return;
        } else {
            if (!host.unbindSettingsKeybinding) return;
            if (!await host.unbindSettingsKeybinding(context, binding.key)) return;
        }
    } catch (error: any) {
        host.notify(error?.message || String(error));
        return;
    }
    await refreshSettingsKeybinds(host);
}

export async function refreshSettingsKeybinds(host: AgentConsoleSettingsCenterHost): Promise<void> {
    const state = host.state;
    if (!(state.settingsCenterOpen || state.settingsPageOpen)) return;
    state.settingsKeybinds = host.readSettingsKeybindings ? await host.readSettingsKeybindings().catch(() => []) : [];
}

function isThenable(value: any): value is Promise<any> { return !!value && typeof value.then === 'function'; }

function scheduleSettingsRowsRebuild(host: AgentConsoleSettingsCenterHost, cache: AgentConsoleSettingsAsyncCache): void {
    if (cache.rebuildScheduled) return;
    cache.rebuildScheduled = true;
    Promise.resolve().then(() => {
        cache.rebuildScheduled = false;
        if (!(host.state.settingsCenterOpen || host.state.settingsPageOpen)) return;
        buildAgentConsoleSettingsRows(host);
        host.state.syncDerivedInputFocus();
    });
}

function readAsyncRowValue<T>(
    host: AgentConsoleSettingsCenterHost,
    field: AgentConsoleSettingsField,
    kind: 'options' | 'readValue',
    read: () => T | Promise<T>
): T | undefined {
    const cache = asyncCacheFor(host);
    const key = `${kind}:${field.id}`;
    if (cache.resolved.has(key)) {
        return cache.resolved.get(key);
    }
    if (cache.inFlight.has(key)) {
        return undefined;
    }
    const raw = read();
    if (!isThenable(raw)) {
        cache.resolved.set(key, raw);
        return raw;
    }
    cache.inFlight.set(key, Promise.resolve(raw).then(
        value => {
            cache.resolved.set(key, value);
            cache.inFlight.delete(key);
            scheduleSettingsRowsRebuild(host, cache);
        },
        () => {
            cache.inFlight.delete(key);
        }
    ));
    return undefined;
}

/**
 * Rows for the current query/section. With a query the whole schema is
 * searched (command aliases included); otherwise only the active section is
 * listed. Selection is preserved by row id across refreshes.
 */
export function buildAgentConsoleSettingsRows(host: AgentConsoleSettingsCenterHost): AgentConsoleSettingsRow[] {
    const state = host.state;
    syncAgentConsoleSettingsDiagnostics(host);
    const query = String(state.settingsCenterQuery || '').trim().toLowerCase();
    const previous = state.settingsCenterRows?.[state.settingsCenterIndex]?.id;
    const fields = AGENT_CONSOLE_SETTINGS_FIELDS.filter(field => {
        if (!query) {
            return field.section === state.settingsCenterSection;
        }
        const label = settingsCenterLabel(host.translator, field.labelKey, field.labelFallback);
        const description = settingsCenterLabel(host.translator, field.descriptionKey, field.descriptionFallback);
        const haystack = [
            field.id,
            field.section,
            label,
            description,
            ...(field.aliases || [])
        ].join(' ').toLowerCase();
        return haystack.includes(query);
    });
    const rows = fields.map(field => ({
        id: field.id,
        section: field.section,
        label: settingsCenterRowLabel(host.translator, field.labelKey, field.labelFallback),
        value: field.value(host),
        description: [
            query ? sectionLabel(host, field.section) : '',
            settingsCenterLabel(host.translator, field.descriptionKey, field.descriptionFallback)
        ].filter(Boolean).join(' · '),
        scope: describeSettingsScope(host.translator, field.scope),
        effect: describeSettingsEffect(host.translator, field.effect),
        aliases: (field.aliases || []).join(' '),
        selected: false,
        kind: field.kind,
        checked: field.kind === 'toggle' ? field.read?.(host) === true : false,
        ...(field.kind === 'select'
            ? {
                options: readAsyncRowValue(host, field, 'options', () => field.options?.(host) || []) || [],
                currentValue: String(readAsyncRowValue(host, field, 'readValue', () => field.readValue?.(host) ?? '') ?? '')
            }
            : {}),
        canReset: typeof field.reset === 'function'
    }));
    const preserved = previous ? rows.findIndex(row => row.id === previous) : -1;
    const index = preserved >= 0 ? preserved : Math.max(0, Math.min(rows.length - 1, state.settingsCenterIndex || 0));
    state.settingsCenterIndex = index;
    rows.forEach((row, rowIndex) => { row.selected = rowIndex === index; });
    state.settingsCenterRows = rows;
    state.settingsCenterTitle = query
        ? settingsCenterLabel(host.translator, 'agent.menu.settings.searchTitle', 'Settings · search "{query}"', { query: state.settingsCenterQuery.trim() })
        : `${settingsCenterLabel(host.translator, 'agent.menu.settings.title', 'Settings')} · ${sectionLabel(host, state.settingsCenterSection)}`;
    state.settingsCenterMeta = query
        ? settingsCenterLabel(host.translator, 'agent.menu.settings.searchMeta', '{count} matching settings', { count: rows.length })
        : `${sectionLabel(host, state.settingsCenterSection)} · ${rows.length}`;
    state.settingsCenterHint = settingsCenterLabel(host.translator, 'agent.menu.settings.centerHint', 'up/down move  left/right section  enter apply  ctrl+r reset  type to search  esc close');
    return rows;
}

export function openAgentConsoleSettings(host: AgentConsoleSettingsCenterHost, query?: string, section?: AgentConsoleSettingsSectionId): void {
    const state = host.state;
    // The page and the overlay are two shells of the same schema; only one
    // can own the screen at a time.
    state.settingsPageOpen = false;
    state.settingsCenterOpen = true;
    state.settingsCenterQuery = String(query || '').trim();
    state.settingsCenterIndex = 0;
    state.settingsCenterSectionStart = -1;
    if (section) {
        state.settingsCenterSection = section;
    }
    state.settingsCenterPickAction = (id: string) => applySettingsCenterSelection(host, id);
    state.settingsCenterSectionPickAction = (id: AgentConsoleSettingsSectionId) => selectSettingsCenterSection(host, id);
    dismissBackgroundPanels(state as any);
    invalidateSettingsCenterAsyncRows(host);
    buildAgentConsoleSettingsRows(host);
    refreshSettingsOpenSection(host);
    state.syncDerivedInputFocus();
}

/**
 * Web settings page: same schema rows as the overlay, rendered as a popup
 * card instead of a composer-anchored dialog. The page stays open while
 * toggles apply so several settings can be changed in one visit.
 */
export function openAgentConsoleSettingsPage(host: AgentConsoleSettingsCenterHost, query?: string, section?: AgentConsoleSettingsSectionId): void {
    const state = host.state;
    state.settingsCenterOpen = false;
    state.settingsPageOpen = true;
    state.settingsCenterQuery = String(query || '').trim();
    state.settingsCenterIndex = 0;
    state.settingsCenterSectionStart = -1;
    if (section) {
        state.settingsCenterSection = section;
    }
    state.settingsPageIntegrationTab = 'all';
    state.settingsPagePickAction = (id: string) => applySettingsCenterRow(host, id, true);
    state.settingsPageResetAction = (id: string) => resetSettingsCenterRow(host, id);
    state.settingsPageSectionAction = (id: AgentConsoleSettingsSectionId, integrationTab?: AgentConsoleSettingsIntegrationTab) => {
        selectSettingsCenterSection(host, id);
        state.settingsPageIntegrationTab = normalizeAgentConsoleSettingsIntegrationTab(integrationTab);
        if (id === 'permissions') void refreshSettingsApprovalRules(host);
    };
    state.settingsPageValueAction = (id: string, value: string) => applySettingsCenterValue(host, id, value);
    state.settingsPageQueryAction = (query: string) => setSettingsCenterQuery(host, query);
    state.settingsPageCloseAction = () => closeAgentConsoleSettingsPage(host);
    state.settingsPageKeybindAction = (binding: AgentConsoleSettingsKeybinding, sequence: string | null) => applySettingsKeybinding(host, binding, sequence);
    state.settingsPageTrustAction = (untrust) => applyAgentConsoleWorkspaceTrust(host, () => buildAgentConsoleSettingsRows(host), untrust);
    state.settingsPagePluginAction = (plugin, action) => applyAgentConsoleSettingsPluginAction(host, plugin, action, () => refreshSettingsIntegrations(host));
    state.settingsPageSkillInspectAction = skill => readAgentConsoleSettingsSkillDetail(host, skill);
    installAgentConsoleSettingsCardActions(state, host);
    state.settingsPageApprovalRuleAction = input => applyAgentConsoleSettingsApprovalRule(host, input);
    void refreshSettingsApprovalRules(host);
    dismissBackgroundPanels(state as any);
    invalidateSettingsCenterAsyncRows(host);
    buildAgentConsoleSettingsRows(host);
    refreshSettingsOpenSection(host);
    void refreshAgentConsoleWorkspaceTrust(host, () => buildAgentConsoleSettingsRows(host));
    state.syncDerivedInputFocus();
}

export function closeAgentConsoleSettingsPage(host: AgentConsoleSettingsCenterHost): void {
    const state = host.state;
    state.settingsPageOpen = false;
    state.settingsPagePickAction = undefined;
    state.settingsPageResetAction = undefined;
    state.settingsPageSectionAction = undefined;
    state.settingsPageValueAction = undefined;
    state.settingsPageQueryAction = undefined;
    state.settingsPageCloseAction = undefined;
    state.settingsPageIntegrationTab = 'all';
    state.settingsPageKeybindAction = undefined;
    state.settingsPageTrustAction = undefined;
    state.settingsPagePluginAction = undefined;
    state.settingsPageSkillInspectAction = undefined;
    clearAgentConsoleSettingsCardActions(state);
    state.settingsPageApprovalRuleAction = undefined;
    state.settingsApprovalRulesView = null;
    state.settingsPluginDetail = null;
    state.settingsSkillDetail = null;
    state.settingsWorkspaceTrusted = null;
    state.syncDerivedInputFocus();
}

export function closeAgentConsoleSettings(host: AgentConsoleSettingsCenterHost): void {
    host.state.closeSettingsCenter();
}

export function moveSettingsCenterSelection(host: AgentConsoleSettingsCenterHost, delta: number): void {
    const state = host.state;
    const rows = state.settingsCenterRows || [];
    if (!rows.length) {
        return;
    }
    const index = (state.settingsCenterIndex + delta + rows.length) % rows.length;
    state.settingsCenterIndex = index;
    rows.forEach((row, rowIndex) => { row.selected = rowIndex === index; });
}

/** Jump directly to a section (section strip click). */
export function selectSettingsCenterSection(host: AgentConsoleSettingsCenterHost, id: AgentConsoleSettingsSectionId): void {
    const state = host.state;
    if (!AGENT_CONSOLE_SETTINGS_SECTIONS.some(section => section.id === id)) {
        return;
    }
    state.settingsCenterSection = id;
    state.settingsCenterQuery = '';
    state.settingsCenterIndex = 0;
    state.settingsCenterSectionStart = -1;
    if (state.settingsPageIntegrationTab !== undefined) state.settingsPageIntegrationTab = 'all';
    buildAgentConsoleSettingsRows(host);
    refreshSettingsSectionChange(host, id, () => buildAgentConsoleSettingsRows(host));
}

export function switchSettingsCenterSection(host: AgentConsoleSettingsCenterHost, delta: number): void {
    const state = host.state;
    const sections = AGENT_CONSOLE_SETTINGS_SECTIONS;
    const current = Math.max(0, sections.findIndex(section => section.id === state.settingsCenterSection));
    const next = sections[(current + delta + sections.length) % sections.length];
    state.settingsCenterSection = next.id;
    state.settingsCenterQuery = '';
    state.settingsCenterIndex = 0;
    state.settingsCenterSectionStart = -1;
    buildAgentConsoleSettingsRows(host);
}

export function setSettingsCenterQuery(host: AgentConsoleSettingsCenterHost, query: string): void {
    host.state.settingsCenterQuery = query;
    host.state.settingsCenterIndex = 0;
    buildAgentConsoleSettingsRows(host);
}

function fieldById(id: string): AgentConsoleSettingsField | undefined {
    return AGENT_CONSOLE_SETTINGS_FIELDS.find(field => field.id === id);
}

/** Rows that open another dialog/menu: close the page so overlays never stack. */
const AGENT_CONSOLE_SETTINGS_CLOSING_ROWS = new Set([
    'theme', 'language', 'transcriptWindow', 'pagerSize',
    'model', 'thinkingLevel', 'fast', 'status',
    'securityLevel', 'sandbox', 'approvals', 'permissionsInspect', 'workspaceTrust', 'approvalTimeout',
    'archetype', 'personality', 'delegation',
    'mcp', 'mcpToolActivate', 'plugins', 'skills', 'hooks',
    'keybindsOpen',
    'sessions', 'export', 'diagnostics', 'reload', 'debugConfig', 'restart'
]);

export async function applySettingsCenterSelection(host: AgentConsoleSettingsCenterHost, id?: string): Promise<void> {
    const state = host.state;
    const rowId = id || state.settingsCenterRows?.[state.settingsCenterIndex]?.id;
    await applySettingsCenterRow(host, rowId, false);
}

async function applySettingsCenterRow(
    host: AgentConsoleSettingsCenterHost,
    id?: string,
    keepPageOpen = false
): Promise<void> {
    const state = host.state;
    const field = id ? fieldById(id) : undefined;
    if (!field) {
        return;
    }
    if (AGENT_CONSOLE_SETTINGS_CLOSING_ROWS.has(field.id)) {
        // Rows that open their own picker must not sit behind a full page.
        if (keepPageOpen) {
            closeAgentConsoleSettingsPage(host);
        } else {
            closeAgentConsoleSettings(host);
        }
    }
    try {
        await field.apply(host);
    } catch (error: any) {
        host.notify(error?.message || String(error));
    }
    // Applying a row may change values other async rows read (sandbox mode,
    // active profile, ...), so refetch before rebuilding the list.
    invalidateSettingsCenterAsyncRows(host);
    void refreshSettingsKeybinds(host);
    if (state.settingsCenterSection === 'integrations') {
        void refreshSettingsIntegrations(host);
    }
    if (state.settingsCenterOpen || state.settingsPageOpen) {
        buildAgentConsoleSettingsRows(host);
        state.syncDerivedInputFocus();
    }
}

export async function resetSettingsCenterSelection(host: AgentConsoleSettingsCenterHost): Promise<void> {
    const state = host.state;
    const field = state.settingsCenterRows?.[state.settingsCenterIndex]
        ? fieldById(state.settingsCenterRows[state.settingsCenterIndex].id)
        : undefined;
    await resetSettingsCenterRow(host, field?.id);
}

async function resetSettingsCenterRow(host: AgentConsoleSettingsCenterHost, id?: string): Promise<void> {
    const state = host.state;
    const field = id ? fieldById(id) : undefined;
    if (!field?.reset) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.resetUnavailable', 'This setting has no default to restore.'));
        return;
    }
    try {
        await field.reset(host);
    } catch (error: any) {
        host.notify(error?.message || String(error));
    }
    invalidateSettingsCenterAsyncRows(host);
    void refreshSettingsKeybinds(host);
    if (state.settingsCenterSection === 'integrations') {
        void refreshSettingsIntegrations(host);
    }
    if (state.settingsCenterOpen || state.settingsPageOpen) {
        buildAgentConsoleSettingsRows(host);
        state.syncDerivedInputFocus();
    }
}

/**
 * Web settings page: apply one explicit choice of a `select` row.
 *
 * The terminal row keeps `apply` (Enter opens the existing picker), while the
 * page writes the picked option straight through the same schema field, so the
 * browser never stacks a terminal dialog on top of the routed page.
 */
async function applySettingsCenterValue(
    host: AgentConsoleSettingsCenterHost,
    id: string,
    value: string
): Promise<void> {
    const state = host.state;
    const field = id ? fieldById(id) : undefined;
    if (!field?.applyValue) {
        // Rows without an explicit choice (action rows) keep the button path.
        await applySettingsCenterRow(host, id, true);
        return;
    }
    try {
        await field.applyValue(host, String(value ?? ''));
    } catch (error: any) {
        host.notify(error?.message || String(error));
    }
    invalidateSettingsCenterAsyncRows(host);
    void refreshSettingsKeybinds(host);
    if (state.settingsCenterSection === 'integrations') {
        void refreshSettingsIntegrations(host);
    }
    if (state.settingsCenterOpen || state.settingsPageOpen) {
        buildAgentConsoleSettingsRows(host);
        state.syncDerivedInputFocus();
    }
}

/**
 * One decoded key while the center is open. Returns true when consumed so the
 * transcript/composer never sees settings navigation keys.
 */
export async function handleSettingsCenterKey(
    host: AgentConsoleSettingsCenterHost,
    key: string,
    text?: string
): Promise<boolean> {
    const state = host.state;
    if (!state.settingsCenterOpen) {
        return false;
    }
    switch (key) {
        case 'escape':
            if (state.settingsCenterQuery) {
                setSettingsCenterQuery(host, '');
            } else {
                closeAgentConsoleSettings(host);
            }
            return true;
        case 'up': moveSettingsCenterSelection(host, -1); return true;
        case 'down': moveSettingsCenterSelection(host, 1); return true;
        case 'left': switchSettingsCenterSection(host, -1); return true;
        case 'right': switchSettingsCenterSection(host, 1); return true;
        case 'tab': switchSettingsCenterSection(host, 1); return true;
        case 'focus-out': switchSettingsCenterSection(host, -1); return true;
        case 'return': await applySettingsCenterSelection(host); return true;
        case 'backspace':
            setSettingsCenterQuery(host, state.settingsCenterQuery.slice(0, -1));
            return true;
        default:
            break;
    }
    if (key === 'ctrl+r') {
        await resetSettingsCenterSelection(host);
        return true;
    }
    const printable = (text || '').replace(/[\u0000-\u001f\u007f]/g, '');
    if (printable) {
        setSettingsCenterQuery(host, `${state.settingsCenterQuery}${printable}`);
        return true;
    }
    return true;
}
