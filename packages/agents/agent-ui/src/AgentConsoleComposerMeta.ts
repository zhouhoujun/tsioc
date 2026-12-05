import { Attribute, Component } from '@tsdi/components';
import { formatCompactNumber } from '@tsdi/core';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { basenameAgentPath } from '@tsdi/agent';
import { ProgressCircleComponent } from '@tsdi/components/common/progress-circle';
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
    template: `
    <div class="console-panel console-composer-meta" data-tone="{{metaTone}}" v-if="visible">
        <span class="composer-meta-model" [attr.title]="modelTitle" style="{{headerModeEnabled ? 'display:inline' : ''}}">{{modelLabel}}</span>
        <span class="composer-meta-status" v-if="statusLabel" style="{{headerModeEnabled ? 'display:inline' : ''}}">{{statusLabel}}</span>
        <span class="composer-meta-sep" v-if="modelLabel && tokensLabel" style="{{headerModeEnabled ? 'display:inline' : ''}}">·</span>
        <span class="composer-meta-tokens" v-if="tokensLabel" style="{{headerModeEnabled ? 'display:inline' : ''}}">{{tokensLabel}}</span>
        <span class="composer-meta-window" v-if="contextWindowLabel" title="{{contextWindowTitle}}" style="display:inline-flex;align-items:center;gap:4px">
            <ui-progress-circle appearance="indicator" showValue="false" :value="contextPercent" :max="100" :size="16" :strokeWidth="2" :tone="contextTone" :ariaLabel="contextWindowTitle"></ui-progress-circle>
            <span class="composer-meta-window-label">{{contextWindowLabel}}</span>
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
        return String(this.state?.contextPreparationSummary || '').trim();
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
