import { Attribute, Component, ElementRef, EventEmitter } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { DiffChangesComponent } from '@tsdi/components/ui/diff-changes';
import { FileIconComponent } from '@tsdi/components/ui/file-icon';
import { LineCommentComponent, LineCommentEditorComponent } from '@tsdi/components/ui/line-comment';
import { ScrollViewComponent } from '@tsdi/components/ui/scroll-view';
import { TruncatedTextComponent } from '@tsdi/components/ui/truncated-text';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../web-console/web-config';
import { createAgentWebTranslator, type AgentWebTranslator } from './web-i18n';
import { AgentWebReviewCommentCounts, reviewLineComments } from './review-comments';
import { WindowedCursor } from '@tsdi/components/ui/windowed';
import { revealReviewLine } from './review-window';
import { AgentWebReviewRowCache } from './review-panel-cache';
import {
    createReviewMentionSource,
    reviewCommentErrorKey,
    reviewCommentMatchesRow,
    reviewLineRangeLabel,
    type ReviewRow
} from './review-panel-model';

/**
 * Web review workspace over the existing console review projection.
 *
 * The console still loads `/review` data and keeps the TUI text flow; this
 * panel paints the same sections with shared file/diff/scroll primitives and
 * writes file-level review comments through the existing annotation store.
 */
