export const AGENT_WORKSPACE_FILES_TEMPLATE = `    <aside class="agent-web-workspace" [attr.aria-label]="webText('workspaceFiles')">
        <ui-error-details class="agent-web-workspace-error" v-if="error" :title="webText('workspaceError')" :message="error" open="false"></ui-error-details>
        <div class="agent-web-workspace-body" v-if="mode === 'files'">
            <div class="agent-web-workspace-filter">
                <icon class="agent-web-workspace-filter-icon" name="search" size="sm" aria-hidden="true"></icon>
                <input type="search" autocomplete="off" spellcheck="false" [value]="treeFilter" #filterInput @keydown="onTreeFilterKeydown($event)"
                    [attr.aria-label]="webText('filterFilesPlaceholder')" placeholder="{{webText('filterFilesPlaceholder')}}"
                    @input="onTreeFilterInput($event)" />
                <button type="button" v-if="treeFilter" [attr.aria-label]="webText('clearFilter')" [attr.title]="webText('clearFilter')" @click="clearTreeFilter"><icon name="close" size="xs" aria-hidden="true"></icon></button>
            </div>
            <ui-scroll-view class="agent-web-workspace-tree" viewportRole="tree" :ariaLabel="webText('filesTab')" :keyboard="false" #fileTree @scrollAction="onTreeScroll">
                <div class="agent-web-workspace-results" role="group" v-if="filterActive" @contextmenu="openTreeMenu($event)">
                    <button type="button" class="agent-web-workspace-row" v-for="(path, pathIndex) in filterResults" role="treeitem" aria-level="1"
                        [attr.aria-selected]="path === selectedPath ? 'true' : 'false'" [attr.tabindex]="filterResultTabIndex(path, pathIndex)" [attr.data-workspace-filter-path]="path" @click="openFilterResult(path)" @contextmenu="openFilterResultMenu(path, $event)" @focus="rememberFilterFocus(path)" @keydown="onFilterResultKeydown(path, $event)">
                        <ui-file-icon class="agent-web-workspace-glyph" aria-hidden="true" :name="path"></ui-file-icon>
                        <span class="agent-web-workspace-name">{{displayPath(path)}}</span>
                    </button>
                    <label class="agent-web-workspace-note" v-if="filterLoading">{{webText('loading')}}</label>
                    <label class="agent-web-workspace-note" v-else-if="filterError">{{filterError}}</label>
                    <label class="agent-web-workspace-note" v-else-if="!filterResults.length">{{webText('filterNoMatches')}}</label>
                </div>
                <div class="agent-web-workspace-rows" role="group" v-else [attr.data-drop-target]="dropTargetPath === rootPath ? 'true' : null" @dragover="onRootDragOver($event)" @dragleave="onRootDragLeave($event)" @drop="onRootDrop($event)" @contextmenu="openTreeMenu($event)">
                    <div class="agent-web-workspace-inline" data-workspace-create="true" v-if="createOpen">
                        <input type="text" autocomplete="off" spellcheck="false" [value]="createPath" placeholder="{{createKind === 'folder' ? webText('folderPathPlaceholder') : webText('filePathPlaceholder')}}"
                            @input="updateCreatePath($event)" @keydown="onCreateKeydown($event)" />
                        <button type="button" @click="submitCreate">{{webText('create')}}</button>
                        <button type="button" @click="cancelCreate"><icon name="close" size="xs" aria-hidden="true"></icon></button>
                    </div>
                    <div class="agent-web-workspace-selection" v-if="selectedPaths.length">
                        <span>{{webText('selectedItems', { count: selectedPaths.length })}}</span>
                        <button type="button" @click="openBatchMove">{{webText('moveSelected')}}</button>
                        <button type="button" @click="clearSelection"><icon name="close" size="xs" aria-hidden="true"></icon></button>
                    </div>
                    <div class="agent-web-workspace-inline" v-if="batchMoveOpen">
                        <input type="text" autocomplete="off" spellcheck="false" [value]="batchMovePath"
                            placeholder="{{webText('moveSelectedPlaceholder')}}" @input="updateBatchMovePath($event)" @keydown="onBatchMoveKeydown($event)" />
                        <button type="button" [disabled]="batchMoving" @click="batchMove">{{batchMoving ? webText('moving') : webText('moveSelected')}}</button>
                        <button type="button" @click="cancelBatchMove"><icon name="close" size="xs" aria-hidden="true"></icon></button>
                    </div>
                    <div class="agent-web-workspace-inline" data-workspace-action="true" v-if="actionTarget && (renameOpen || moveOpen || deleteConfirm)">
                        <input type="text" autocomplete="off" spellcheck="false" v-if="renameOpen" [value]="renamePath" @input="updateRenamePath($event)" @keydown="onRenameKeydown($event)" />
                        <input type="text" autocomplete="off" spellcheck="false" v-else-if="moveOpen" [value]="movePath" @input="updateMovePath($event)" @keydown="onMoveKeydown($event)" />
                        <span class="agent-web-workspace-name" v-else>{{webText('deleteConfirmPrompt', { name: displayPath(actionTarget) })}}</span>
                        <button type="button" v-if="renameOpen" @click="renameFile">{{webText('rename')}}</button>
                        <button type="button" v-else-if="moveOpen" @click="moveFile">{{webText('move')}}</button>
                        <button type="button" class="is-danger" v-else @click="deleteFile">{{webText('confirmDelete')}}</button>
                        <button type="button" @click="cancelRowAction"><icon name="close" size="xs" aria-hidden="true"></icon></button>
                    </div>
                    <button type="button" class="agent-web-workspace-row" v-for="(row, rowIndex) in rows" trackBy="path" role="treeitem"
                        [class]="rowClass(row)" [style]="rowStyle(row.depth)"
                        [attr.aria-level]="row.depth + 1" [attr.aria-selected]="row.more ? null : (isSelected(row.path) || row.path === selectedPath ? 'true' : 'false')"
                        [attr.aria-expanded]="row.kind === 'directory' && !row.more ? row.expanded : null"
                        [attr.tabindex]="rowTabIndex(row, rowIndex)" [attr.data-workspace-path]="row.more ? null : row.path" [attr.draggable]="row.more ? null : 'true'" @click="activate(row)" @contextmenu="openRowMenu(row, $event)"
                        @dragstart="onRowDragStart(row, $event)" @dragover="onRowDragOver(row, $event)" @dragleave="onRowDragLeave(row, $event)" @drop="onRowDrop(row, $event)" @dragend="onRowDragEnd()" @focus="rememberTreeFocus(row)" @keydown="onRowKeydown(row, $event)">
                        <input type="checkbox" v-if="!row.more" [checked]="isSelected(row.path)" [attr.aria-label]="row.name" @click="toggleSelected(row, $event)" />
                        <span class="agent-web-workspace-glyph" aria-hidden="true" v-if="row.more"><icon name="more" size="sm"></icon></span>
                        <span class="agent-web-workspace-glyph" aria-hidden="true" v-else-if="row.kind === 'directory'"><icon [name]="row.expanded ? 'chevron-down' : 'chevron-right'" size="sm"></icon></span>
                        <ui-file-icon class="agent-web-workspace-glyph" v-else :name="row.name"></ui-file-icon>
                        <span class="agent-web-workspace-name" v-if="!row.more">{{row.name}}</span>
                        <span class="agent-web-workspace-name" v-else>{{webText('showMore', { count: row.remaining })}}</span>
                    </button>
                    <label class="agent-web-workspace-note" v-if="!rows.length && !error">{{webText('loading')}}</label>
                </div>
            </ui-scroll-view>
            <section class="agent-web-workspace-preview" v-if="selectedPath" @contextmenu="openPreviewMenu($event)">
                <div class="agent-web-workspace-close-confirm" v-if="pendingClosePath" role="alertdialog" [attr.aria-label]="webText('closeDirtyTabPrompt', { name: pendingCloseLabel })">
                    <span class="agent-web-workspace-close-confirm-text">{{webText('closeDirtyTabPrompt', { name: pendingCloseLabel })}}</span>
                    <button type="button" class="is-primary" [disabled]="saving" @click="saveAndCloseEditorTab">{{saving ? webText('saving') : webText('saveAndClose')}}</button>
                    <button type="button" class="is-danger" [disabled]="saving" @click="confirmDiscardCloseEditorTab">{{webText('discard')}}</button>
                    <button type="button" [disabled]="saving" @click="cancelCloseEditorTab">{{webText('cancel')}}</button>
                </div>
                <div class="agent-web-workspace-inline" v-if="renameOpen && !actionTarget">
                    <input type="text" autocomplete="off" spellcheck="false" [value]="renamePath"
                        @input="updateRenamePath($event)" @keydown="onRenameKeydown($event)" />
                    <button type="button" @click="renameFile">{{webText('rename')}}</button>
                    <button type="button" @click="cancelRename"><icon name="close" size="xs" aria-hidden="true"></icon></button>
                </div>
                <div class="agent-web-workspace-inline" v-if="moveOpen && !actionTarget">
                    <input type="text" autocomplete="off" spellcheck="false" [value]="movePath"
                        @input="updateMovePath($event)" @keydown="onMoveKeydown($event)" />
                    <button type="button" @click="moveFile">{{webText('move')}}</button>
                    <button type="button" @click="cancelMove"><icon name="close" size="xs" aria-hidden="true"></icon></button>
                </div>
                <div class="agent-web-workspace-inline" v-if="deleteConfirm && !actionTarget">
                    <span class="agent-web-workspace-name">{{webText('deleteConfirmPrompt', { name: displayPath(selectedPath) })}}</span>
                    <button type="button" class="is-danger" @click="deleteFile">{{webText('confirmDelete')}}</button>
                    <button type="button" @click="cancelRowDelete"><icon name="close" size="xs" aria-hidden="true"></icon></button>
                </div>
                <div class="agent-web-workspace-symbols" v-if="showSymbols && symbols.length && !editing">
                    <button type="button" v-for="symbol in symbols" trackBy="line" @click="jumpToSymbol(symbol)">
                        <span class="agent-web-workspace-symbol-kind">{{symbol.kind}}</span>
                        <span class="agent-web-workspace-symbol-name">{{symbol.name}}</span>
                        <span class="agent-web-workspace-symbol-line">{{symbol.line}}</span>
                    </button>
                </div>
                <agent-workspace-file-editor :component="editorComponent" class="agent-web-workspace-editor" v-if="editing" :path="selectedPath" :value="draft"
                    :hint="webText('workspaceEditorHint')" :saveLabel="webText('save')" :cancelLabel="webText('cancel')"
                    @changeAction="updateDraft" @saveAction="save" @cancelAction="cancelEdit"></agent-workspace-file-editor>
                <agent-workspace-file-preview :component="previewComponent" class="agent-web-workspace-content" v-else-if="preview && !preview.binary" #previewBody
                    :content="preview ? preview.content : ''" :path="selectedPath" @scrollAction="onPreviewScroll"></agent-workspace-file-preview>
                <label class="agent-web-workspace-note" v-if="preview && preview.binary">{{webText('binaryFile')}}</label>
                <label class="agent-web-workspace-note" v-if="preview && preview.truncated && !editing">{{webText('truncatedFile')}}</label>
                <label class="agent-web-workspace-note" v-if="previewLoading">{{webText('loading')}}</label>
            </section>
        </div>
        <div class="agent-web-workspace-body" v-else-if="mode === 'changes'">
            <div class="agent-web-workspace-tree" role="list" @contextmenu="openTreeMenu($event)">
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
                                <button type="button" class="agent-web-workspace-stage" aria-label="{{isHunkFolded(line.hunk) ? webText('expandHunk') : webText('collapseHunk')}}" @click="toggleHunkFold(line.hunk)"><icon [name]="isHunkFolded(line.hunk) ? 'chevron-right' : 'chevron-down'" size="sm"></icon></button>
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
            <div class="agent-web-workspace-tree" role="list" @contextmenu="openTreeMenu($event)">
                <div class="agent-web-workspace-row" v-for="entry in trashEntries" trackBy="id">
                    <span class="agent-web-workspace-glyph"><icon [name]="entry.kind === 'directory' ? 'folder' : 'file'" size="sm"></icon></span>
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
    `;
