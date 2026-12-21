import { Attribute, Component } from '@tsdi/components';
import { formatCompactNumber } from '@tsdi/core';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { basenameAgentPath } from '@tsdi/agent';
import { ProgressCircleComponent } from '@tsdi/components/ui/progress-circle';
import { formatAgentUiLabel } from './agent-ui.i18n';
import type { AgentConsoleSessionState } from './AgentConsoleSessionState';

/**
 * Web composer meta.
 *
 * The browser renders a compact model / tokens / workspace strip under the
 * composer instead of the terminal statusline. Terminal hosts never set
 * `webHost`, so this component is not instantiated there.
 */
@Component({
    selector: 'agent-console-composer-meta',
    imports: [ProgressCircleComponent],
    styles: [`
/* Session usage popover (opencode context indicator parity): tokens, cost,
   context share, then jump to the Context workbench. */
.composer-meta-usage {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 6px;
}
.composer-meta-usage .composer-meta-tokens,
.composer-meta-usage .composer-meta-window {
    appearance: none;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    line-height: inherit;
    cursor: pointer;
    transition: color 120ms var(--agent-web-ease);
}
.composer-meta-usage .composer-meta-tokens {
    display: inline;
}
.composer-meta-usage .composer-meta-window {
    display: inline-flex;
    align-items: center;
    gap: 4px;
}
.agent-web-header-meta .composer-meta-usage {
    gap: 8px;
}
.composer-meta-usage .composer-meta-tokens:hover,
.composer-meta-usage .composer-meta-window:hover {
    color: var(--agent-web-strong);
}
.composer-meta-usage .composer-meta-tokens:focus-visible,
.composer-meta-usage .composer-meta-window:focus-visible,
.composer-meta-usage .composer-meta-usage-view:focus-visible {
    outline: 2px solid var(--agent-web-focus);
    outline-offset: 2px;
}
.composer-meta-usage-backdrop {
    position: fixed;
    inset: 0;
    z-index: 80;
}
.composer-meta-usage-menu {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    z-index: 81;
    display: flex;
    flex-direction: column;
    gap: 1px;
    box-sizing: border-box;
    width: 220px;
    max-width: calc(100vw - 24px);
    padding: 6px;
    border: 1px solid var(--agent-web-border);
    border-radius: 10px;
    background: var(--agent-web-panel-raised);
    box-shadow: var(--agent-web-shadow-pop);
    color: var(--agent-web-text);
    font-family: var(--agent-web-sans);
    font-size: 12.5px;
    line-height: 1.4;
    white-space: normal;
    text-align: left;
}
.composer-meta-usage-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 28px;
    padding: 0 8px;
}
.composer-meta-usage-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--agent-web-muted);
}
.composer-meta-usage-value {
    color: var(--agent-web-strong);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}
.composer-meta-usage-divider {
    height: 1px;
    margin: 4px 6px;
    background: var(--agent-web-border);
    opacity: 0.7;
}
.composer-meta-usage-view {
    appearance: none;
    display: flex;
    align-items: center;
    width: 100%;
    min-height: 28px;
    padding: 0 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--agent-web-text);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background-color 120ms var(--agent-web-ease), color 120ms var(--agent-web-ease);
}
.composer-meta-usage-view:hover {
    background: var(--agent-web-hover);
    color: var(--agent-web-strong);
}


`],
    template: `
    <div class="console-panel console-composer-meta" data-tone="{{metaTone}}" v-if="visible">
        <span class="composer-meta-model" [attr.title]="modelTitle" style="{{headerModeEnabled ? 'display:inline' : ''}}">{{modelLabel}}</span>
        <span class="composer-meta-status" v-if="statusLabel" style="{{headerModeEnabled ? 'display:inline' : ''}}">{{statusLabel}}</span>
        <span class="composer-meta-sep" v-if="modelLabel && tokensLabel" style="{{headerModeEnabled ? 'display:inline' : ''}}">·</span>
        <span class="composer-meta-usage">
            <button type="button" class="composer-meta-tokens" v-if="tokensLabel" title="{{usageMenuLabel}}"
                aria-haspopup="dialog" [attr.aria-expanded]="usageMenuOpen ? 'true' : 'false'"
                style="{{headerModeEnabled ? 'display:inline' : ''}}" @click="toggleUsageMenu">{{tokensLabel}}</button>
            <button type="button" class="composer-meta-window" v-if="contextWindowLabel" title="{{contextWindowTitle}}"
                aria-haspopup="dialog" [attr.aria-expanded]="usageMenuOpen ? 'true' : 'false'"
                style="display:inline-flex;align-items:center;gap:4px" @click="toggleUsageMenu">
                <ui-progress-circle appearance="indicator" showValue="false" :value="contextPercent" :max="100" :size="16" :strokeWidth="2" :tone="contextTone" :ariaLabel="contextWindowTitle"></ui-progress-circle>
                <span class="composer-meta-window-label">{{contextWindowLabel}}</span>
            </button>
            <span class="composer-meta-usage-backdrop" v-if="usageMenuOpen" @click="closeUsageMenu"></span>
            <div class="composer-meta-usage-menu" v-if="usageMenuOpen" role="dialog" aria-label="{{usageMenuLabel}}">
                <div class="composer-meta-usage-row">
                    <span class="composer-meta-usage-name">{{usageTokensLabel}}</span>
                    <span class="composer-meta-usage-value composer-meta-usage-tokens">{{usageTokensValue}}</span>
                </div>
                <div class="composer-meta-usage-row">
                    <span class="composer-meta-usage-name">{{usageCostLabel}}</span>
                    <span class="composer-meta-usage-value composer-meta-usage-cost">{{usageCostValue}}</span>
                </div>
                <div class="composer-meta-usage-row">
                    <span class="composer-meta-usage-name">{{usageContextLabel}}</span>
                    <span class="composer-meta-usage-value composer-meta-usage-context">{{usagePercentValue}}</span>
                </div>
                <div class="composer-meta-usage-divider" role="separator"></div>
                <button type="button" class="composer-meta-usage-view" @click="openContextUsage">{{usageViewLabel}}</button>
            </div>
        </span>
        <span class="composer-meta-context" v-if="contextLabel" style="{{headerModeEnabled ? 'display:inline' : ''}}">· {{contextLabel}}</span>
        <span class="composer-meta-spacer"></span>
        <span class="composer-meta-notice" v-if="noticeLabel">{{noticeLabel}}</span>
        <span class="composer-meta-workspace" [attr.title]="workspaceTitle">{{workspaceLabel}}</span>
    </div>
    `
})
export class AgentConsoleComposerMetaComponent {
    @Attribute() state?: AgentConsoleSessionState;
    /** Header instance: keep model/tokens visible even inside the console shell. */
    @Attribute() headerMode = false;

