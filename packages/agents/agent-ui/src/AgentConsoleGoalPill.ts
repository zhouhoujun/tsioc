import { Attribute, Component } from '@tsdi/components';
import { IconDirective } from '@tsdi/components/ui/icon';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { formatAgentUiLabel } from './agent-ui.i18n';
import type { AgentConsoleGoalSummary } from './AgentConsoleStateTypes';
import type { AgentConsoleSessionState } from './AgentConsoleSessionState';

/**
 * Web goal pill docked above the composer.
 *
 * Mirrors opencode's goal plugin: active / paused / reached statuses with a
 * popover for the objective and the applicable pause / resume / clear actions.
 * Terminal hosts never set webHost, so the pill never enters the TUI layout.
 */
@Component({
    selector: 'agent-console-goal-pill',
    imports: [IconDirective],
    styles: [`
/* ---------- Goal pill (opencode goal plugin parity) ------------------ */

#agent-console .console-input-panel .input-goal {
    position: relative;
    display: flex;
    align-items: center;
    margin: 0 0 8px;
}

@media (min-width: 900px) {
    #agent-console .console-input-panel .input-goal {
        margin-inline: -12px;
    }
}

#agent-console .console-input-panel .input-goal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1;
}

#agent-console .console-input-panel .input-goal-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    max-width: 100%;
    padding: 0 10px;
    border: 1px solid color-mix(in srgb, currentColor 32%, var(--agent-web-border));
    border-radius: 999px;
    background: color-mix(in srgb, currentColor 8%, var(--agent-web-panel-raised));
    color: var(--agent-web-accent);
    font: inherit;
    font-size: 12px;
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms var(--agent-web-ease), border-color 120ms var(--agent-web-ease);
}

#agent-console .console-input-panel .input-goal[data-goal-status="paused"] .input-goal-pill {
    color: var(--agent-web-warning);
}

#agent-console .console-input-panel .input-goal[data-goal-status="completed"] .input-goal-pill {
    color: var(--agent-web-success);
}

#agent-console .console-input-panel .input-goal-pill:hover {
    background: color-mix(in srgb, currentColor 14%, var(--agent-web-panel-raised));
    border-color: currentColor;
}

#agent-console .console-input-panel .input-goal-pill:focus-visible,
#agent-console .console-input-panel .input-goal-action:focus-visible {
    outline: 2px solid var(--agent-web-focus);
    outline-offset: 2px;
}

#agent-console .console-input-panel .input-goal-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
}

#agent-console .console-input-panel .input-goal-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

#agent-console .console-input-panel .input-goal-popover {
    position: absolute;
    left: 0;
    bottom: calc(100% + 8px);
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 8px;
    box-sizing: border-box;
    width: min(320px, calc(100vw - 48px));
    max-width: calc(100vw - 24px);
    padding: 10px 12px;
    border: 1px solid var(--agent-web-border);
    border-radius: 10px;
    background: var(--agent-web-panel-raised);
    box-shadow: var(--agent-web-shadow-pop);
    color: var(--agent-web-text);
    font-family: var(--agent-web-sans);
    font-size: 13px;
    line-height: 1.45;
    white-space: normal;
    text-align: left;
}

#agent-console .console-input-panel .input-goal-objective,
#agent-console .console-input-panel .input-goal-reason {
    max-height: 160px;
    overflow-y: auto;
    overflow-wrap: anywhere;
    color: var(--agent-web-text);
}

#agent-console .console-input-panel .input-goal-status-row {
    padding-top: 8px;
    border-top: 1px solid var(--agent-web-border);
}

#agent-console .console-input-panel .input-goal-status {
    font-size: 12px;
    letter-spacing: 0.02em;
    color: var(--agent-web-muted);
}

#agent-console .console-input-panel .input-goal[data-goal-status="active"] .input-goal-status { color: var(--agent-web-accent); }
#agent-console .console-input-panel .input-goal[data-goal-status="paused"] .input-goal-status { color: var(--agent-web-warning); }
#agent-console .console-input-panel .input-goal[data-goal-status="completed"] .input-goal-status { color: var(--agent-web-success); }

#agent-console .console-input-panel .input-goal-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 4px;
}

#agent-console .console-input-panel .input-goal-action {
    appearance: none;
    min-height: 28px;
    padding: 0 11px;
    border: 1px solid var(--agent-web-border);
    border-radius: 6px;
    background: var(--agent-web-panel);
    color: var(--agent-web-text);
    font: inherit;
    font-size: 12px;
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms var(--agent-web-ease), border-color 120ms var(--agent-web-ease);
}

#agent-console .console-input-panel .input-goal-action:hover:not(:disabled) {
    background: var(--agent-web-hover);
    border-color: var(--agent-web-accent);
}

#agent-console .console-input-panel .input-goal-action:disabled {
    opacity: 0.45;
    cursor: default;
}

#agent-console .console-input-panel .input-goal-clear {
    border-color: color-mix(in srgb, var(--agent-web-danger) 45%, var(--agent-web-border));
    color: var(--agent-web-danger);
}

#agent-console .console-input-panel .input-goal-clear:hover:not(:disabled) {
    background: color-mix(in srgb, var(--agent-web-danger) 12%, transparent);
    border-color: var(--agent-web-danger);
}


`],
    template: `
    <div class="input-goal" v-if="visible" data-goal-status="{{viewStatus}}">
        <div class="input-goal-backdrop" v-if="open" @click="close"></div>
        <button type="button" class="input-goal-pill" aria-haspopup="dialog" [attr.aria-expanded]="open" @click="toggle">
            <span class="input-goal-icon"><icon [name]="iconName" size="xs" aria-hidden="true"></icon></span>
            <span class="input-goal-label">{{pillLabel}}</span>
        </button>
        <div class="input-goal-popover" v-if="open" role="dialog" aria-label="{{popoverLabel}}">
            <div class="input-goal-objective">{{objectiveLabel}}</div>
            <div class="input-goal-status-row" v-if="statusLabel">
                <span class="input-goal-status">{{statusLabel}}</span>
            </div>
            <div class="input-goal-reason" v-if="reasonLabel">{{reasonLabel}}</div>
            <div class="input-goal-actions">
                <button type="button" class="input-goal-action" v-if="pauseEnabled" :disabled="busy" @click="run('pause')">{{pauseLabel}}</button>
                <button type="button" class="input-goal-action" v-if="resumeEnabled" :disabled="busy" @click="run('resume')">{{resumeLabel}}</button>
                <button type="button" class="input-goal-action input-goal-clear" :disabled="busy" @click="run('clear')">{{clearLabel}}</button>
            </div>
        </div>
    </div>
    `
})
export class AgentConsoleGoalPillComponent {
    @Attribute() state?: AgentConsoleSessionState;

