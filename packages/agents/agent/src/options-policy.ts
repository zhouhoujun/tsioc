import type { AgentOptions, AgentSandboxOptions } from './options';
import { ApprovalRule } from './tools/ToolApprovalManager';
import { AgentRetryPolicy, DEFAULT_RETRY_POLICY } from './model/RetryPolicy';
import type { AgentDelegationMode } from './runtime/DelegationMode';

export interface AgentPolicyLimits {
    commandOutputHistoryCap?: number;
    commandOutputPageSize?: number;
    timelinePageSize?: number;
    backgroundTaskPageSize?: number;
    approvalTimeoutMs?: number;
    approvalMaxPending?: number;
    rpcTimeoutMs?: number;
}

export type AgentPolicySource = 'default' | 'workspace' | 'session' | 'request';
/** B2: verification-gate settings folded into the policy source chain (default < workspace < session < request). */
export interface AgentPolicyVerification {
    /** Tool names treated as write operations for the declared-vs-actual diff check (falls back to `AgentOptions.verificationWriteTools`, then the B2 defaults). */
    writeTools?: string[];
}
/** A5: approval-gate settings folded into the policy source chain (default < workspace < session < request). */
export interface AgentPolicyApproval {
    /** Tool names/patterns or category rules requiring approval (falls back to `AgentToolOptions.requireApproval`, then the schema default list). */
    requireApproval?: ApprovalRule[];
    /** Whether an injected ApprovalReviewer may resolve approval requests without a human (falls back to `AgentToolOptions.approvalAutoReview`, then false). */
    autoReview?: boolean;
    /** Opt-in shell scanner: read-only inspection commands (`git status`, `ls`, ...) skip approval; see `inspectShellCommand`. */
    readOnlyShell?: boolean;
    unattended?: 'deny' | 'allow' | import('./permissions/PermissionEngine').PermissionRule[];
}
/** A7: OS sandbox settings folded into the policy source chain (default < workspace < session < request). */
export interface AgentPolicySandbox {
    /** OS-level sandbox mode for process-executing tools (falls back to `AgentOptions.sandbox.mode`, then 'off'). */
    mode?: import('./harness/sandbox-exec').SandboxMode;
    /** A3: when `mode` is 'network-block', commands that reference one of these hostnames / URL prefixes run without network blocking (falls back to `AgentOptions.sandbox.networkAllowlist`, then none). */
    networkAllowlist?: string[];
    /** Proxy enforcement for sandboxed child processes (falls back to `AgentOptions.sandbox.proxy`, then none). */
    proxy?: AgentSandboxOptions['proxy'];
}
/** A8: render budgets folded into the policy source chain (default < workspace < session < request). */
export interface AgentPolicyRender {
    /** Auxiliary tool/event/file-change/system/error content preview lines, folded with tail preserved (falls back to the schema default, then 8). */
    auxiliaryPreviewLines?: number;
    /** Reasoning content preview lines, folded without tail (falls back to the schema default, then 4). */
    reasoningPreviewLines?: number;
    /** Trailing question lines kept visible when a question tail is present (falls back to the schema default, then 6). */
    questionTailVisibleLines?: number;
}

export interface AgentPolicyConfig {
    limits?: AgentPolicyLimits;
    permissions?: import('./permissions/PermissionEngine').PermissionRule[]; /** G: organization/global hard-deny rules (applied last; allow cannot override a matching deny). */ policies?: import('./permissions/PermissionEngine').PermissionRule[];
    /** P70: schema default session archetype used when a session has no explicit override (falls back to `AgentOptions.defaultArchetype`, then `'build'`). */
    defaultArchetype?: string;
    /** G29: schema default session delegation mode used when a session has no explicit override (falls back to `AgentOptions.delegationMode`, then `'explicit'`). */
    delegationMode?: AgentDelegationMode;
    /** B2: verification-gate settings (tool names treated as write operations). */
    verification?: AgentPolicyVerification;
    /** A5: approval-gate settings (required tool rules and automatic review flag). */
    approval?: AgentPolicyApproval;
    /** A6: model retry backoff policy (max retries and backoff delay; falls back to the schema defaults). */
    retry?: AgentRetryPolicy;
    /** A7: OS sandbox settings (mode, network allowlist, proxy; falls back to `AgentOptions.sandbox`, then 'off'). */
    sandbox?: AgentPolicySandbox;
    /** A8: render budgets (console collapse preview lines; falls back to the schema defaults). */
    render?: AgentPolicyRender;
    source?: AgentPolicySource;
}
/** P70/G29: a resolved policy value plus the policy layer that supplied it. */
export interface AgentPolicyResolution<T> {
    value: T;
    source: AgentPolicySource;
}

