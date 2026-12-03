import { Attribute, Component } from '@tsdi/components';
import { formatCompactNumber } from '@tsdi/core';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { basenameAgentPath } from '@tsdi/agent';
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
    template: `
    <div class="console-panel console-composer-meta" data-tone="{{metaTone}}" v-if="visible">
        <span class="composer-meta-model" [attr.title]="modelTitle">{{modelLabel}}</span>
        <span class="composer-meta-sep" v-if="modelLabel && tokensLabel">·</span>
        <span class="composer-meta-tokens" v-if="tokensLabel">{{tokensLabel}}</span>
        <span class="composer-meta-context" v-if="contextLabel">· {{contextLabel}}</span>
        <span class="composer-meta-spacer"></span>
        <span class="composer-meta-notice" v-if="noticeLabel">{{noticeLabel}}</span>
        <span class="composer-meta-workspace" [attr.title]="workspaceTitle">{{workspaceLabel}}</span>
    </div>
    `
})
export class AgentConsoleComposerMetaComponent {
    @Attribute() state?: AgentConsoleSessionState;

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