    usageMenuOpen = false;

    get headerModeEnabled(): boolean {
        return this.headerMode === true || String(this.headerMode) === 'true';
    }

    constructor(@Optional() private translator?: TranslatorService) {
    }

    get visible(): boolean {
        return !!(this.modelLabel || this.tokensLabel || this.noticeLabel);
    }

    get modelLabel(): string {
        if (!this.state?.model) {
            return '';
        }
        return this.state?.provider ? `${this.state?.provider}/${this.state?.model}` : this.state?.model;
    }

    get modelTitle(): string {
        return this.state?.modelProfile ? `${this.modelLabel} (${this.state?.modelProfile})` : this.modelLabel;
    }

    get tokensLabel(): string {
        const total = Number(this.state?.tokenUsage?.totalTokens || 0);
        if (total <= 0) {
            return '';
        }
        const count = formatCompactNumber(total);
        return formatAgentUiLabel(this.translator, 'agent.dashboard.tokens', `${count} tokens`, { count });
    }

    get contextLabel(): string {
        return String(this.state?.contextPreparationRail || '').trim();
    }

    get contextWindow(): number {
        const window = Number(this.state?.modelContextWindow || 0);
        return Number.isFinite(window) && window > 0 ? window : 0;
    }

    get contextTokens(): number {
        const turn = Number(this.state?.turnTokenUsage?.promptTokens || 0);
        const prompt = turn > 0 ? turn : Number(this.state?.tokenUsage?.promptTokens || 0);
        return Number.isFinite(prompt) && prompt > 0 ? prompt : 0;
    }

    get contextPercent(): number {
        if (!this.contextWindow || !this.contextTokens) {
            return -1;
        }
        return Math.min(100, Math.round(this.contextTokens / this.contextWindow * 1000) / 10);
    }

    get contextTone(): string {
        const percent = this.contextPercent;
        return percent >= 90 ? 'danger' : percent >= 75 ? 'warning' : 'accent';
    }