@Component({
    selector: 'agent-web-review-panel',
    imports: [DiffChangesComponent, FileIconComponent, LineCommentComponent, LineCommentEditorComponent, ScrollViewComponent, TruncatedTextComponent],
    template: `
    <aside class="agent-web-review" [attr.aria-label]="webText('review')">
        <header class="agent-web-review-head">
            <span class="agent-web-review-title">{{webText('review')}}</span>
            <span class="agent-web-review-count" aria-hidden="true">{{sections.length}}</span>
            <span class="agent-web-review-total"><ui-diff-changes :changes="totals"></ui-diff-changes></span>
            <span class="agent-web-review-spacer"></span>
            <button class="agent-web-review-sidebar-toggle" type="button"
                [attr.aria-label]="webText('reviewToggleSidebar')" [attr.aria-expanded]="sidebarVisible"
                [attr.data-expanded]="sidebarVisible" @click="toggleSidebar">▤</button>
            <button class="agent-web-review-close" type="button" [attr.aria-label]="webText('helpClose')" @click="close">✕</button>
        </header>
        <div class="agent-web-review-body">
            <aside class="agent-web-review-sidebar" v-show="sidebarVisible" [attr.aria-label]="webText('review')">
                <div class="agent-web-review-filter">
                    <input class="agent-web-review-filter-input" type="search" autocomplete="off" spellcheck="false"
                        [value]="filter" [attr.aria-label]="webText('reviewFilterFiles')"
                        [placeholder]="webText('reviewFilterFiles')" @input="filterChanged($event)" />
                </div>
                <div class="agent-web-review-files" role="list" v-if="filteredSections.length">
                    <button class="agent-web-review-file-row" type="button" role="listitem"
                        v-for="section in filteredSections" trackBy="path"
                        [class]="section.path === activePath ? 'is-active' : ''"
                        [attr.data-status]="section.status || 'update'"
                        [attr.aria-current]="section.path === activePath ? 'true' : 'false'"
                        @click="select(section.path)">
                        <ui-file-icon :name="section.path"></ui-file-icon>
                        <span class="agent-web-review-file-name"><ui-truncated-text :text="section.path" :maxWidth="34"></ui-truncated-text></span>
                        <span class="agent-web-review-file-comments" v-if="commentCountFor(section.path)"
                            [attr.aria-label]="webText('reviewCommentCount', { count: commentCountFor(section.path) })"
                            [attr.title]="webText('reviewCommentCount', { count: commentCountFor(section.path) })">{{commentCountFor(section.path)}}</span>
                        <ui-diff-changes :changes="section"></ui-diff-changes>
                    </button>
                </div>
                <div class="agent-web-review-empty" v-else>{{emptyLabel}}</div>
            </aside>
            <section class="agent-web-review-diff" v-if="selectedSection">
                <header class="agent-web-review-toolbar">
                    <button class="agent-web-review-file-nav" type="button" [attr.aria-label]="webText('reviewPreviousFile')"
                        [disabled]="!canCycleFiles" @click="previousFile">‹</button>
                    <button class="agent-web-review-file-nav" type="button" [attr.aria-label]="webText('reviewNextFile')"
                        [disabled]="!canCycleFiles" @click="nextFile">›</button>
                    <span class="agent-web-review-position">{{filePosition}}</span>
                    <ui-file-icon :name="selectedSection.path"></ui-file-icon>
                    <span class="agent-web-review-diff-path"><ui-truncated-text :text="selectedSection.path" :maxWidth="60"></ui-truncated-text></span>
                    <span class="agent-web-review-diff-status" data-status="{{selectedSection.status || 'update'}}">{{selectedSection.status || 'update'}}</span>
                    <ui-diff-changes :changes="selectedSection"></ui-diff-changes>
                    <button class="agent-web-review-comment-count" type="button" v-if="activeCommentCount"
                        [attr.aria-label]="webText('reviewCommentCount', { count: activeCommentCount })"
                        [attr.title]="webText('reviewCommentCount', { count: activeCommentCount })"
                        @click="focusFirstComment">💬 {{activeCommentCount}}</button>
                    <span class="agent-web-review-toolbar-spacer"></span>
                    <button class="agent-web-review-view-toggle" type="button" data-view="expand"
                        [class]="expandMode === 'expand' ? 'is-active' : ''" [attr.aria-pressed]="expandMode === 'expand'"
                        [attr.aria-label]="webText('reviewShowAllLines')" [attr.title]="webText('reviewShowAllLines')"
                        @click="setExpandMode('expand')">⤢</button>
                    <button class="agent-web-review-view-toggle" type="button" data-view="collapse"
                        [class]="expandMode === 'collapse' ? 'is-active' : ''" [attr.aria-pressed]="expandMode === 'collapse'"
                        [attr.aria-label]="webText('reviewHideNonDiffLines')" [attr.title]="webText('reviewHideNonDiffLines')"
                        @click="setExpandMode('collapse')">⤡</button>
                    <button class="agent-web-review-view-toggle" type="button" data-view="unified"
                        [class]="diffStyle === 'unified' ? 'is-active' : ''" [attr.aria-pressed]="diffStyle === 'unified'"
                        [attr.aria-label]="webText('reviewUnifiedDiff')" [attr.title]="webText('reviewUnifiedDiff')"
                        @click="setDiffStyle('unified')">≡</button>
                    <button class="agent-web-review-view-toggle" type="button" data-view="split"
                        [class]="diffStyle === 'split' ? 'is-active' : ''" [attr.aria-pressed]="diffStyle === 'split'"
                        [attr.aria-label]="webText('reviewSplitDiff')" [attr.title]="webText('reviewSplitDiff')"
                        @click="setDiffStyle('split')">◫</button>
                </header>
                <ui-scroll-view class="agent-web-review-scroll" orientation="both" ariaLabel="Diff"
                    :scrollTop="scrollTop" @scrollAction="scrollHandler">
                    <div class="agent-web-review-unified" v-if="diffStyle === 'unified'">
                        <div class="agent-web-review-window-spacer" [attr.style]="'height:' + unifiedWindowTop + 'px'" aria-hidden="true"></div>
                        <div class="agent-web-review-row-block" v-for="entry in windowedUnifiedReviewRows" trackBy="key">
                            <div class="agent-web-review-line is-{{entry.row.tone}} {{selectedLine === entry.row.lineNumber && entry.row.lineNumber > 0 ? 'is-selected' : ''}}"
                                data-line="{{entry.row.lineNumber || ''}}" @click="selectLine(entry.row)">
                                <span class="agent-web-review-line-number">{{entry.row.lineNumber || ''}}</span>
                                <span class="agent-web-review-line-text">{{entry.row.text}}</span>
                            </div>
                            <div class="agent-web-review-inline-comments" v-if="entry.comments.length">
                                <div class="agent-web-review-line-comment" v-for="comment in entry.comments" trackBy="id">
                                    <button class="agent-web-review-line-comment-range" type="button" [attr.aria-label]="webText('reviewJumpToLine', { line: lineRangeLabel(comment) })" @click="focusLineComment(comment)">{{lineRangeLabel(comment)}}</button>
                                    <div class="agent-web-review-line-comment-body"><ui-line-comment :comment="comment.body"></ui-line-comment></div>
                                    <button class="agent-web-review-line-comment-edit" type="button"
                                        [attr.aria-label]="webText('edit')" @click="startEditLineComment(comment)">{{webText('edit')}}</button>
                                    <button class="agent-web-review-line-comment-delete" type="button"
                                        [attr.aria-label]="webText('reviewDeleteComment')" @click="deleteLineComment(comment.id)">✕</button>
                                </div>
                            </div>
                        </div>
                        <div class="agent-web-review-window-spacer" [attr.style]="'height:' + unifiedWindowBottom + 'px'" aria-hidden="true"></div>
                    </div>
                    <div class="agent-web-review-split" v-else>
                        <div class="agent-web-review-window-spacer" [attr.style]="'height:' + splitWindowTop + 'px'" aria-hidden="true"></div>
                        <div class="agent-web-review-split-block" v-for="entry in windowedSplitReviewRows" trackBy="key">
                            <div class="agent-web-review-split-row is-{{entry.row.tone}}">
                                <div class="agent-web-review-split-wide is-{{entry.row.tone}}" v-if="entry.row.text !== undefined">{{entry.row.text}}</div>
                                <div class="agent-web-review-split-cell is-old {{splitCellClass(entry.row.left)}} {{splitSelected(entry.row.left) ? 'is-selected' : ''}}"
                                    v-else data-line="{{splitDataLine(entry.row.left)}}" @click="selectSplitLine(entry.row.left)">
                                    <span class="agent-web-review-line-number">{{splitNumber(entry.row.left, 'old')}}</span>
                                    <span class="agent-web-review-line-text">{{splitText(entry.row.left)}}</span>
                                </div>
                                <div class="agent-web-review-split-cell is-new {{splitCellClass(entry.row.right)}} {{splitSelected(entry.row.right) ? 'is-selected' : ''}}"
                                    v-if="entry.row.text === undefined" data-line="{{splitDataLine(entry.row.right)}}" @click="selectSplitLine(entry.row.right)">
                                    <span class="agent-web-review-line-number">{{splitNumber(entry.row.right, 'new')}}</span>
                                    <span class="agent-web-review-line-text">{{splitText(entry.row.right)}}</span>
                                </div>
                            </div>
                            <div class="agent-web-review-inline-comments" v-if="entry.comments.length">
                                <div class="agent-web-review-line-comment" v-for="comment in entry.comments" trackBy="id">
                                    <button class="agent-web-review-line-comment-range" type="button" [attr.aria-label]="webText('reviewJumpToLine', { line: lineRangeLabel(comment) })" @click="focusLineComment(comment)">{{lineRangeLabel(comment)}}</button>
                                    <div class="agent-web-review-line-comment-body"><ui-line-comment :comment="comment.body"></ui-line-comment></div>
                                    <button class="agent-web-review-line-comment-edit" type="button"
                                        [attr.aria-label]="webText('edit')" @click="startEditLineComment(comment)">{{webText('edit')}}</button>
                                    <button class="agent-web-review-line-comment-delete" type="button"
                                        [attr.aria-label]="webText('reviewDeleteComment')" @click="deleteLineComment(comment.id)">✕</button>
                                </div>
                            </div>
                        </div>
                        <div class="agent-web-review-window-spacer" [attr.style]="'height:' + splitWindowBottom + 'px'" aria-hidden="true"></div>
                    </div>
                </ui-scroll-view>
                <div class="agent-web-review-line-comments" v-if="unplacedLineComments.length">
                    <div class="agent-web-review-line-comment" v-for="comment in unplacedLineComments" trackBy="id">
                        <button class="agent-web-review-line-comment-range" type="button" [attr.aria-label]="webText('reviewJumpToLine', { line: lineRangeLabel(comment) })" @click="focusLineComment(comment)">{{lineRangeLabel(comment)}}</button>
                        <div class="agent-web-review-line-comment-body"><ui-line-comment :comment="comment.body"></ui-line-comment></div>
                        <button class="agent-web-review-line-comment-edit" type="button"
                            [attr.aria-label]="webText('edit')" @click="startEditLineComment(comment)">{{webText('edit')}}</button>
                        <button class="agent-web-review-line-comment-delete" type="button"
                            [attr.aria-label]="webText('reviewDeleteComment')" @click="deleteLineComment(comment.id)">✕</button>
                    </div>
                </div>
                <div class="agent-web-review-line-editor" v-if="selectedLine > 0">
                    <div class="agent-web-review-line-editor-head">{{webText('reviewLineCommentAt', { line: selectedLine })}}</div>
                    <ui-line-comment-editor :value="lineDraft" :label="webText('reviewLineCommentAt', { line: selectedLine })"
                        :placeholder="webText('reviewCommentPlaceholder')" :submitLabel="webText('reviewAddComment')"
                        :cancelLabel="webText('reviewCancelComment')" :rows="2" :mentionSource="reviewMentionSource"
                        @changeAction="changeLineDraftAction" @submitAction="submitLineCommentAction"
                        @cancelAction="clearLineSelectionAction"></ui-line-comment-editor>
                    <div class="agent-web-review-line-editor-error" v-if="lineCommentError">{{lineCommentErrorText}}</div>
                </div>
                <div class="agent-web-review-comment">
                    <div class="agent-web-review-comment-head"><span>{{webText('reviewComment')}}</span><span class="agent-web-review-comment-status" v-if="fileAnnotation">{{annotationLabel}}</span></div>
                    <ui-line-comment v-if="fileAnnotation && fileAnnotation.comment" :comment="fileAnnotation && fileAnnotation.comment" :selection="annotationLabel"></ui-line-comment>
                    <div class="agent-web-review-comment-editor">
                        <ui-line-comment-editor :value="commentDraft" :label="webText('reviewComment')" :placeholder="webText('reviewCommentPlaceholder')"
                            :submitLabel="webText('reviewApprove')" :cancelLabel="webText('reviewClear')" :rows="2" :mentionSource="reviewMentionSource"
                            @changeAction="changeCommentAction" @submitAction="approveAction" @cancelAction="clearAction"></ui-line-comment-editor>
                        <button class="agent-web-review-reject" type="button" @click="rejectComment">{{webText('reviewReject')}}</button>
                    </div>
                </div>
            </section>
        </div>
    </aside>`
})
export class AgentWebReviewPanelComponent {
    @Attribute() state?: any;
    @Attribute() closeAction = new EventEmitter<void>();