export function resolveAgentPolicy(...overrides: Array<AgentPolicyConfig | undefined>): AgentPolicyConfig {
    const limits = overrides.reduce<AgentPolicyLimits>((merged, item) => ({ ...merged, ...(item?.limits ?? {}) }), {});
    const defaultArchetype = overrides.map(item => item?.defaultArchetype).filter(Boolean).pop();
    const delegationMode = overrides.map(item => item?.delegationMode).filter(Boolean).pop();
    const verificationWriteTools = overrides
        .map(item => item?.verification?.writeTools)
        .filter((tools): tools is string[] => !!tools && tools.length > 0)
        .pop();
    const permissions = overrides.map(item => item?.permissions).filter((rules): rules is NonNullable<AgentPolicyConfig['permissions']> => !!rules && rules.length > 0).pop();
    const approvalRequireApproval = overrides
        .map(item => item?.approval?.requireApproval)
        .filter((rules): rules is ApprovalRule[] => !!rules && rules.length > 0)
        .pop();
    const approvalAutoReview = overrides
        .map(item => item?.approval?.autoReview)
        .filter((value): value is boolean => typeof value === 'boolean')
        .pop();
    const approvalReadOnlyShell = overrides
        .map(item => item?.approval?.readOnlyShell)
        .filter((value): value is boolean => typeof value === 'boolean')
        .pop();
    const approvalUnattended = overrides.map(item => item?.approval?.unattended)
        .filter((value): value is 'deny' | 'allow' | import('./permissions/PermissionEngine').PermissionRule[] => value === 'deny' || value === 'allow' || Array.isArray(value)).pop();
    const retryMaxRetries = overrides
        .map(item => item?.retry?.maxRetries)
        .filter((value): value is number => typeof value === 'number')
        .pop();
    const retryBaseDelayMs = overrides
        .map(item => item?.retry?.baseDelayMs)
        .filter((value): value is number => typeof value === 'number')
        .pop();
    const retryMaxDelayMs = overrides
        .map(item => item?.retry?.maxDelayMs)
        .filter((value): value is number => typeof value === 'number')
        .pop();
    const retryJitterMs = overrides
        .map(item => item?.retry?.jitterMs)
        .filter((value): value is number => typeof value === 'number')
        .pop();
    const sandboxMode = overrides.map(item => item?.sandbox?.mode).filter(Boolean).pop();
    const sandboxNetworkAllowlist = overrides
        .map(item => item?.sandbox?.networkAllowlist)
        .filter((list): list is string[] => !!list && list.length > 0)
        .pop();
    const sandboxProxy = overrides
        .map(item => item?.sandbox?.proxy)
        .filter((proxy): proxy is NonNullable<AgentSandboxOptions['proxy']> => !!proxy && Object.keys(proxy).length > 0)
        .pop();
    const renderAuxiliaryPreviewLines = overrides
        .map(item => item?.render?.auxiliaryPreviewLines)
        .filter((value): value is number => typeof value === 'number')
        .pop();
    const renderReasoningPreviewLines = overrides
        .map(item => item?.render?.reasoningPreviewLines)
        .filter((value): value is number => typeof value === 'number')
        .pop();
    const renderQuestionTailVisibleLines = overrides
        .map(item => item?.render?.questionTailVisibleLines)
        .filter((value): value is number => typeof value === 'number')
        .pop();
    const source = overrides.map(item => item?.source).filter(Boolean).pop() as AgentPolicySource | undefined;
    return {
        limits,
        ...(permissions ? { permissions: permissions.slice() } : {}),
        ...(defaultArchetype ? { defaultArchetype } : {}),
        ...(delegationMode ? { delegationMode } : {}),
        ...(verificationWriteTools ? { verification: { writeTools: verificationWriteTools.slice() } } : {}),
        ...(approvalRequireApproval || approvalAutoReview !== undefined || approvalReadOnlyShell !== undefined || approvalUnattended
            ? {
                approval: {
                    ...(approvalRequireApproval ? { requireApproval: approvalRequireApproval.slice() } : {}),
                    ...(approvalAutoReview !== undefined ? { autoReview: approvalAutoReview } : {}),
                    ...(approvalReadOnlyShell !== undefined ? { readOnlyShell: approvalReadOnlyShell } : {}),
                    ...(approvalUnattended ? { unattended: approvalUnattended } : {})
                }
            }
            : {}),
        ...(retryMaxRetries !== undefined || retryBaseDelayMs !== undefined || retryMaxDelayMs !== undefined || retryJitterMs !== undefined
            ? {
                retry: {
                    ...(retryMaxRetries !== undefined ? { maxRetries: retryMaxRetries } : {}),
                    ...(retryBaseDelayMs !== undefined ? { baseDelayMs: retryBaseDelayMs } : {}),
                    ...(retryMaxDelayMs !== undefined ? { maxDelayMs: retryMaxDelayMs } : {}),
                    ...(retryJitterMs !== undefined ? { jitterMs: retryJitterMs } : {})
                }
            }
            : {}),
        ...(sandboxMode || sandboxNetworkAllowlist || sandboxProxy
            ? {
                sandbox: {
                    ...(sandboxMode ? { mode: sandboxMode } : {}),
                    ...(sandboxNetworkAllowlist ? { networkAllowlist: sandboxNetworkAllowlist.slice() } : {}),
                    ...(sandboxProxy ? { proxy: { ...sandboxProxy } } : {})
                }
            }
            : {}),
        ...(renderAuxiliaryPreviewLines !== undefined || renderReasoningPreviewLines !== undefined || renderQuestionTailVisibleLines !== undefined
            ? {
                render: {
                    ...(renderAuxiliaryPreviewLines !== undefined ? { auxiliaryPreviewLines: renderAuxiliaryPreviewLines } : {}),
                    ...(renderReasoningPreviewLines !== undefined ? { reasoningPreviewLines: renderReasoningPreviewLines } : {}),
                    ...(renderQuestionTailVisibleLines !== undefined ? { questionTailVisibleLines: renderQuestionTailVisibleLines } : {})
                }
            }
            : {}),
        ...(source ? { source } : {})
    };
}

