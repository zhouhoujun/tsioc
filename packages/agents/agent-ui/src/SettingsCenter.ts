import { dismissBackgroundPanels } from './DialogExclusivity';
import type { KeymapContext } from './Keymap';
import type { SettingsKeybinding } from './SettingsKeybinds';
import { applyWorkspaceTrust, refreshWorkspaceTrust } from './SettingsTrust';
import { applySettingsPluginAction, clearSettingsCardActions, installSettingsCardActions, readSettingsSkillDetail, refreshSettingsIntegrations, type SettingsPluginAction } from './SettingsIntegrationActions';
import { applySettingsApprovalRule, refreshSettingsApprovalRules, type SettingsApprovalRuleAction, type SettingsApprovalRulesView } from './SettingsApprovalRulesView';
import { syncSettingsDiagnostics } from './SettingsDiagnosticsView';
import { refreshSettingsOpenSection, refreshSettingsSectionChange } from './SettingsSectionRefresh';
import type { SettingsHook, SettingsMcpServer, SettingsPlugin, SettingsSkill } from './SettingsIntegrations';
import {
    AGENT_CONSOLE_SETTINGS_FIELDS,
    AGENT_CONSOLE_SETTINGS_SECTIONS,
    SettingsChoice,
    SettingsField,
    SettingsHost,
    SettingsSectionId,
    describeSettingsEffect,
    describeSettingsScope,
    settingsCenterLabel,
    settingsCenterRowLabel
} from './SettingsSchema';

/** One rendered row of the settings center (list item + badges). */
export interface SettingsRow {
    id: string;
    section: SettingsSectionId;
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
    options?: SettingsChoice[];
    /** Current choice of a `select` row (raw option value). */
    currentValue?: string;
    /** Toggle rows with a declared default expose a reset action. */
    canReset: boolean;
}

export interface SettingsCenterState {
    closeTextOverlay?(): void;
    settingsCenterOpen: boolean;
    settingsCenterSection: SettingsSectionId;
    settingsCenterQuery: string;
    settingsCenterIndex: number;
    /** First visible dialog section when paged; -1 follows the active section. */
    settingsCenterSectionStart: number;
    settingsCenterRows: SettingsRow[];
    settingsCenterTitle: string;
    settingsCenterMeta: string;
    settingsCenterHint: string;
    settingsCenterPickAction?: (id: string) => void | Promise<void>;
    settingsCenterSectionPickAction?: (id: SettingsSectionId) => void | Promise<void>;
    settingsPageOpen: boolean;
    settingsPagePickAction?: (id: string) => void | Promise<void>;
    settingsPageResetAction?: (id: string) => void | Promise<void>;
    settingsPageSectionAction?: (id: SettingsSectionId) => void | Promise<void>;
    /** Web page: pick a `select` row choice without opening the terminal picker. */
    settingsPageValueAction?: (id: string, value: string) => void | Promise<void>;
    settingsPageQueryAction?: (query: string) => void | Promise<void>;
    settingsPageCloseAction?: () => void | Promise<void>;
    /** Web settings page: rebind (or unbind with `null`) one effective binding. */
    settingsPageKeybindAction?: (binding: SettingsKeybinding, sequence: string | null) => void | Promise<void>;
    /** Web settings page: grant (`false`) or revoke (`true`) workspace trust from the permissions card. */
    settingsPageTrustAction?: (untrust?: boolean) => void | Promise<void>;
    /** Web settings page: activate, remove or inspect one installed plugin in place. */
    settingsPagePluginAction?: (plugin: SettingsPlugin, action: SettingsPluginAction) => Promise<{ id: string; lines: string[] } | null>;
    /** Expanded plugin detail on the integrations card (`null` when collapsed). */
    settingsPluginDetail: { id: string; lines: string[] } | null;
    /** Web settings page: read one skill's details for inline expansion. */
    settingsPageSkillInspectAction?: (skill: SettingsSkill) => Promise<{ id: string; lines: string[] } | null>;
    /** Expanded skill detail on the integrations card (`null` when collapsed). */
    settingsSkillDetail: { id: string; lines: string[] } | null;
    /** Web settings page: grant trust for every declared lifecycle hook. */
    settingsPageHooksTrustAction?: () => Promise<void>;
    /** Web settings page: revoke trust for every declared lifecycle hook. */
    settingsPageHooksUntrustAction?: () => Promise<void>;
    /** Web settings page: apply one workspace/session approval-rule edit. */
    settingsPageApprovalRuleAction?: (input: SettingsApprovalRuleAction) => Promise<void>;
    /** Ordered workspace/session approval rules shown by the permissions card. */
    settingsApprovalRulesView: SettingsApprovalRulesView | null;
    /** Gateway-reported workspace trust (`null` unknown); TUI uses its resolver. */
    settingsWorkspaceTrusted: boolean | null;
    appRpc?: any; // gateway client; trust is read remotely only when present
    /** Web settings page: effective keybindings (keybinds section). */
    settingsKeybinds: SettingsKeybinding[];
    settingsPlugins: SettingsPlugin[];
    settingsSkills: SettingsSkill[];
    settingsHooks: SettingsHook[];
    settingsMcpServers: SettingsMcpServer[];
    closeSettingsCenter(): void;
    syncDerivedInputFocus(): void;
}