    selectedPath = '';
    scrollTop = 0;
    /** Virtual row window; keeps large diffs from blocking the main thread. */
    private readonly reviewWindow = new WindowedCursor({ size: 48, overscan: 10, rowHeight: 18 });
    private readonly commentCounts = new AgentWebReviewCommentCounts();
    private readonly rowCache = new AgentWebReviewRowCache();
    selectedLine = 0;
    filter = '';
    sidebarVisible = true;
    diffStyle: 'unified' | 'split' = 'unified';
    expandMode: 'expand' | 'collapse' = 'expand';
    private draft = '';
    private draftTouched = false;
    /**
     * Local revision for annotations owned by this panel. The console state is
     * handed to the page raw (foreign-effect proxy safety), so writes through
     * `state.setReviewFileAnnotation` are not observable by page bindings.
     * Bumping this counter after a local mutation re-runs the annotation
     * bindings that read it.
     */
    private annotationRevision = 0;
    private lineDraft = '';
    private editingCommentId = '';
    readonly webTranslator: AgentWebTranslator;

    constructor(
        @Inject(AGENT_WEB_CONFIG) config: AgentWebConfig,
        @Optional() protected elementRef?: ElementRef
    ) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
        if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 700px)').matches) {
            this.sidebarVisible = false;
        }
    }

    webText(key: string, params?: Record<string, unknown>): string {
        return this.webTranslator.text(key, params);
    }

    /** Comments persisted for the active file, ordered by line. */
    get lineComments(): any[] {
        return reviewLineComments(this.state, this.activePath);
    }

    /** Persisted line-comment count for a file, shown in the file list. */
    commentCountFor(path: string): number {
        return this.commentCounts.count(this.state, path);
    }

    get activeCommentCount(): number {
        return this.commentCountFor(this.activePath);
    }

    /** Clicking the toolbar count jumps to the first comment on this file. */
    focusFirstComment(): void {
        const first = this.lineComments[0];
        if (first) {
            this.focusLineComment(first);
        }
    }

    get lineCommentError(): string {
        return String(this.state?.reviewLineCommentsError || '');
    }

    get lineCommentErrorText(): string {
        const key = reviewCommentErrorKey(this.lineCommentError);
        return key ? this.webText(key) : '';
    }

    get changeLineDraftAction(): (value: string) => void {
        return value => { this.lineDraft = String(value ?? ''); };
    }

    /**
     * Workspace mentions for review comments. The shared line-comment editor
     * owns the `@` token/popup; the host only resolves labels through the same
     * workspace provider the composer uses, scoped to the session workspace.
     */
    get reviewMentionSource(): ((query: string, signal: AbortSignal) => Promise<string[]>) | undefined {
        return createReviewMentionSource(this.state);
    }

    get submitLineCommentAction(): (value: string) => void {
        return value => { void this.submitLineComment(value); };
    }

    get clearLineSelectionAction(): () => void {
        return () => this.clearLineSelection();
    }

    get sections(): any[] {
        const sections = this.state?.reviewFileSections;
        return Array.isArray(sections) ? sections : [];
    }

    get activePath(): string {
        const sections = this.sections;
        if (this.selectedPath && sections.some(section => section?.path === this.selectedPath)) {
            return this.selectedPath;
        }
        return String(sections[0]?.path || '');
    }

    get filteredSections(): any[] {
        const filter = this.filter.trim().toLowerCase();
        return filter
            ? this.sections.filter(section => String(section?.path || '').toLowerCase().includes(filter))
            : this.sections;
    }

    get emptyLabel(): string {
        return this.sections.length ? this.webText('reviewNoMatches') : this.webText('noChanges');
    }

    get activeFileIndex(): number {
        return this.filteredSections.findIndex(section => section?.path === this.activePath);
    }

    get filePosition(): string {
        const total = this.filteredSections.length;
        return total ? `${Math.max(1, this.activeFileIndex + 1)}/${total}` : '';
    }

    get canCycleFiles(): boolean {
        return this.filteredSections.length > 1;
    }

    toggleSidebar(): void {
        this.sidebarVisible = !this.sidebarVisible;
    }

    filterChanged(event: Event): void {
        this.filter = String((event.target as HTMLInputElement | null)?.value ?? '');
    }

    previousFile(): void {
        this.cycleFile(-1);
    }

    nextFile(): void {
        this.cycleFile(1);
    }

    protected cycleFile(delta: number): void {
        const files = this.filteredSections;
        if (files.length < 2) {
            return;
        }
        const current = this.activeFileIndex;
        const next = current >= 0
            ? (current + delta + files.length) % files.length
            : (delta > 0 ? 0 : files.length - 1);
        this.select(String(files[next]?.path || ''));
    }

    get selectedSection(): any | undefined {
        const path = this.activePath;
        return this.sections.find(section => section?.path === path);
    }

    get fileAnnotation(): any | undefined {
        // Read the local revision so this binding re-runs after a local save or
        // clear even though the raw page state write is not observable.
        void this.annotationRevision;
        const path = this.activePath;
        return path ? this.state?.reviewFileAnnotations?.[path] : undefined;
    }

    get annotationLabel(): string {
        return this.fileAnnotation?.status === 'rejected'
            ? this.webText('reviewReject')
            : this.fileAnnotation ? this.webText('reviewApprove') : '';
    }

    get commentDraft(): string {
        return this.draftTouched ? this.draft : String(this.fileAnnotation?.comment || '');
    }

    get changeCommentAction(): (value: string) => void {
        return value => this.changeComment(value);
    }

    get approveAction(): (value: string) => void {
        return value => this.saveAnnotation('approved', value);
    }

    get clearAction(): () => void {
        return () => this.clearAnnotation();
    }

    changeComment(value: string): void {
        this.draft = String(value ?? '');
        this.draftTouched = true;
    }

    saveAnnotation(status: 'approved' | 'rejected', comment?: string): void {
        this.state?.setReviewFileAnnotation?.(status, String(comment ?? this.commentDraft ?? '').trim() || undefined, this.activePath);
        this.annotationRevision += 1;
        this.draft = '';
        this.draftTouched = false;
    }

    rejectComment(): void {
        this.saveAnnotation('rejected', this.commentDraft);
    }

    clearAnnotation(): void {
        this.state?.clearReviewFileAnnotation?.(this.activePath);
        this.annotationRevision += 1;
        this.draft = '';
        this.draftTouched = false;
    }

    /**
     * The review payload string is a cheap, stable cache token: it changes
     * whenever a fresh diff is loaded, without reading every line.
     */
    private reviewRevision(): string {
        const diff: any = (this.state as any)?.reviewDiff;
        if (typeof diff === 'string') {
            return diff;
        }
        return typeof diff?.diff === 'string' ? diff.diff : '';
    }

    get totals(): { additions: number; deletions: number } {
        return this.sections.reduce((total, section) => ({
            additions: total.additions + (Number(section?.additions) || 0),
            deletions: total.deletions + (Number(section?.deletions) || 0)
        }), { additions: 0, deletions: 0 });
    }

    get rows() {
        return this.rowCache.rows(this.selectedSection, this.reviewRevision());
    }

    get visibleRows() {
        return this.rowCache.visibleRows(this.rows, this.expandMode === 'collapse');
    }

    get unifiedReviewRows() {
        return this.rowCache.unifiedRows(this.visibleRows, this.lineComments);
    }

    get splitReviewRows() {
        return this.rowCache.splitReviewRows(this.splitRows, this.lineComments);
    }

    get splitRows() {
        return this.rowCache.splitRows(this.visibleRows);
    }

    get windowedUnifiedReviewRows() { return this.reviewWindow.slice(this.unifiedReviewRows); }
    get windowedSplitReviewRows() { return this.reviewWindow.slice(this.splitReviewRows); }
    get unifiedWindowTop() { return this.reviewWindow.top(); }
    get unifiedWindowBottom() { return this.reviewWindow.bottom(this.unifiedReviewRows.length); }
    get splitWindowTop() { return this.reviewWindow.top(); }
    get splitWindowBottom() { return this.reviewWindow.bottom(this.splitReviewRows.length); }

    /**
     * Comments whose anchored row is outside the rendered window still need a
     * visible card; keeping them detached also prevents a large file from
     * silently hiding the user's notes until they scroll to that row.
     */
    get unplacedLineComments(): any[] {
        return this.rowCache.unplaced(this.visibleRows, this.lineComments, this.reviewWindow);
    }

    setDiffStyle(style: 'unified' | 'split'): void { this.diffStyle = style; this.reviewWindow.reset(); }
    setExpandMode(mode: 'expand' | 'collapse'): void { this.expandMode = mode; this.reviewWindow.reset(); }

    splitText(cell?: ReviewRow): string {
        return cell?.text || '';
    }

    splitNumber(cell: ReviewRow | undefined, side: 'old' | 'new'): number | string {
        if (!cell) {
            return '';
        }
        return (side === 'old' ? cell.oldNumber : cell.newNumber) || '';
    }

    splitCellClass(cell?: ReviewRow): string {
        return cell ? `is-${cell.tone}` : 'is-empty';
    }

    selectSplitLine(cell?: ReviewRow): void {
        if (cell) {
            this.selectLine(cell);
        }
    }

    splitDataLine(cell?: ReviewRow): string {
        return cell && cell.lineNumber ? String(cell.lineNumber) : '';
    }

    splitSelected(cell?: ReviewRow): boolean {
        return !!cell && cell.lineNumber > 0 && this.selectedLine === cell.lineNumber;
    }

    select(path: string): void {
        if (path === this.selectedPath) {
            return;
        }
        this.selectedPath = path;
        this.scrollTop = 0;
        this.reviewWindow.reset();
        this.draft = '';
        this.draftTouched = false;
        this.clearLineSelection();
    }

    selectLine(row: ReviewRow): void {
        if (!row || !row.lineNumber) {
            return;
        }
        this.selectedLine = row.lineNumber;
        this.lineDraft = '';
    }

    /**
     * Jump from a persisted comment card back to its diff row. Selection keeps
     * the shared highlight; scrolling uses the row's own DOM node so wrapped
     * lines stay centered instead of guessing a fixed row height.
     */
    focusLineComment(comment: any): void {
        const line = Number(comment?.startLine) || 0;
        if (!line) {
            return;
        }
        // Reveal the row first when the collapsed context view hides it.
        if (this.expandMode === 'collapse' && !this.visibleRows.some(row => reviewCommentMatchesRow(comment, row))) this.expandMode = 'expand';
        this.selectedLine = line;
        this.lineDraft = '';
        this.editingCommentId = '';
        this.revealLine(line, comment?.side);
    }

    protected revealLine(line: number, side?: string): void {
        const index = this.visibleRows.findIndex(row => row.lineNumber === line);
        if (index >= 0) {
            this.reviewWindow.center(index, this.visibleRows.length);
        }
        void Promise.resolve().then(() => revealReviewLine(
            this.elementRef?.nativeElement as HTMLElement | undefined,
            line,
            side
        ));
    }

    clearLineSelection(): void {
        this.selectedLine = 0;
        this.lineDraft = '';
        this.editingCommentId = '';
    }

    startEditLineComment(comment: any): void {
        if (!comment?.id) {
            return;
        }
        this.editingCommentId = String(comment.id);
        this.selectedLine = Number(comment.startLine) || 0;
        this.lineDraft = String(comment.body || '');
        this.revealLine(this.selectedLine, comment?.side);
    }

    async submitLineComment(value: string): Promise<void> {
        const body = String(value ?? '').trim();
        if (!this.selectedLine || !body) {
            return;
        }
        const row = this.rows.find(item => item.lineNumber === this.selectedLine);
        const saved = await this.state?.saveReviewLineComment?.({
            id: this.editingCommentId || undefined,
            path: this.activePath,
            startLine: this.selectedLine,
            endLine: this.selectedLine,
            side: row?.side || 'new',
            body
        });
        if (saved) {
            this.clearLineSelection();
        }
    }

    async deleteLineComment(id: string): Promise<void> {
        await this.state?.deleteReviewLineComment?.(id);
    }

    lineRangeLabel(comment: any): string {
        return reviewLineRangeLabel(comment);
    }

    get scrollHandler(): (scrollTop: number, scrollLeft: number) => void {
        return (scrollTop) => this.onScroll(scrollTop);
    }

    onScroll(scrollTop: number): void {
        const top = Math.max(0, Number(scrollTop) || 0);
        this.scrollTop = top;
        this.reviewWindow.update(top, this.visibleRows.length);
    }

    close(): void {
        this.closeAction.emit();
    }
}