/** A6: resolved model retry policy merged over the schema defaults, with its winning policy layer. */
export function resolveAgentRetryPolicy(options: Pick<AgentOptions, 'policy'>): AgentPolicyResolution<Required<AgentRetryPolicy>> {
    const retry = options.policy?.retry;
    if (!retry) {
        return { value: { ...DEFAULT_RETRY_POLICY }, source: 'default' };
    }
    return {
        value: {
            maxRetries: retry.maxRetries ?? DEFAULT_RETRY_POLICY.maxRetries,
            baseDelayMs: retry.baseDelayMs ?? DEFAULT_RETRY_POLICY.baseDelayMs,
            maxDelayMs: retry.maxDelayMs ?? DEFAULT_RETRY_POLICY.maxDelayMs,
            jitterMs: retry.jitterMs ?? DEFAULT_RETRY_POLICY.jitterMs
        },
        source: options.policy?.source ?? 'workspace'
    };
}

/** A7: schema-default OS sandbox settings (surfaced as the policy fallback; source of truth for the executor's default effective mode). */
export const DEFAULT_SANDBOX_POLICY: AgentSandboxOptions = {
    mode: 'workspace'
};

/** A7: resolved OS sandbox policy with observable source; policy `sandbox` wins over the legacy `AgentOptions.sandbox`, then `DEFAULT_SANDBOX_POLICY`. A legacy sandbox identical to the schema default is reported as 'default'. */
export function resolveAgentSandboxPolicy(options?: Pick<AgentOptions, 'policy' | 'sandbox'> | undefined): AgentPolicyResolution<AgentSandboxOptions> {
    const opts = options ?? {};
    const policySandbox = opts.policy?.sandbox;
    const hasPolicy = !!policySandbox?.mode
        || (policySandbox?.networkAllowlist?.length ?? 0) > 0
        || (policySandbox?.proxy ? Object.keys(policySandbox.proxy).length > 0 : false);
    if (hasPolicy) {
        return {
            value: {
                mode: policySandbox?.mode ?? opts.sandbox?.mode ?? DEFAULT_SANDBOX_POLICY.mode,
                ...(policySandbox?.networkAllowlist?.length
                    ? { networkAllowlist: policySandbox.networkAllowlist.slice() }
                    : opts.sandbox?.networkAllowlist?.length
                    ? { networkAllowlist: opts.sandbox.networkAllowlist.slice() }
                    : {}),
                ...(policySandbox?.proxy && Object.keys(policySandbox.proxy).length > 0
                    ? { proxy: { ...policySandbox.proxy } }
                    : opts.sandbox?.proxy
                    ? { proxy: { ...opts.sandbox.proxy } }
                    : {})
            },
            source: opts.policy?.source ?? 'workspace'
        };
    }
    const legacySandbox = opts.sandbox;
    if (legacySandbox && (
        legacySandbox.mode
        || (legacySandbox.networkAllowlist?.length ?? 0) > 0
        || (legacySandbox.proxy ? Object.keys(legacySandbox.proxy).length > 0 : false)
    )) {
        return {
            value: {
                mode: legacySandbox.mode ?? DEFAULT_SANDBOX_POLICY.mode,
                ...(legacySandbox.networkAllowlist?.length ? { networkAllowlist: legacySandbox.networkAllowlist.slice() } : {}),
                ...(legacySandbox.proxy ? { proxy: { ...legacySandbox.proxy } } : {})
            },
            source: (legacySandbox.mode ?? DEFAULT_SANDBOX_POLICY.mode) === DEFAULT_SANDBOX_POLICY.mode
                && !legacySandbox.networkAllowlist?.length
                && !(legacySandbox.proxy && Object.keys(legacySandbox.proxy).length > 0)
                ? 'default'
                : 'workspace'
        };
    }
    return { value: { ...DEFAULT_SANDBOX_POLICY }, source: 'default' };
}

/** A8: schema-default render budgets (surfaced as the policy fallback; exactly the v19-C1 console collapse budgets). */
export const DEFAULT_RENDER_POLICY: Required<AgentPolicyRender> = {
    auxiliaryPreviewLines: 8,
    reasoningPreviewLines: 4,
    questionTailVisibleLines: 6
};

/** A8: resolved render budgets with observable source; policy `render` wins over the schema defaults. */
export function resolveAgentRenderPolicy(options: Pick<AgentOptions, 'policy'>): AgentPolicyResolution<Required<AgentPolicyRender>> {
    const render = options.policy?.render;
    if (!render) {
        return { value: { ...DEFAULT_RENDER_POLICY }, source: 'default' };
    }
    return {
        value: {
            auxiliaryPreviewLines: render.auxiliaryPreviewLines ?? DEFAULT_RENDER_POLICY.auxiliaryPreviewLines,
            reasoningPreviewLines: render.reasoningPreviewLines ?? DEFAULT_RENDER_POLICY.reasoningPreviewLines,
            questionTailVisibleLines: render.questionTailVisibleLines ?? DEFAULT_RENDER_POLICY.questionTailVisibleLines
        },
        source: options.policy?.source ?? 'workspace'
    };
}

