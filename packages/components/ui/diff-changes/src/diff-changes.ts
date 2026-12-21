import { Attribute, Component, ElementRef } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { installDiffChangesStyles } from './diff-changes.styles';

export interface DiffChangeCount {
    additions?: number;
    deletions?: number;
}

/**
 * Compact additions/deletions counter (opencode `diff-changes`).
 *
 * Accepts one count or a list of counts and sums them. The default compact
 * appearance prints `+N -M` in both renderers; standard adds a bordered pill.
 * A zero total renders nothing so review headers stay quiet.
 */
@Component({
    selector: 'ui-diff-changes',
    template: `
    <span class="ui-diff-changes {{changesClass}}" data-appearance="{{appearance}}" data-visible="{{visible}}"
        role="group" aria-label="{{resolvedLabel}}" aria-hidden="{{visible ? 'false' : 'true'}}">
        <span class="ui-diff-changes-additions" data-empty="{{additionsEmpty ? 'true' : 'false'}}" v-if="visible">+{{additions}}</span>
        <span class="ui-diff-changes-deletions" data-empty="{{deletionsEmpty ? 'true' : 'false'}}" v-if="visible">-{{deletions}}</span>
    </span>`
})
export class DiffChangesComponent {
    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installDiffChangesStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    @Attribute() changes: DiffChangeCount | DiffChangeCount[] = { additions: 0, deletions: 0 };
    @Attribute() ariaLabel = '';
    @Attribute() className = '';

    private _appearance: 'compact' | 'standard' = 'compact';
    private _markEmpty = false;

    /** `compact` is inline text; `standard` adds the shared pill surface. */
    @Attribute()
    get appearance(): 'compact' | 'standard' { return this._appearance; }
    set appearance(value: string) { this._appearance = value === 'standard' ? 'standard' : 'compact'; }

    /** Mark a side with no changes through `data-empty` so hosts can hide it. */
    @Attribute()
    get markEmpty(): boolean { return this._markEmpty; }
    set markEmpty(value: boolean | string) { this._markEmpty = normalizeBoolean(value); }

    get additions(): number {
        return this.sum('additions');
    }

    get deletions(): number {
        return this.sum('deletions');
    }

    get total(): number {
        return this.additions + this.deletions;
    }

    get visible(): boolean {
        return this.total > 0;
    }

    get additionsEmpty(): boolean {
        return this._markEmpty && this.additions === 0;
    }

    get deletionsEmpty(): boolean {
        return this._markEmpty && this.deletions === 0;
    }

    get resolvedLabel(): string {
        return this.ariaLabel || `+${this.additions} -${this.deletions}`;
    }

    get changesClass(): string {
        return this.className;
    }

    protected sum(key: 'additions' | 'deletions'): number {
        const source = Array.isArray(this.changes) ? this.changes : [this.changes];
        return source.reduce((total, change) => {
            const value = Number(change?.[key]);
            return total + (Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);
        }, 0);
    }
}