    get contextWindowLabel(): string {
        const percent = this.contextPercent;
        return percent < 0 ? '' : `${percent.toFixed(1).replace(/\.0$/, '')}%`;
    }

    get contextWindowTitle(): string {
        const used = formatCompactNumber(this.contextTokens);
        const window = formatCompactNumber(this.contextWindow);
        return formatAgentUiLabel(this.translator, 'agent.dashboard.contextWindow', `${used} / ${window} tokens`, { used, window });
    }

    get usageMenuLabel(): string {
        return formatAgentUiLabel(this.translator, 'agent.web.usageMenuLabel', 'Session usage');
    }

    get usageTokensLabel(): string {
        return formatAgentUiLabel(this.translator, 'agent.web.usageMenuTokens', 'Tokens');
    }

    get usageCostLabel(): string {
        return formatAgentUiLabel(this.translator, 'agent.web.usageMenuCost', 'Cost');
    }

    get usageContextLabel(): string {
        return formatAgentUiLabel(this.translator, 'agent.web.usageMenuContext', 'Context used');
    }

    get usageViewLabel(): string {
        return formatAgentUiLabel(this.translator, 'agent.web.usageMenuView', 'View context usage');
    }

    private get numberLocale(): string {
        const locale = String(this.translator?.currentLocale || '').trim();
        return locale || 'en';
    }

    private formatNumber(value: number): string {
        try {
            return new Intl.NumberFormat(this.numberLocale).format(value);
        } catch {
            return String(value);
        }
    }

    private get usageCostTotal(): number | null {
        const messages = Array.isArray(this.state?.messages) ? this.state!.messages : [];
        let total = 0;
        let seen = false;
        for (const message of messages) {
            const metadata = (message as any)?.metadata;
            const usage = metadata?.usage;
            const providerUsage = metadata?.providerUsage;
            const candidates = [usage?.cost, providerUsage?.cost, metadata?.cost];
            const cost = candidates.find(value => typeof value === 'number' && Number.isFinite(value)) as number | undefined;
            if (cost != null) {
                seen = true;
                total += cost;
            }
        }
        return seen ? total : null;
    }

    get usageTokensValue(): string {
        const total = Number(this.state?.tokenUsage?.totalTokens || 0);
        return Number.isFinite(total) && total > 0 ? this.formatNumber(total) : '—';
    }

    get usageCostValue(): string {
        const cost = this.usageCostTotal;
        if (cost == null) {
            return '—';
        }
        try {
            return new Intl.NumberFormat(this.numberLocale, { style: 'currency', currency: 'USD' }).format(cost);
        } catch {
            return `$${cost.toFixed(2)}`;
        }
    }

    get usagePercentValue(): string {
        const percent = this.contextPercent;
        return percent < 0 ? '—' : `${Math.round(percent)}%`;
    }

    toggleUsageMenu(): void {
        this.usageMenuOpen = !this.usageMenuOpen;
    }

    closeUsageMenu(): void {
        if (this.usageMenuOpen) {
            this.usageMenuOpen = false;
        }
    }

    openContextUsage(): void {
        this.usageMenuOpen = false;
        const action = this.state?.openContextWorkbenchAction;
        if (typeof action === 'function') {
            void Promise.resolve(action()).catch(() => undefined);
        }
    }

    /** Compact execution state for the unified web header. */
    get statusLabel(): string {
        if (this.state?.lastError) {
            return formatAgentUiLabel(this.translator, 'agent.web.statusError', 'error');
        }
        const status = this.state?.status;
        return status === 'running' || status === 'reasoning'
            ? formatAgentUiLabel(this.translator, 'agent.turn.working', 'Working')
            : '';
    }

    get noticeLabel(): string {
        const pending = this.state?.pendingApprovals?.length || 0;
        if (pending) {
            return formatAgentUiLabel(this.translator, 'agent.dashboard.approvals', `${pending} approvals`, { count: pending });
        }
        return String(this.state?.notice || '').trim();
    }

    get workspaceLabel(): string {
        return this.state?.workspace ? basenameAgentPath(this.state?.workspace) : '';
    }

    get workspaceTitle(): string {
        return this.state?.workspace || '';
    }

    get metaTone(): string {
        if (this.state?.lastError) return 'error';
        if (this.noticeLabel) return 'notice';
        return this.state?.status === 'running' || this.state?.status === 'reasoning' ? 'busy' : 'idle';
    }
}