export interface SettingsCenterHost extends SettingsHost {
    state: SettingsCenterState;
    /** Effective keybindings for the web page (terminal uses `/keymap list`). */
    readSettingsKeybindings?(): Promise<SettingsKeybinding[]>;
    /** Installed plugins / skills / hooks for the integrations section cards. */
    readSettingsPlugins?(): Promise<SettingsPlugin[]>;
    readSettingsSkills?(): Promise<SettingsSkill[]>;
    readSettingsHooks?(): Promise<SettingsHook[]>;
    readSettingsMcpServers?(): Promise<SettingsMcpServer[]>;
    /** Web page: rebind one effective keymap sequence (persists once). */
    bindSettingsKeybinding?(context: KeymapContext, sequence: string, action: string, previousSequence?: string): Promise<boolean>;
    /** Web page: remove one effective keymap sequence. */
    unbindSettingsKeybinding?(context: KeymapContext, sequence: string): Promise<boolean>;
    invokeTool?(name: string, input: any): Promise<any>;
}

function sectionLabel(host: SettingsCenterHost, id: SettingsSectionId): string {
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
interface SettingsAsyncCache {
    resolved: Map<string, any>;
    inFlight: Map<string, Promise<void>>;
    rebuildScheduled: boolean;
}

const settingsCenterAsyncCache = new WeakMap<object, SettingsAsyncCache>();

function asyncCacheFor(host: object): SettingsAsyncCache {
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
    host: SettingsCenterHost,
    binding: SettingsKeybinding,
    sequence: string | null
): Promise<void> {
    if (!binding?.editable) {
        return;
    }
    const context = binding.context as KeymapContext;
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

export async function refreshSettingsKeybinds(host: SettingsCenterHost): Promise<void> {
    const state = host.state;
    if (!(state.settingsCenterOpen || state.settingsPageOpen)) return;
    state.settingsKeybinds = host.readSettingsKeybindings ? await host.readSettingsKeybindings().catch(() => []) : [];
}

function isThenable(value: any): value is Promise<any> { return !!value && typeof value.then === 'function'; }

function scheduleSettingsRowsRebuild(host: SettingsCenterHost, cache: SettingsAsyncCache): void {
    if (cache.rebuildScheduled) return;
    cache.rebuildScheduled = true;
    Promise.resolve().then(() => {
        cache.rebuildScheduled = false;
        if (!(host.state.settingsCenterOpen || host.state.settingsPageOpen)) return;
        buildSettingsRows(host);
        host.state.syncDerivedInputFocus();
    });
}

function readAsyncRowValue<T>(
    host: SettingsCenterHost,
    field: SettingsField,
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
export function buildSettingsRows(host: SettingsCenterHost): SettingsRow[] {
    const state = host.state;
    syncSettingsDiagnostics(host);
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

export function openSettings(host: SettingsCenterHost, query?: string, section?: SettingsSectionId): void {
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
    state.settingsCenterSectionPickAction = (id: SettingsSectionId) => selectSettingsCenterSection(host, id);
    dismissBackgroundPanels(state as any);
    invalidateSettingsCenterAsyncRows(host);
    buildSettingsRows(host);
    refreshSettingsOpenSection(host);
    state.syncDerivedInputFocus();
}

/**
 * Web settings page: same schema rows as the overlay, rendered as a popup
 * card instead of a composer-anchored dialog. The page stays open while
 * toggles apply so several settings can be changed in one visit.
 */
export function openSettingsPage(host: SettingsCenterHost, query?: string, section?: SettingsSectionId): void {
    const state = host.state;
    state.settingsCenterOpen = false;
    state.settingsPageOpen = true;
    state.settingsCenterQuery = String(query || '').trim();
    state.settingsCenterIndex = 0;
    state.settingsCenterSectionStart = -1;
    if (section) {
        state.settingsCenterSection = section;
    }
    state.settingsPagePickAction = (id: string) => applySettingsCenterRow(host, id, true);
    state.settingsPageResetAction = (id: string) => resetSettingsCenterRow(host, id);
    state.settingsPageSectionAction = (id: SettingsSectionId) => {
        selectSettingsCenterSection(host, id);
        if (id === 'permissions') void refreshSettingsApprovalRules(host);
    };
    state.settingsPageValueAction = (id: string, value: string) => applySettingsCenterValue(host, id, value);
    state.settingsPageQueryAction = (query: string) => setSettingsCenterQuery(host, query);
    state.settingsPageCloseAction = () => closeSettingsPage(host);
    state.settingsPageKeybindAction = (binding: SettingsKeybinding, sequence: string | null) => applySettingsKeybinding(host, binding, sequence);
    state.settingsPageTrustAction = (untrust) => applyWorkspaceTrust(host, () => buildSettingsRows(host), untrust);
    state.settingsPagePluginAction = (plugin, action) => applySettingsPluginAction(host, plugin, action, () => refreshSettingsIntegrations(host));
    state.settingsPageSkillInspectAction = skill => readSettingsSkillDetail(host, skill);
    installSettingsCardActions(state, host);
    state.settingsPageApprovalRuleAction = input => applySettingsApprovalRule(host, input);
    void refreshSettingsApprovalRules(host);
    dismissBackgroundPanels(state as any);
    invalidateSettingsCenterAsyncRows(host);
    buildSettingsRows(host);
    refreshSettingsOpenSection(host);
    void refreshWorkspaceTrust(host, () => buildSettingsRows(host));
    state.syncDerivedInputFocus();
}

export function closeSettingsPage(host: SettingsCenterHost): void {
    const state = host.state;
    state.settingsPageOpen = false;
    state.settingsPagePickAction = undefined;
    state.settingsPageResetAction = undefined;
    state.settingsPageSectionAction = undefined;
    state.settingsPageValueAction = undefined;
    state.settingsPageQueryAction = undefined;
    state.settingsPageCloseAction = undefined;
    state.settingsPageKeybindAction = undefined;
    state.settingsPageTrustAction = undefined;
    state.settingsPagePluginAction = undefined;
    state.settingsPageSkillInspectAction = undefined;
    clearSettingsCardActions(state);
    state.settingsPageApprovalRuleAction = undefined;
    state.settingsApprovalRulesView = null;
    state.settingsPluginDetail = null;
    state.settingsSkillDetail = null;
    state.settingsWorkspaceTrusted = null;
    state.syncDerivedInputFocus();
}

export function closeSettings(host: SettingsCenterHost): void {
    host.state.closeSettingsCenter();
}

export function moveSettingsCenterSelection(host: SettingsCenterHost, delta: number): void {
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
export function selectSettingsCenterSection(host: SettingsCenterHost, id: SettingsSectionId): void {
    const state = host.state;
    if (!AGENT_CONSOLE_SETTINGS_SECTIONS.some(section => section.id === id)) {
        return;
    }
    state.settingsCenterSection = id;
    state.settingsCenterQuery = '';
    state.settingsCenterIndex = 0;
    state.settingsCenterSectionStart = -1;
    buildSettingsRows(host);
    refreshSettingsSectionChange(host, id, () => buildSettingsRows(host));
}

export function switchSettingsCenterSection(host: SettingsCenterHost, delta: number): void {
    const state = host.state;
    const sections = AGENT_CONSOLE_SETTINGS_SECTIONS;
    const current = Math.max(0, sections.findIndex(section => section.id === state.settingsCenterSection));
    const next = sections[(current + delta + sections.length) % sections.length];
    state.settingsCenterSection = next.id;
    state.settingsCenterQuery = '';
    state.settingsCenterIndex = 0;
    state.settingsCenterSectionStart = -1;
    buildSettingsRows(host);
}

export function setSettingsCenterQuery(host: SettingsCenterHost, query: string): void {
    host.state.settingsCenterQuery = query;
    host.state.settingsCenterIndex = 0;
    buildSettingsRows(host);
}

function fieldById(id: string): SettingsField | undefined {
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

export async function applySettingsCenterSelection(host: SettingsCenterHost, id?: string): Promise<void> {
    const state = host.state;
    const rowId = id || state.settingsCenterRows?.[state.settingsCenterIndex]?.id;
    await applySettingsCenterRow(host, rowId, false);
}

async function applySettingsCenterRow(
    host: SettingsCenterHost,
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
            closeSettingsPage(host);
        } else {
            closeSettings(host);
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
    if (state.settingsCenterOpen || state.settingsPageOpen) {
        buildSettingsRows(host);
        state.syncDerivedInputFocus();
    }
}

export async function resetSettingsCenterSelection(host: SettingsCenterHost): Promise<void> {
    const state = host.state;
    const field = state.settingsCenterRows?.[state.settingsCenterIndex]
        ? fieldById(state.settingsCenterRows[state.settingsCenterIndex].id)
        : undefined;
    await resetSettingsCenterRow(host, field?.id);
}

async function resetSettingsCenterRow(host: SettingsCenterHost, id?: string): Promise<void> {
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
    if (state.settingsCenterOpen || state.settingsPageOpen) {
        buildSettingsRows(host);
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
    host: SettingsCenterHost,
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
    if (state.settingsCenterOpen || state.settingsPageOpen) {
        buildSettingsRows(host);
        state.syncDerivedInputFocus();
    }
}

/**
 * One decoded key while the center is open. Returns true when consumed so the
 * transcript/composer never sees settings navigation keys.
 */
export async function handleSettingsCenterKey(
    host: SettingsCenterHost,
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
                closeSettings(host);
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
