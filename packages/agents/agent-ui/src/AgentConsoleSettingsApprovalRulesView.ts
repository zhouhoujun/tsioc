import { APPROVAL_CATEGORY_DEFINITIONS, DEFAULT_APPROVAL_REQUIRED_RULES } from '@tsdi/agent';
import type { ApprovalRule } from '@tsdi/agent';
import { formatAgentUiNotice } from './agent-ui.i18n';
import {
    describeApprovalRule,
    readEffectiveApprovalRules,
    readSessionApprovalRules,
    saveApprovalRules,
    saveSessionApprovalRules,
    type ApprovalRuleCommandHost
} from './AgentConsoleApprovalRuleCommands';

/**
 * Web settings page approval-rule projection.
 *
 * The ordered rule list stays owned by the runtime (`DefaultApprovalStrategy`,
 * last match wins). This module only projects the workspace/session lists into
 * the page and applies one edit at a time through the same
 * `AgentConsoleApprovalRuleCommands` helpers the terminal panel uses, so the
 * browser never re-implements rule parsing or persistence.
 */

export const AGENT_CONSOLE_APPROVAL_RULE_ACTIONS = ['ask', 'allow', 'deny'] as const;
export type AgentConsoleApprovalRuleActionName = typeof AGENT_CONSOLE_APPROVAL_RULE_ACTIONS[number];

export const AGENT_CONSOLE_APPROVAL_RULE_CATEGORIES = ['sandbox', 'fs', 'network', 'mcp', 'skill'] as const;
export type AgentConsoleApprovalRuleCategory = typeof AGENT_CONSOLE_APPROVAL_RULE_CATEGORIES[number];

/** One page edit; `scope` selects the workspace policy or this tab's overrides. */
export interface AgentConsoleApprovalRuleInput {
    action: AgentConsoleApprovalRuleActionName;
    category: AgentConsoleApprovalRuleCategory;
    /** Optional tool-name/pattern filters within the category. */
    names?: string[];
    /** Optional input resource pattern(s) (path/command/url/cwd). */
    resource?: string | string[];
}

export type AgentConsoleSettingsApprovalRuleAction =
    | ({ scope: 'workspace'; op: 'add' } & AgentConsoleApprovalRuleInput)
    | { scope: 'workspace'; op: 'update'; index: number; action: AgentConsoleApprovalRuleActionName; category: AgentConsoleApprovalRuleCategory; names?: string[]; resource?: string | string[] }
    | { scope: 'workspace'; op: 'remove'; index: number }
    | { scope: 'workspace'; op: 'move'; index: number; delta: -1 | 1 }
    | { scope: 'workspace'; op: 'reset' }
    | ({ scope: 'session'; op: 'add' } & AgentConsoleApprovalRuleInput)
    | { scope: 'session'; op: 'update'; index: number; action: AgentConsoleApprovalRuleActionName; category: AgentConsoleApprovalRuleCategory; names?: string[]; resource?: string | string[] }
    | { scope: 'session'; op: 'remove'; index: number }
    | { scope: 'session'; op: 'clear' };

export interface AgentConsoleSettingsApprovalRulesView {
    workspace: ApprovalRule[];
    session: ApprovalRule[];
}

export interface AgentConsoleSettingsApprovalRuleRow {
    index: number;
    label: string;
    canMoveUp: boolean;
    canMoveDown: boolean;
}

export interface AgentConsoleSettingsApprovalRuleHost {
    translator?: ApprovalRuleCommandHost['translator'];
    /** Only the fields the page projection reads; the console state provides them. */
    state: {
        sessionId?: string;
        sessionApprovalRules?: Record<string, ApprovalRule[]>;
        settingsCenterOpen?: boolean;
        settingsPageOpen?: boolean;
        settingsApprovalRulesView?: AgentConsoleSettingsApprovalRulesView | null;
    };
    options: any;
    appRpc?: any;
    approvalManager?: any;
    resolvedApprovalManager?: any;
    persistSettings?(patch: Record<string, any>): Promise<void> | void;
    rpcRequestContext?(): any;
    notify(message: string): void;
}

/** Rows for one scope, keeping the ordered index the runtime uses. */
export function settingsApprovalRuleRows(rules: ApprovalRule[] | undefined): AgentConsoleSettingsApprovalRuleRow[] {
    const list = rules || [];
    return list.map((rule, index) => ({
        index,
        label: `${index + 1}. ${describeApprovalRule(rule)}`,
        canMoveUp: index > 0,
        canMoveDown: index < list.length - 1
    }));
}

/** Names covered by a category, used by the add-rule help text. */
export function settingsApprovalCategoryNames(category: AgentConsoleApprovalRuleCategory): string {
    const names = APPROVAL_CATEGORY_DEFINITIONS[category]?.names || [];
    if (!names.length) {
        return category;
    }
    const shown = names.slice(0, 3).join(', ');
    return names.length > 3 ? `${shown}…` : shown;
}

/** Reload the workspace + session lists while the settings surface is open. */
export async function refreshSettingsApprovalRules(host: AgentConsoleSettingsApprovalRuleHost): Promise<void> {
    const state = host.state;
    if (!(state.settingsCenterOpen || state.settingsPageOpen)) return;
    const workspace = readEffectiveApprovalRules(host.options);
    const session = await readSessionApprovalRules(host as ApprovalRuleCommandHost).catch(() => []);
    state.settingsApprovalRulesView = { workspace, session };
}

function isCategory(value: string): value is AgentConsoleApprovalRuleCategory {
    return (AGENT_CONSOLE_APPROVAL_RULE_CATEGORIES as readonly string[]).includes(value);
}

