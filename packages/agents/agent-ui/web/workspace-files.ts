import { Attribute, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@tsdi/components';
import { ContextMenuComponent } from '@tsdi/components/ui/context-menu';
import { DiffChangesComponent } from '@tsdi/components/ui/diff-changes';
import { FileIconComponent } from '@tsdi/components/ui/file-icon';
import { ErrorDetailsComponent } from '@tsdi/components/ui/error-details';
import { TruncatedTextComponent } from '@tsdi/components/ui/truncated-text';
import { CollapsibleComponent } from '@tsdi/components/ui/collapsible';
import { ScrollViewComponent } from '@tsdi/components/ui/scroll-view';
import { Inject } from '@tsdi/ioc';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../web-console/web-config';
import { AgentWebWorkspaceService, type AgentWebWorkspaceChange, type AgentWebWorkspaceDiff, type AgentWebWorkspaceEntry } from '../web-console/workspace-service';
import { AgentWebConsoleHostService } from '../web-console/console-host';
import { createAgentWebTranslator, type AgentWebTranslator } from './web-i18n';
import { buildWorkspaceDiffRows, type WorkspaceDiffRow } from './workspace-diff-model';
import { scrollToWorkspaceSymbol, type WorkspaceSymbol } from './workspace-symbols';
import { workspaceBasename } from './workspace-files-model';
import { WorkspaceFilesTree } from './workspace-files-tree';
import { AgentWebCodeEditorComponent } from './workspace-code-editor';
import { AgentWebCodePreviewComponent } from './workspace-code-preview';

/**
 * Read-only workspace drawer for the browser session page.
 *
 * The tree is lazy (one `workspace.list` per expanded directory) and the
 * preview uses the same gateway file RPC as `@file` mentions. Diff stays in the
 * console review panel; the drawer just provides a jump.
 */
@Component({
    selector: 'agent-web-workspace-files',
    imports: [AgentWebCodeEditorComponent, AgentWebCodePreviewComponent, CollapsibleComponent, ContextMenuComponent, DiffChangesComponent, FileIconComponent, ErrorDetailsComponent, ScrollViewComponent, TruncatedTextComponent],
    template: `    <aside class="agent-web-workspace" [attr.aria-label]="webText('workspaceFiles')">
        <div class="agent-web-workspace-head">
            <span class="agent-web-workspace-title">{{rootLabel}}</span>
            <span class="agent-web-workspace-tools">
                <button type="button" v-if="mode === 'files'" [attr.title]="webText('newFile')" [attr.aria-label]="webText('newFile')" @click="openCreate('file')">+</button>
                <button type="button" v-if="mode === 'files'" [attr.title]="webText('newFolder')" [attr.aria-label]="webText('newFolder')" @click="openCreate('folder')">▣</button>
                <button type="button" [attr.title]="webText('refresh')" [attr.aria-label]="webText('refresh')" @click="refreshTree">↻</button>
                <button type="button" [attr.title]="webText('closeTab')" [attr.aria-label]="webText('closeTab')" @click="close">✕</button>
            </span>
        </div>
        <div class="agent-web-workspace-tabs"><span class="agent-web-workspace-mode-tabs" role="tablist" [attr.aria-label]="webText('workspaceFiles')">
            <button type="button" role="tab" data-workspace-mode="files" [attr.aria-selected]="mode === 'files' ? 'true' : 'false'" [attr.tabindex]="modeTabIndex('files')" [class]="mode === 'files' ? 'is-active' : ''" @click="setMode('files')" @keydown="onModeTabKeydown('files', $event)">{{webText('filesTab')}}</button>
            <button type="button" role="tab" data-workspace-mode="changes" [attr.aria-selected]="mode === 'changes' ? 'true' : 'false'" [attr.tabindex]="modeTabIndex('changes')" [class]="mode === 'changes' ? 'is-active' : ''" @click="setMode('changes')" @keydown="onModeTabKeydown('changes', $event)">{{webText('changesTab')}}</button>
            <button type="button" role="tab" data-workspace-mode="trash" [attr.aria-selected]="mode === 'trash' ? 'true' : 'false'" [attr.tabindex]="modeTabIndex('trash')" [class]="mode === 'trash' ? 'is-active' : ''" @click="setMode('trash')" @keydown="onModeTabKeydown('trash', $event)">{{webText('trashTab')}}</button></span>
            <span class="agent-web-workspace-tabs-spacer"></span>
            <button type="button" v-if="mode === 'changes'" [class]="!diffStaged ? 'is-active' : ''" @click="setDiffStaged(false)">{{webText('unstaged')}}</button>
            <button type="button" v-if="mode === 'changes'" [class]="diffStaged ? 'is-active' : ''" @click="setDiffStaged(true)">{{webText('staged')}}</button>
        </div>
        <ui-error-details class="agent-web-workspace-error" v-if="error" :title="webText('workspaceError')" :message="error" open="false"></ui-error-details>
        <div class="agent-web-workspace-body" v-if="mode === 'files'">
            <div class="agent-web-workspace-filter">
                <input type="search" autocomplete="off" spellcheck="false" [value]="treeFilter" #filterInput @keydown="onTreeFilterKeydown($event)"
                    [attr.aria-label]="webText('filterFilesPlaceholder')" placeholder="{{webText('filterFilesPlaceholder')}}"
                    @input="onTreeFilterInput($event)" />
                <button type="button" v-if="treeFilter" [attr.aria-label]="webText('clearFilter')" [attr.title]="webText('clearFilter')" @click="clearTreeFilter">✕</button>
            </div>
            <ui-scroll-view class="agent-web-workspace-tree" viewportRole="tree" :ariaLabel="webText('filesTab')" :keyboard="false" #fileTree @scrollAction="onTreeScroll">
                <div class="agent-web-workspace-results" role="group" v-if="filterActive">
                    <button type="button" class="agent-web-workspace-row" v-for="(path, pathIndex) in filterResults" role="treeitem" aria-level="1"
                        [attr.aria-selected]="path === selectedPath ? 'true' : 'false'" [attr.tabindex]="filterResultTabIndex(path, pathIndex)" [attr.data-workspace-filter-path]="path" @click="openFilterResult(path)" @contextmenu="openFilterResultMenu(path, $event)" @focus="rememberFilterFocus(path)" @keydown="onFilterResultKeydown(path, $event)">
                        <ui-file-icon class="agent-web-workspace-glyph" aria-hidden="true" :name="path"></ui-file-icon>
                        <span class="agent-web-workspace-name">{{displayPath(path)}}</span>
                    </button>
                    <label class="agent-web-workspace-note" v-if="filterLoading">{{webText('loading')}}</label>
                    <label class="agent-web-workspace-note" v-else-if="filterError">{{filterError}}</label>
                    <label class="agent-web-workspace-note" v-else-if="!filterResults.length">{{webText('filterNoMatches')}}</label>
                </div>
                <div class="agent-web-workspace-rows" role="group" v-else [attr.data-drop-target]="dropTargetPath === rootPath ? 'true' : null" @dragover="onRootDragOver($event)" @dragleave="onRootDragLeave($event)" @drop="onRootDrop($event)">
                    <div class="agent-web-workspace-inline" data-workspace-create="true" v-if="createOpen">
                        <input type="text" autocomplete="off" spellcheck="false" [value]="createPath" placeholder="{{createKind === 'folder' ? webText('folderPathPlaceholder') : webText('filePathPlaceholder')}}"
                            @input="updateCreatePath($event)" @keydown="onCreateKeydown($event)" />
                        <button type="button" @click="submitCreate">{{webText('create')}}</button>
                        <button type="button" @click="cancelCreate">✕</button>
                    </div>
                    <div class="agent-web-workspace-selection" v-if="selectedPaths.length">
                        <span>{{webText('selectedItems', { count: selectedPaths.length })}}</span>
                        <button type="button" @click="openBatchMove">{{webText('moveSelected')}}</button>
                        <button type="button" @click="clearSelection">✕</button>
                    </div>
                    <div class="agent-web-workspace-inline" v-if="batchMoveOpen">
                        <input type="text" autocomplete="off" spellcheck="false" [value]="batchMovePath"
                            placeholder="{{webText('moveSelectedPlaceholder')}}" @input="updateBatchMovePath($event)" @keydown="onBatchMoveKeydown($event)" />
                        <button type="button" [disabled]="batchMoving" @click="batchMove">{{batchMoving ? webText('moving') : webText('moveSelected')}}</button>
                        <button type="button" @click="cancelBatchMove">✕</button>
                    </div>
                    <div class="agent-web-workspace-inline" data-workspace-action="true" v-if="actionTarget && (renameOpen || moveOpen || deleteConfirm)">
                        <input type="text" autocomplete="off" spellcheck="false" v-if="renameOpen" [value]="renamePath" @input="updateRenamePath($event)" @keydown="onRenameKeydown($event)" />
                        <input type="text" autocomplete="off" spellcheck="false" v-else-if="moveOpen" [value]="movePath" @input="updateMovePath($event)" @keydown="onMoveKeydown($event)" />
                        <span class="agent-web-workspace-name" v-else>{{webText('deleteConfirmPrompt', { name: displayPath(actionTarget) })}}</span>
                        <button type="button" v-if="renameOpen" @click="renameFile">{{webText('rename')}}</button>
                        <button type="button" v-else-if="moveOpen" @click="moveFile">{{webText('move')}}</button>
                        <button type="button" class="is-danger" v-else @click="deleteFile">{{webText('confirmDelete')}}</button>
                        <button type="button" @click="cancelRowAction">✕</button>
                    </div>
                    <button type="button" class="agent-web-workspace-row" v-for="(row, rowIndex) in rows" trackBy="path" role="treeitem"
                        [class]="rowClass(row)" [style]="rowStyle(row.depth)"
                        [attr.aria-level]="row.depth + 1" [attr.aria-selected]="row.more ? null : (isSelected(row.path) || row.path === selectedPath ? 'true' : 'false')"
                        [attr.aria-expanded]="row.kind === 'directory' && !row.more ? row.expanded : null"
                        [attr.tabindex]="rowTabIndex(row, rowIndex)" [attr.data-workspace-path]="row.more ? null : row.path" [attr.draggable]="row.more ? null : 'true'" @click="activate(row)" @contextmenu="openRowMenu(row, $event)"
                        @dragstart="onRowDragStart(row, $event)" @dragover="onRowDragOver(row, $event)" @dragleave="onRowDragLeave(row, $event)" @drop="onRowDrop(row, $event)" @dragend="onRowDragEnd()" @focus="rememberTreeFocus(row)" @keydown="onRowKeydown(row, $event)">
                        <input type="checkbox" v-if="!row.more" [checked]="isSelected(row.path)" [attr.aria-label]="row.name" @click="toggleSelected(row, $event)" />
                        <span class="agent-web-workspace-glyph" aria-hidden="true" v-if="row.more">…</span>
                        <span class="agent-web-workspace-glyph" aria-hidden="true" v-else-if="row.kind === 'directory'">{{rowGlyph(row)}}</span>
                        <ui-file-icon class="agent-web-workspace-glyph" v-else :name="row.name"></ui-file-icon>
                        <span class="agent-web-workspace-name" v-if="!row.more">{{row.name}}</span>
                        <span class="agent-web-workspace-name" v-else>{{webText('showMore', { count: row.remaining })}}</span>
                    </button>
                    <label class="agent-web-workspace-note" v-if="!rows.length && !error">{{webText('loading')}}</label>
                </div>
            </ui-scroll-view>
            <section class="agent-web-workspace-preview" v-if="selectedPath">
                <div class="agent-web-workspace-editor-tabs" role="tablist" v-if="openTabs.length" [attr.aria-label]="webText('openFiles')">
                    <div class="agent-web-workspace-editor-tab" v-for="tab in openTabs" trackBy="path" [class]="tab.active ? 'is-active' : ''">
                        <button type="button" class="agent-web-workspace-editor-tab-main" role="tab" [attr.data-workspace-editor-tab]="tab.path"
                            [attr.aria-selected]="tab.active ? 'true' : 'false'" [attr.tabindex]="editorTabIndex(tab.path)" [attr.title]="tab.path"
                            @click="selectEditorTab(tab.path)" @keydown="onEditorTabKeydown(tab.path, $event)">
                            <ui-file-icon :name="tab.path"></ui-file-icon>
                            <span class="agent-web-workspace-editor-tab-label">{{tab.label}}</span>
                            <span class="agent-web-workspace-editor-tab-dirty" v-if="tab.dirty" aria-hidden="true">●</span>
                        </button>
                        <button type="button" class="agent-web-workspace-editor-tab-close" [attr.aria-label]="webText('closeTab')" @click="requestCloseEditorTab(tab.path, $event)">✕</button>
                    </div>
                </div>
                <div class="agent-web-workspace-close-confirm" v-if="pendingClosePath" role="alertdialog" [attr.aria-label]="webText('closeDirtyTabPrompt', { name: pendingCloseLabel })">
                    <span class="agent-web-workspace-close-confirm-text">{{webText('closeDirtyTabPrompt', { name: pendingCloseLabel })}}</span>
                    <button type="button" class="is-primary" [disabled]="saving" @click="saveAndCloseEditorTab">{{saving ? webText('saving') : webText('saveAndClose')}}</button>
                    <button type="button" class="is-danger" [disabled]="saving" @click="confirmDiscardCloseEditorTab">{{webText('discard')}}</button>
                    <button type="button" [disabled]="saving" @click="cancelCloseEditorTab">{{webText('cancel')}}</button>
                </div>
                <div class="agent-web-workspace-preview-head">
                    <ui-file-icon class="agent-web-workspace-path-icon" :name="selectedPath"></ui-file-icon><ui-truncated-text class="agent-web-workspace-path" :text="displayPath(selectedPath)" :title="selectedPath" :maxWidth="54"></ui-truncated-text>
                    <span class="agent-web-workspace-actions">
                        <button type="button" class="agent-web-workspace-diff" v-if="symbols.length && !editing" @click="toggleSymbols">{{webText('symbols')}}</button>
                        <button type="button" class="agent-web-workspace-diff" v-if="preview && !preview.binary && !editing" @click="startEdit">{{webText('edit')}}</button>
                        <button type="button" class="agent-web-workspace-diff is-primary" v-if="editing" @click="save">{{webText('save')}}</button>
                        <button type="button" class="agent-web-workspace-diff" v-if="editing" @click="cancelEdit">{{webText('cancel')}}</button>
                        <button type="button" class="agent-web-workspace-diff" v-if="!editing" @click="openRename">{{webText('rename')}}</button>
                        <button type="button" class="agent-web-workspace-diff" v-if="!editing" @click="openMove">{{webText('move')}}</button>
                        <button type="button" class="agent-web-workspace-diff is-danger" v-if="!editing" @click="requestDelete">{{deleteConfirm && !actionTarget ? webText('confirmDelete') : webText('delete')}}</button>
                        <button type="button" class="agent-web-workspace-diff" v-if="!editing" @click="openDiff">{{webText('diff')}}</button>
                    </span>
                </div>
                <div class="agent-web-workspace-inline" v-if="renameOpen && !actionTarget">
                    <input type="text" autocomplete="off" spellcheck="false" [value]="renamePath"
                        @input="updateRenamePath($event)" @keydown="onRenameKeydown($event)" />
                    <button type="button" @click="renameFile">{{webText('rename')}}</button>
                    <button type="button" @click="cancelRename">✕</button>
                </div>
                <div class="agent-web-workspace-inline" v-if="moveOpen && !actionTarget">
                    <input type="text" autocomplete="off" spellcheck="false" [value]="movePath"
                        @input="updateMovePath($event)" @keydown="onMoveKeydown($event)" />
                    <button type="button" @click="moveFile">{{webText('move')}}</button>
                    <button type="button" @click="cancelMove">✕</button>
                </div>
                <div class="agent-web-workspace-symbols" v-if="showSymbols && symbols.length && !editing">
                    <button type="button" v-for="symbol in symbols" trackBy="line" @click="jumpToSymbol(symbol)">
                        <span class="agent-web-workspace-symbol-kind">{{symbol.kind}}</span>
                        <span class="agent-web-workspace-symbol-name">{{symbol.name}}</span>
                        <span class="agent-web-workspace-symbol-line">{{symbol.line}}</span>
                    </button>
                </div>
                <agent-web-code-editor class="agent-web-workspace-editor" v-if="editing" :path="selectedPath" :value="draft"
                    :hint="webText('workspaceEditorHint')" @changeAction="updateDraft" @saveAction="save" @cancelAction="cancelEdit"></agent-web-code-editor>
                <agent-web-code-preview class="agent-web-workspace-content" v-else-if="preview && !preview.binary" #previewBody
                    :content="preview ? preview.content : ''" :path="selectedPath" @scrollAction="onPreviewScroll"></agent-web-code-preview>
                <label class="agent-web-workspace-note" v-if="preview && preview.binary">{{webText('binaryFile')}}</label>
                <label class="agent-web-workspace-note" v-if="preview && preview.truncated && !editing">{{webText('truncatedFile')}}</label>
                <label class="agent-web-workspace-note" v-if="previewLoading">{{webText('loading')}}</label>
            </section>
        </div>
        <div class="agent-web-workspace-body" v-else-if="mode === 'changes'">
            <div class="agent-web-workspace-tree" role="list">
                <button type="button" class="agent-web-workspace-row" v-for="change in changeFiles" trackBy="path"
                    [class]="change.path === selectedChangePath ? 'is-dir' : ''" @click="selectChange(change)">
                    <span class="agent-web-workspace-glyph">{{changeGlyph(change)}}</span>
                    <span class="agent-web-workspace-name">{{displayPath(change.path)}}</span>
                    <span class="agent-web-workspace-change-stat"><ui-diff-changes :changes="change"></ui-diff-changes></span>
                </button>
                <label class="agent-web-workspace-note" v-if="changesLoading">{{webText('loading')}}</label>
                <label class="agent-web-workspace-note" v-else-if="changes && !changes.available">{{webText('noGitRepo')}}</label>
                <label class="agent-web-workspace-note" v-else-if="changes && !changeFiles.length">{{webText('noChanges')}}</label>
            </div>
            <section class="agent-web-workspace-preview" v-if="selectedChange">
                <div class="agent-web-workspace-preview-head">
                    <span class="agent-web-workspace-hunk-actions">
                        <span class="agent-web-workspace-change-stat"><ui-diff-changes :changes="selectedChange"></ui-diff-changes></span>
                        <button type="button" class="agent-web-workspace-stage" @click="openSelectedFile">{{webText('openFile')}}</button>
                        <button type="button" class="agent-web-workspace-stage" v-if="!diffStaged" @click="stageSelectedFile">{{webText('stageFile')}}</button>
                        <button type="button" class="agent-web-workspace-stage" v-else @click="unstageSelectedFile">{{webText('unstageFile')}}</button>
                    </span>
                </div>
                <ui-collapsible className="agent-web-workspace-diff-group" :ariaLabel="selectedChange.path"
                    :open="diffGroupOpen" @toggleAction="onDiffGroupToggle">
                    <span slot="header" class="agent-web-workspace-diff-group-head">
                        <ui-file-icon class="agent-web-workspace-path-icon" :name="selectedChange.path"></ui-file-icon>
                        <ui-truncated-text class="agent-web-workspace-path" :text="selectedChange.path" :maxWidth="54"></ui-truncated-text>
                        <span class="agent-web-workspace-change-stat"><ui-diff-changes :changes="selectedChange"></ui-diff-changes></span>
                    </span>
                    <ui-scroll-view class="agent-web-workspace-diff-view" v-if="selectedChange.diff" #diffBody @scrollAction="onDiffScroll">
                        <div class="agent-web-workspace-diff-line is-{{line.tone}}" v-for="line in visibleDiffRows">
                            <span class="agent-web-workspace-diff-text">{{line.text}}</span>
                            <span class="agent-web-workspace-hunk-actions" v-if="line.hunkHeader">
                                <button type="button" class="agent-web-workspace-stage" aria-label="{{isHunkFolded(line.hunk) ? webText('expandHunk') : webText('collapseHunk')}}" @click="toggleHunkFold(line.hunk)">{{isHunkFolded(line.hunk) ? '▸' : '▾'}}</button>
                                <button type="button" class="agent-web-workspace-revert" v-if="!diffStaged" @click="requestRevert(line.hunk)">{{pendingRevertHunk === line.hunk ? webText('confirmRevert') : webText('revertHunk')}}</button>
                                <button type="button" class="agent-web-workspace-stage" @click="applyHunk(line.hunk)">{{diffStaged ? webText('unstageHunk') : webText('stageHunk')}}</button>
                            </span>
                        </div>
                    </ui-scroll-view>
                    <label class="agent-web-workspace-note" v-else>{{webText('untrackedFile')}}</label>
                </ui-collapsible>
            </section>
            <div class="agent-web-workspace-commit">
                <input type="text" autocomplete="off" spellcheck="false" [value]="commitMessage"
                    placeholder="{{webText('commitMessagePlaceholder')}}" @input="updateCommitMessage($event)" @keydown="onCommitKeydown($event)" />
                <button type="button" [disabled]="committing || !commitMessage.trim()" @click="commitChanges">{{committing ? webText('committing') : webText('commit')}}</button>
            </div>
            <label class="agent-web-workspace-note" v-if="commitResult">{{commitResult}}</label>
        </div>
        <div class="agent-web-workspace-body" v-else>
            <div class="agent-web-workspace-tree" role="list">
                <div class="agent-web-workspace-row" v-for="entry in trashEntries" trackBy="id">
                    <span class="agent-web-workspace-glyph">{{entry.kind === 'directory' ? '▸' : '▤'}}</span>
                    <span class="agent-web-workspace-name" [attr.title]="entry.originalPath">{{entry.name}}</span>
                    <span class="agent-web-workspace-change-stat">{{relativeTime(entry.deletedAt)}}</span>
                    <button type="button" class="agent-web-workspace-diff" [disabled]="trashBusy" @click="restoreTrashEntry(entry)">{{webText('restore')}}</button>
                    <button type="button" class="agent-web-workspace-diff is-danger" [disabled]="trashBusy" @click="requestPurge(entry)">{{purgeConfirm === entry.id ? webText('confirmDeleteForever') : webText('deleteForever')}}</button>
                </div>
                <label class="agent-web-workspace-note" v-if="trashLoading">{{webText('loading')}}</label>
                <label class="agent-web-workspace-note" v-else-if="!trashEntries.length">{{webText('trashEmpty')}}</label>
            </div>
            <div class="agent-web-workspace-commit" v-if="trashEntries.length">
                <button type="button" [disabled]="trashBusy" @click="requestEmptyTrash">{{emptyTrashConfirm ? webText('confirmEmptyTrash') : webText('emptyTrash')}}</button>
            </div>
            <label class="agent-web-workspace-note" v-if="trashMessage">{{trashMessage}}</label>
        </div>
        <ui-context-menu :open="rowMenuOpen" :x="rowMenuX" :y="rowMenuY" :items="rowMenuItems"
            @selectAction="rowMenuSelectAction" @closeAction="rowMenuCloseAction" :ariaLabel="webText('itemActions')"></ui-context-menu>
    </aside>
    `
})
export class AgentWebWorkspaceFilesComponent extends WorkspaceFilesTree implements OnInit, OnDestroy {
    @ViewChild('fileTree', ScrollViewComponent) protected fileTree?: ScrollViewComponent;
    @ViewChild('filterInput', ElementRef) private filterInput?: ElementRef;
    @ViewChild('previewBody', AgentWebCodePreviewComponent) private previewBody?: AgentWebCodePreviewComponent;
    @ViewChild('diffBody', ScrollViewComponent) private diffBody?: ScrollViewComponent;
    private scrollOffsets = new Map<string, number>();
    foldedHunks: ReadonlySet<string> = new Set();
    diffGroupOpen = true;
    private workspacePathValue = '';
    private workspaceInitialized = false;
    @Attribute() get workspacePath(): string { return this.workspacePathValue; }
    set workspacePath(value: string) {
        const next = String(value || '');
        if (next === this.workspacePathValue) return;
        this.workspacePathValue = next;
        if (this.workspaceInitialized) void this.reload();
    }
    private fileOpenHandler?: (path: string, line?: number) => void;
    expanded: string[] = [];
    entries: Record<string, AgentWebWorkspaceEntry[]> = {};
    mode: 'files' | 'changes' | 'trash' = 'files';
    changes: AgentWebWorkspaceDiff | undefined = undefined;
    changesLoading = false;
    diffStaged = false;
    selectedChangePath = '';
    pendingRevertHunk = '';
    commitMessage = '';
    committing = false;
    commitResult = '';
    error = '';
    readonly webTranslator: AgentWebTranslator;

    constructor(
        @Inject(AGENT_WEB_CONFIG) private readonly config: AgentWebConfig,
        private readonly workspaceService: AgentWebWorkspaceService,
        private readonly consoleHost: AgentWebConsoleHostService
    ) {
        super();
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
    }

    get rootPath(): string {
        return String(this.workspacePath || this.config.workspace || '').replace(/[\\/]+$/, '');
    }

    get webConfig(): AgentWebConfig {
        return this.config;
    }

    get rootLabel(): string {
        return workspaceBasename(this.rootPath) || this.webText('workspaceFiles');
    }

    get changeFiles(): AgentWebWorkspaceChange[] {
        return this.changes?.files || [];
    }

    get selectedChange(): AgentWebWorkspaceChange | undefined {
        return this.changeFiles.find(change => change.path === this.selectedChangePath);
    }

    get diffLines(): Array<{ text: string; tone: 'add' | 'del' | 'hunk' | 'meta' | 'context' }> {
        return this.diffRows.map(row => ({ text: row.text, tone: row.tone }));
    }

    get diffRows(): WorkspaceDiffRow[] {
        return buildWorkspaceDiffRows(this.selectedChange?.diff);
    }

    get visibleDiffRows(): WorkspaceDiffRow[] {
        let hunk = '';
        return this.diffRows.filter(row => {
            if (row.hunkHeader) {
                hunk = row.hunk;
                return true;
            }
            return !this.foldedHunks.has(hunk);
        });
    }

    isHunkFolded(hunk: string): boolean {
        return this.foldedHunks.has(hunk);
    }

    toggleHunkFold(hunk: string): void {
        const next = new Set(this.foldedHunks);
        if (next.has(hunk)) {
            next.delete(hunk);
        } else if (hunk) {
            next.add(hunk);
        }
        this.foldedHunks = next;
    }

    async onInit(): Promise<void> {
        const initialRoot = this.rootPath;
        this.fileOpenHandler = (path, line) => { void this.openFile(path, line); };
        this.consoleHost.fileOpenHandler = this.fileOpenHandler;
        await this.loadDirectory(initialRoot);
        if (initialRoot) {
            this.expanded = [initialRoot];
        }
        let restoredByReload = false;
        if (this.rootPath !== initialRoot) {
            await this.reload();
            restoredByReload = true;
        }
        this.workspaceInitialized = true;
        if (!restoredByReload) {
            await this.restoreWorkspaceEditorTabs();
        }
        const pending = this.consoleHost.pendingFile;
        const pendingLine = this.consoleHost.pendingFileLine;
        if (pending) {
            this.consoleHost.pendingFile = '';
            this.consoleHost.pendingFileLine = 0;
            await this.openFile(pending, pendingLine);
        }
    }

    onDestroy(): void {
        if (this.consoleHost.fileOpenHandler === this.fileOpenHandler) {
            this.consoleHost.fileOpenHandler = undefined;
        }
    }
    async reload(): Promise<void> {
        this.error = '';
        this.resetTreeState();
        this.entries = {};
        this.expanded = this.rootPath ? [this.rootPath] : [];
        this.resetEditorTabs();
        await this.loadDirectory(this.rootPath);
        await this.restoreWorkspaceEditorTabs();
        if (this.mode === 'changes') {
            await this.loadChanges();
        } else if (this.mode === 'trash') {
            await this.loadTrash();
        }
    }
    setMode(mode: 'files' | 'changes' | 'trash'): void {
        this.mode = mode;
        this.restoreScroll(() => this.fileTree, `tree:${mode}`);
        this.purgeConfirm = '';
        this.emptyTrashConfirm = false;
        this.trashMessage = '';
        if (mode === 'changes') {
            void this.loadChanges();
        } else if (mode === 'trash') {
            void this.loadTrash();
        }
    }

    async loadChanges(): Promise<void> {
        this.changesLoading = true;
        try {
            const changes = await this.workspaceService.diff(this.diffStaged);
            this.changes = changes;
            if (!changes.files.some(change => change.path === this.selectedChangePath)) {
                this.selectedChangePath = changes.files[0]?.path || '';
            }
            this.error = '';
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.changesLoading = false;
        }
    }

    setDiffStaged(staged: boolean): void {
        this.diffStaged = staged;
        this.selectedChangePath = '';
        void this.loadChanges();
    }

    selectChange(change: AgentWebWorkspaceChange): void {
        this.selectedChangePath = change.path;
        this.pendingRevertHunk = '';
        this.restoreScroll(() => this.diffBody, `changes:${change.path}`);
    }

    requestRevert(hunk: string): void {
        if (!hunk) return;
        if (this.pendingRevertHunk !== hunk) {
            this.pendingRevertHunk = hunk;
            return;
        }
        void this.revertHunk(hunk);
    }

    updateCommitMessage(event: Event): void {
        this.commitMessage = String((event.target as HTMLInputElement | null)?.value ?? '');
    }

    onCommitKeydown(event: KeyboardEvent): void {
        if (event.key === 'Enter') {
            event.preventDefault();
            void this.commitChanges();
        }
    }

    async commitChanges(): Promise<void> {
        const message = this.commitMessage.trim();
        if (!message || this.committing) return;
        this.committing = true;
        try {
            const result = await this.workspaceService.commit(message);
            this.commitMessage = '';
            this.commitResult = `${this.webText('committed')} ${result.hash}`.trim();
            await this.loadChanges();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.committing = false;
        }
    }

    openSelectedFile(): void {
        if (!this.selectedChange?.path) return;
        this.mode = 'files';
        void this.openFile(this.selectedChange.path);
    }

    async stageSelectedFile(): Promise<void> {
        if (!this.selectedChange?.path) return;
        try {
            await this.workspaceService.stageFile(this.selectedChange.path);
            await this.loadChanges();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    async unstageSelectedFile(): Promise<void> {
        if (!this.selectedChange?.path) return;
        try {
            await this.workspaceService.unstageFile(this.selectedChange.path);
            await this.loadChanges();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    async applyHunk(hunk: string): Promise<void> {
        if (!this.selectedChange?.path || !hunk) return;
        try {
            if (this.diffStaged) {
                await this.workspaceService.unstageHunk(this.selectedChange.path, hunk);
            } else {
                await this.workspaceService.stageHunk(this.selectedChange.path, hunk);
            }
            this.pendingRevertHunk = '';
            await this.loadChanges();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    async revertHunk(hunk: string): Promise<void> {
        if (!this.selectedChange?.path || !hunk) return;
        try {
            await this.workspaceService.revertHunk(this.selectedChange.path, hunk);
            this.pendingRevertHunk = '';
            await this.loadChanges();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    protected async loadDirectory(directory: string): Promise<void> {
        try {
            const entries = await this.workspaceService.list(directory);
            this.entries = { ...this.entries, [directory]: entries };
            this.error = '';
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    toggleSymbols(): void { this.showSymbols = !this.showSymbols; }

    jumpToSymbol(symbol: WorkspaceSymbol): void {
        this.showSymbols = false;
        if (this.previewBody?.scrollToLine) this.previewBody.scrollToLine(symbol.line);
        else scrollToWorkspaceSymbol(symbol);
    }

    private restorePreviewScroll(key: string): void {
        this.restoreScroll(() => this.previewBody, key);
    }

    onTreeScroll(position: [number, number]): void {
        this.rememberScroll(`tree:${this.mode}`, position);
    }

    onPreviewScroll(position: [number, number]): void {
        this.rememberScroll(`files:${this.selectedPath}`, position);
    }

    onDiffScroll(position: [number, number]): void {
        this.rememberScroll(`changes:${this.selectedChangePath}`, position);
    }

    onDiffGroupToggle(open: boolean): void {
        this.diffGroupOpen = open;
    }

    private rememberScroll(key: string, position: [number, number]): void {
        const top = Number(position?.[0] || 0);
        this.scrollOffsets.set(key, Math.max(0, top));
    }

    private restoreScroll(target: () => { scrollTop: number } | undefined, key: string): void {
        const top = this.scrollOffsets.get(key) || 0;
        void Promise.resolve().then(() => {
            const view = target();
            if (view) view.scrollTop = top;
        });
    }

    openDiff(): void {
        void this.consoleHost.command('/diff');
    }

    close(): void {
        this.consoleHost.filesOpen = false;
    }
}
