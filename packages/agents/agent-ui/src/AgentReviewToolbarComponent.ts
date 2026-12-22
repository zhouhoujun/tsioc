import { Attribute, Component, EventEmitter } from '@tsdi/components';
import { DiffChangesComponent } from '@tsdi/components/ui/diff-changes';
import { FileIconComponent } from '@tsdi/components/ui/file-icon';
import { IconDirective } from '@tsdi/components/ui/icon';

/**
 * Shared review file toolbar (navigation, file summary, diff view toggles).
 *
 * Renderer-neutral: the host supplies the active section projection, labels
 * and events; this component only paints the controls.
 */
@Component({
    selector: 'agent-review-toolbar',
    imports: [DiffChangesComponent, FileIconComponent, IconDirective],
    template: `
    <div data-slot="session-review-v2-toolbar" v-if="selectedSection">
        <div data-slot="session-review-v2-toolbar-group" class="session-review-v2-toolbar-group--start">
            <button class="agent-web-review-file-nav" type="button" [attr.aria-label]="previousLabel"
                [disabled]="!canCycleFiles" @click="goPrevious"><icon name="chevron-left" size="sm" aria-hidden="true"></icon></button>
            <button class="agent-web-review-file-nav" type="button" [attr.aria-label]="nextLabel"
                [disabled]="!canCycleFiles" @click="goNext"><icon name="chevron-right" size="sm" aria-hidden="true"></icon></button>
            <span data-slot="session-review-v2-file-position" class="agent-web-review-position">{{filePosition}}</span>
            <ui-file-icon :name="selectedSection.path"></ui-file-icon>
            <span data-slot="session-review-v2-file-name" class="agent-web-review-diff-path">{{selectedSection.path}}</span>
            <span data-slot="session-review-v2-file-status" class="agent-web-review-diff-status"
                :data-status="selectedSection.status || 'update'">{{selectedSection.status || 'update'}}</span>
            <div data-slot="session-review-v2-file-diff" class="agent-web-review-total">
                <ui-diff-changes :changes="selectedSection"></ui-diff-changes>
            </div>
            <button class="agent-web-review-comment-count" type="button" v-if="activeCommentCount"
                [attr.aria-label]="commentCountLabel"
                [attr.title]="commentCountLabel"
                @click="focusComment"><icon name="comment" size="sm" aria-hidden="true"></icon><span>{{activeCommentCount}}</span></button>
        </div>
        <div data-slot="session-review-v2-toolbar-group" class="session-review-v2-toolbar-group--segments">
            <div class="session-review-v2-segmented-control">
                <button class="agent-web-review-view-toggle" type="button" data-view="expand"
                    [class]="expandMode === 'expand' ? 'is-active' : ''" [attr.aria-pressed]="expandMode === 'expand'"
                    [attr.aria-label]="showAllLabel" [attr.title]="showAllLabel"
                    @click="setExpand('expand')"><icon name="fit" size="sm" aria-hidden="true"></icon></button>
                <button class="agent-web-review-view-toggle" type="button" data-view="collapse"
                    [class]="expandMode === 'collapse' ? 'is-active' : ''" [attr.aria-pressed]="expandMode === 'collapse'"
                    [attr.aria-label]="hideNonDiffLabel" [attr.title]="hideNonDiffLabel"
                    @click="setExpand('collapse')"><icon name="collapse" size="sm" aria-hidden="true"></icon></button>
            </div>
            <div class="session-review-v2-segmented-control">
                <button class="agent-web-review-view-toggle" type="button" data-view="unified"
                    [class]="diffStyle === 'unified' ? 'is-active' : ''" [attr.aria-pressed]="diffStyle === 'unified'"
                    [attr.aria-label]="unifiedLabel" [attr.title]="unifiedLabel"
                    @click="setStyle('unified')"><icon name="unified" size="sm" aria-hidden="true"></icon></button>
                <button class="agent-web-review-view-toggle" type="button" data-view="split"
                    [class]="diffStyle === 'split' ? 'is-active' : ''" [attr.aria-pressed]="diffStyle === 'split'"
                    [attr.aria-label]="splitLabel" [attr.title]="splitLabel"
                    @click="setStyle('split')"><icon name="split-view" size="sm" aria-hidden="true"></icon></button>
            </div>
        </div>
    </div>
    `
})
export class AgentReviewToolbarComponent {
    @Attribute() selectedSection: any;
    @Attribute() canCycleFiles = false;
    @Attribute() filePosition = '';
    @Attribute() activeCommentCount = 0;
    @Attribute() expandMode: 'expand' | 'collapse' = 'expand';
    @Attribute() diffStyle: 'unified' | 'split' = 'unified';
    @Attribute() previousLabel = '';
    @Attribute() nextLabel = '';
    @Attribute() commentCountLabel = '';
    @Attribute() showAllLabel = '';
    @Attribute() hideNonDiffLabel = '';
    @Attribute() unifiedLabel = '';
    @Attribute() splitLabel = '';
    @Attribute() previousAction = new EventEmitter<void>();
    @Attribute() nextAction = new EventEmitter<void>();
    @Attribute() focusCommentAction = new EventEmitter<void>();
    @Attribute() expandAction = new EventEmitter<'expand' | 'collapse'>();
    @Attribute() diffStyleAction = new EventEmitter<'unified' | 'split'>();

    goPrevious(): void { this.previousAction.emit(); }
    goNext(): void { this.nextAction.emit(); }
    focusComment(): void { this.focusCommentAction.emit(); }
    setExpand(mode: 'expand' | 'collapse'): void { this.expandAction.emit(mode); }
    setStyle(style: 'unified' | 'split'): void { this.diffStyleAction.emit(style); }
}