function isAction(value: string): value is AgentConsoleApprovalRuleActionName {
    return (AGENT_CONSOLE_APPROVAL_RULE_ACTIONS as readonly string[]).includes(value);
}

function buildApprovalRuleObject(input: {
    action: AgentConsoleApprovalRuleActionName;
    category: AgentConsoleApprovalRuleCategory;
    names?: string[];
    resource?: string | string[];
}): ApprovalRule {
    const names = Array.isArray(input.names)
        ? Array.from(new Set(input.names.map(name => String(name || '').trim()).filter(Boolean))).slice(0, 50)
        : [];
    const resource = Array.isArray(input.resource)
        ? Array.from(new Set(input.resource.map(item => String(item || '').trim()).filter(Boolean))).slice(0, 50)
        : (typeof input.resource === 'string' ? input.resource.trim() : '');
    return {
        category: input.category,
        action: input.action,
        ...(names.length ? { names } : {}),
        ...(resource && (!Array.isArray(resource) || resource.length) ? { resource } : {})
    };
}

/** Apply one page edit, persist it through the shared helpers, then reload. */
export async function applyAgentConsoleSettingsApprovalRule(
    host: AgentConsoleSettingsApprovalRuleHost,
    input: AgentConsoleSettingsApprovalRuleAction
): Promise<void> {
    try {
        if (input.op === 'reset' && input.scope === 'workspace') {
            await saveApprovalRules(host as ApprovalRuleCommandHost, [...DEFAULT_APPROVAL_REQUIRED_RULES]);
            host.notify(formatAgentUiNotice(host.translator, 'approvalRulesCommandReset'));
            await refreshSettingsApprovalRules(host);
            return;
        }
        if (input.op === 'clear' && input.scope === 'session') {
            await saveSessionApprovalRules(host as ApprovalRuleCommandHost, []);
            host.notify(formatAgentUiNotice(host.translator, 'approvalRulesSessionCleared'));
            await refreshSettingsApprovalRules(host);
            return;
        }
        if (input.op === 'add') {
            if (!isAction(input.action) || !isCategory(input.category)) {
                host.notify(formatAgentUiNotice(host.translator, 'approvalRulesCommandInvalid', {
                    reason: `${input.action} ${input.category}`
                }));
                return;
            }
            const rule = buildApprovalRuleObject(input);
            const rules = input.scope === 'workspace'
                ? [...readEffectiveApprovalRules(host.options), rule]
                : [...await readSessionApprovalRules(host as ApprovalRuleCommandHost), rule];
            if (input.scope === 'workspace') {
                await saveApprovalRules(host as ApprovalRuleCommandHost, rules);
            } else {
                await saveSessionApprovalRules(host as ApprovalRuleCommandHost, rules);
            }
            host.notify(formatAgentUiNotice(host.translator, 'approvalRulesCommandAdded', { rule: describeApprovalRule(rule) }));
            await refreshSettingsApprovalRules(host);
            return;
        }
        if (input.op === 'update') {
            if (!isAction(input.action) || !isCategory(input.category)) {
                host.notify(formatAgentUiNotice(host.translator, 'approvalRulesCommandInvalid', {
                    reason: `${input.action} ${input.category}`
                }));
                return;
            }
            const rules = input.scope === 'workspace'
                ? readEffectiveApprovalRules(host.options)
                : [...await readSessionApprovalRules(host as ApprovalRuleCommandHost)];
            if (input.index < 0 || input.index >= rules.length) {
                return;
            }
            const rule = buildApprovalRuleObject(input);
            rules[input.index] = rule;
            if (input.scope === 'workspace') {
                await saveApprovalRules(host as ApprovalRuleCommandHost, rules);
            } else {
                await saveSessionApprovalRules(host as ApprovalRuleCommandHost, rules);
            }
            host.notify(formatAgentUiNotice(host.translator, 'approvalRulesCommandUpdated', {
                index: input.index + 1,
                rule: describeApprovalRule(rule)
            }));
            await refreshSettingsApprovalRules(host);
            return;
        }
        if (input.op === 'move' && input.scope === 'workspace') {
            const rules = readEffectiveApprovalRules(host.options);
            const target = input.index + input.delta;
            if (input.index < 0 || input.index >= rules.length || target < 0 || target >= rules.length) {
                return;
            }
            const [moved] = rules.splice(input.index, 1);
            rules.splice(target, 0, moved);
            await saveApprovalRules(host as ApprovalRuleCommandHost, rules);
            host.notify(formatAgentUiNotice(host.translator, 'approvalRulesCommandMoved', {
                index: target + 1,
                rule: describeApprovalRule(moved)
            }));
            await refreshSettingsApprovalRules(host);
            return;
        }
        if (input.op === 'remove') {
            const rules = input.scope === 'workspace'
                ? readEffectiveApprovalRules(host.options)
                : [...await readSessionApprovalRules(host as ApprovalRuleCommandHost)];
            if (input.index < 0 || input.index >= rules.length) {
                return;
            }
            const [removed] = rules.splice(input.index, 1);
            if (input.scope === 'workspace') {
                await saveApprovalRules(host as ApprovalRuleCommandHost, rules);
            } else {
                await saveSessionApprovalRules(host as ApprovalRuleCommandHost, rules);
            }
            host.notify(formatAgentUiNotice(host.translator, 'approvalRulesCommandRemoved', {
                index: input.index + 1,
                rule: describeApprovalRule(removed)
            }));
            await refreshSettingsApprovalRules(host);
        }
    } catch (error: any) {
        host.notify(formatAgentUiNotice(host.translator, 'approvalRulesCommandInvalid', {
            reason: error?.message || String(error)
        }));
    }
}