    open = false;
    busy = false;

    constructor(@Optional() private translator?: TranslatorService) {}

    get goal(): AgentConsoleGoalSummary | null {
        return this.state?.goalSummary || null;
    }

    get viewStatus(): string {
        const status = String(this.goal?.status || '').toLowerCase();
        if (status === 'active') return 'active';
        if (status === 'paused') return 'paused';
        if (status === 'completed' || status === 'cancelled') return 'completed';
        return '';
    }

    get visible(): boolean {
        return !!this.state?.webHost && !!this.goal?.id && !!this.state?.goalAction && !!this.viewStatus;
    }

    get iconName(): string {
        return this.viewStatus === 'paused' ? 'pause' : this.viewStatus === 'completed' ? 'check' : 'resume';
    }

    get pillLabel(): string {
        if (this.viewStatus === 'paused') {
            return formatAgentUiLabel(this.translator, 'agent.web.goalPaused', 'Goal paused');
        }
        if (this.viewStatus === 'completed') {
            return formatAgentUiLabel(this.translator, 'agent.web.goalReached', 'Goal reached');
        }
        return formatAgentUiLabel(this.translator, 'agent.web.goalActive', 'Following goal');
    }

    get statusLabel(): string {
        if (this.viewStatus === 'paused') {
            return formatAgentUiLabel(this.translator, 'agent.web.goalStatusPaused', 'Paused');
        }
        if (this.viewStatus === 'completed') {
            return formatAgentUiLabel(this.translator, 'agent.web.goalStatusFinished', 'Finished');
        }
        return formatAgentUiLabel(this.translator, 'agent.web.goalStatusActive', 'Active');
    }

    get objectiveLabel(): string {
        return String(this.goal?.objective || this.goal?.title || '').trim();
    }

    get reasonLabel(): string {
        return String(this.goal?.reason || '').trim();
    }

    get popoverLabel(): string {
        return formatAgentUiLabel(this.translator, 'agent.web.goalPopover', 'Goal details');
    }

    get pauseEnabled(): boolean {
        return this.viewStatus === 'active';
    }

    get resumeEnabled(): boolean {
        return this.viewStatus === 'paused';
    }

    get pauseLabel(): string {
        return formatAgentUiLabel(this.translator, 'agent.web.goalPause', 'Pause');
    }

    get resumeLabel(): string {
        return formatAgentUiLabel(this.translator, 'agent.web.goalResume', 'Resume');
    }

    get clearLabel(): string {
        return this.viewStatus === 'completed'
            ? formatAgentUiLabel(this.translator, 'agent.web.goalDismiss', 'Dismiss')
            : formatAgentUiLabel(this.translator, 'agent.web.goalClear', 'Clear');
    }

    toggle(): void {
        this.open = !this.open;
    }

    close(): void {
        if (this.open) {
            this.open = false;
        }
    }

    async run(action: 'pause' | 'resume' | 'clear'): Promise<void> {
        if (this.busy) {
            return;
        }
        this.open = false;
        this.busy = true;
        try {
            await this.state?.goalAction?.(action);
        } finally {
            this.busy = false;
        }
    }
}
