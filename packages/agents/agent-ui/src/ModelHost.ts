import type { SelectOption } from './AgentSessionState';
import type { UiResolvedModelProfile } from './UiConfigReader';
import { formatUiLabel } from './agent-ui.i18n';
import { RuntimeCommandHost } from './RuntimeHost';
import {
    activateModelProfile,
    getModelProfileOptions,
    loadModelProfileOptions,
    openModelSwitcher,
    resolveModelProfileConfig
} from './ModelHandlers';
import {
    activateModelRoute,
    openModelRouteSwitcher,
    removeModelRoute,
    saveModelRoute
} from './ModelRouteHandlers';
import {
    AGENT_WIZARD_PROVIDERS,
    AGENT_WIZARD_TIERS,
    WizardProviderDef,
    WizardStepDef,
    buildProviderWizardConfirmOptions,
    buildProviderWizardSteps,
    buildProviderWizardSummary,
    buildWizardStepHelp,
    resolveWizardPrefill,
    resolveWizardProviderDef,
    resolveWizardProviderName,
    resolveWizardTierLabel
} from './ProviderWizard';
import {
    advanceProviderWizard,
    WizardHolder,
    WizardState,
    cancelProviderWizard,
    commitProviderWizard,
    handleProviderWizardChoice,
    handleProviderWizardConfirm,
    handleWizardEscape,
    openProviderWizardChoice,
    openProviderWizardConfirm,
    openProviderWizardEditor,
    ProviderWizardContext,
    resetProviderWizardComposer,
    showProviderWizardStep,
    startProviderWizard,
    testProviderConnection
} from './ProviderWizardFlow';

/** Provider wizard and model switcher projections. */
export abstract class ModelHost extends RuntimeCommandHost {
    protected abstract pwctx(): ProviderWizardContext;
    protected wizHolder: WizardHolder = {};
    protected get providerWizard(): WizardState | undefined {
        return this.wizHolder.wizard;
    }
    protected set providerWizard(value: WizardState | undefined) {
        this.wizHolder.wizard = value;
    }

    protected startProviderWizard(): void {
        return startProviderWizard(this.pwctx(), this.wizHolder);
    }

    protected wizardProviderDef(id?: string): WizardProviderDef | undefined {
        return resolveWizardProviderDef(id);
    }

    protected wizardTierLabel(tier?: string): string {
        return resolveWizardTierLabel(tier, (key: string, fallback: string, params?: Record<string, any>) => formatUiLabel(this.translator, key, fallback, params));
    }

    protected handleWizardEscape(): boolean {
        return handleWizardEscape(this.pwctx(), this.wizHolder);
    }

    protected cancelProviderWizard(): boolean {
        return cancelProviderWizard(this.pwctx(), this.wizHolder);
    }

    protected resetProviderWizardComposer(): void {
        return resetProviderWizardComposer(this.pwctx(), this.wizHolder);
    }

    protected providerWizardSteps(): WizardStepDef[] {
        return buildProviderWizardSteps(this.providerWizard?.values || {}, (key: string, fallback: string, params?: Record<string, any>) => formatUiLabel(this.translator, key, fallback, params));
    }

    protected wizardStepHelp(step: WizardStepDef, values: NonNullable<typeof this.providerWizard>['values']): string {
        return buildWizardStepHelp(step, values, (key: string, fallback: string, params?: Record<string, any>) => formatUiLabel(this.translator, key, fallback, params));
    }

    protected providerWizardPrefill(step: WizardStepDef, values: NonNullable<typeof this.providerWizard>['values']): string {
        return resolveWizardPrefill(step, values);
    }

    protected providerWizardSummary(): string[] {
        return buildProviderWizardSummary(this.providerWizard?.values || {}, (key: string, fallback: string, params?: Record<string, any>) => formatUiLabel(this.translator, key, fallback, params));
    }

    protected showProviderWizardStep(): void {
        return showProviderWizardStep(this.pwctx(), this.wizHolder);
    }

    protected openProviderWizardChoice(step: WizardStepDef): void {
        return openProviderWizardChoice(this.pwctx(), this.wizHolder, step);
    }

    protected async handleProviderWizardChoice(value?: string): Promise<void> {
        return await handleProviderWizardChoice(this.pwctx(), this.wizHolder, value);
    }

    protected wizardProviderName(values: NonNullable<typeof this.providerWizard>['values']): string {
        return resolveWizardProviderName(values);
    }

    protected providerWizardConfirmOptions(): SelectOption[] {
        return buildProviderWizardConfirmOptions(this.providerWizard?.values || {}, !!this.appRpc, (key: string, fallback: string, params?: Record<string, any>) => formatUiLabel(this.translator, key, fallback, params));
    }

    protected openProviderWizardConfirm(): void {
        return openProviderWizardConfirm(this.pwctx(), this.wizHolder);
    }

    protected async handleProviderWizardConfirm(action?: string): Promise<void> {
        return await handleProviderWizardConfirm(this.pwctx(), this.wizHolder, action);
    }

    protected async openProviderWizardEditor(): Promise<void> {
        return await openProviderWizardEditor(this.pwctx(), this.wizHolder);
    }

    protected async testProviderConnection(): Promise<void> {
        return await testProviderConnection(this.pwctx(), this.wizHolder);
    }

    protected async commitProviderWizard(): Promise<void> {
        return await commitProviderWizard(this.pwctx(), this.wizHolder);
    }

    protected async advanceProviderWizard(value: string): Promise<void> {
        return await advanceProviderWizard(this.pwctx(), this.wizHolder, value);
    }

    protected getModelProfileOptions(): SelectOption[] {
        return getModelProfileOptions(this.modelCtx());
    }

    protected async loadModelProfileOptions(): Promise<SelectOption[]> {
        return loadModelProfileOptions(this.modelCtx());
    }

    protected resolveModelProfileConfig(profileName: string): UiResolvedModelProfile {
        return resolveModelProfileConfig(this.modelCtx(), profileName);
    }

    protected async openModelSwitcher(): Promise<void> {
        return openModelSwitcher(this.modelCtx());
    }

    /** Web settings page: apply one model/profile choice without the terminal picker. */
    async applySettingsModelProfile(name: string): Promise<void> {
        await activateModelProfile(this.modelCtx(), name);
    }

    protected async openModelRouteSwitcher(): Promise<void> {
        return openModelRouteSwitcher(this.modelCtx());
    }

    protected async activateModelRoute(name: string): Promise<void> {
        return activateModelRoute(this.modelCtx(), name);
    }

    protected async saveModelRoute(name: string, target?: string): Promise<void> {
        return saveModelRoute(this.modelCtx(), name, target);
    }

    protected async removeModelRoute(name: string): Promise<void> {
        return removeModelRoute(this.modelCtx(), name);
    }
}
