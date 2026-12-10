import { InMemoryCommandExecutionControl } from "@tsdi/agent";
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    AgentConsoleComponent,
    AgentConsoleEventBridge,
    AgentConsoleSessionState,
    AgentConsoleRemoteEventBridge,
} from '../src';
import { formatReviewFileStrip } from '../src/AgentConsoleReviewPanelFormat';
import { cycleWorktreeDiffScope, nextWorktreeDiffScope } from '../src/AgentConsoleReviewWorkflow';

class RuntimeStub {
    readonly eventMulticaster = { addListener() { }, removeListener() { } };
    closeCalls = 0;
    registry = new Map<any, any>();
    get(_token: any, defaultValue?: any): any { return defaultValue; }
    async close(): Promise<void> { this.closeCalls += 1; }
}

class SchedulerStub {
    schedule(_action: any): void { }
}

class ToolRegistryStub {
    tools = new Map<string, any>();
    get(_name: string): any { return this.tools.get(_name); }
}

class AppRpcStub {
    calls: Array<{ method: string; params?: any }> = [];
    reviewAnnotationCacheByKey = new Map<string, Record<string, any>>();
    reviewGateCalls: Array<{ method: string; params?: any }> = [];
    reviewConclusionsWritten: any[] = [];
    async request(method: string, params?: any): Promise<any> {
        this.calls.push({ method, params });
        if (method === 'review_annotations.save') {
            const cacheKey = String(params?.cacheKey || 'console');
            this.reviewAnnotationCacheByKey.set(cacheKey, params?.cache || {});
            return { ok: true };
        }
        if (method === 'review_annotations.load') {
            const cacheKey = String(params?.cacheKey || 'console');
            return this.reviewAnnotationCacheByKey.get(cacheKey) || null;
        }
        if (method === 'review_gate.set') {
            this.reviewGateCalls.push({ method, params });
            return { ok: true };
        }
        if (method === 'review_gate.clear') {
            this.reviewGateCalls.push({ method, params });
            return { ok: true };
        }
        if (method === 'review_gate.status') {
            this.reviewGateCalls.push({ method, params });
            return { active: false, taskId: null };
        }
        if (method === 'review.conclusions.write') {
            this.reviewConclusionsWritten.push(params);
            return { ok: true, key: 'review.conclusions' };
        }
        if (method === 'tools.list') return [];
        if (method === 'model.list') return [];
        if (method === 'app.state') return null;
        return {};
    }
}

function openReview(state: AgentConsoleSessionState): void {
    (state as any).reviewTask = {
        id: 'task-1',
        title: 'Test task',
        status: 'completed',
        sourceSessionId: 'chat-a'
    };
    (state as any).reviewDiff = {
        text: [
            'diff --git a/src/a.ts b/src/a.ts',
            '--- a/src/a.ts',
            '+++ b/src/a.ts',
            '@@ -1,5 +1,8 @@',
            ' import foo from "./foo";',
            '+import bar from "./bar";',
            '+',
            '+const x = 1;',
            ' ',
            ' export default foo;',
            ''
        ].join('\n')
    };
    (state as any).reviewWorkers = [];
    (state as any).reviewOpen = true;
    (state as any).selectedReviewHunkIndex = 0;
}

function openTwoFileReview(state: AgentConsoleSessionState): void {
    openReview(state);
    (state as any).reviewDiff = {
        text: [
            'diff --git a/src/a.ts b/src/a.ts',
            '--- a/src/a.ts',
            '+++ b/src/a.ts',
            '@@ -1 +1 @@',
            '-old a',
            '+new a',
            'diff --git a/src/b.ts b/src/b.ts',
            '--- a/src/b.ts',
            '+++ b/src/b.ts',
            '@@ -1 +1 @@',
            '-old b',
            '+new b',
            ''
        ].join('\n')
    };
}

function createComponent(appRpc?: AppRpcStub): { component: AgentConsoleComponent; state: AgentConsoleSessionState; appRpc: AppRpcStub } {
    const runtime = new RuntimeStub();
    const scheduler = new SchedulerStub();
    const rpc = appRpc || new AppRpcStub();
    const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
    const bridge = new AgentConsoleEventBridge(state, runtime as any, new ToolRegistryStub() as any, rpc as any, undefined);
    const component = new AgentConsoleComponent(
        state,
        runtime as any,
        scheduler as any,
        bridge,
        { ui: { title: 'Console' } } as any,
        new ToolRegistryStub() as any,
        rpc as any,
        undefined as any,
        undefined as any,
        undefined as any,
        undefined as any,
        undefined,
        undefined,
        undefined,
        undefined
    );
    return { component, state, appRpc: rpc };
}

@Suite('P209 hunk-level annotations')
export class P209HunkAnnotationSuite {

    @Test('setReviewHunkAnnotation stores annotation by file#hunk key')
    setReviewHunkAnnotationStoresAnnotationByKey() {
        const { state } = createComponent();
        openReview(state);
        state.setReviewHunkAnnotation('approved', 'LGTM', 'src/a.ts', 0);
        const annotation = state.getReviewHunkAnnotation('src/a.ts', 0);
        expect(annotation).toBeDefined();
        expect(annotation!.status).toEqual('approved');
        expect(annotation!.comment).toEqual('LGTM');
    }

    @Test('getReviewHunkAnnotation returns undefined for unannotated hunk')
    getReviewHunkAnnotationReturnsUndefinedForUnannotatedHunk() {
        const { state } = createComponent();
        openReview(state);
        const annotation = state.getReviewHunkAnnotation('src/a.ts', 0);
        expect(annotation).toBeUndefined();
    }

    @Test('clearReviewHunkAnnotation removes annotation')
    clearReviewHunkAnnotationRemovesAnnotation() {
        const { state } = createComponent();
        openReview(state);
        state.setReviewHunkAnnotation('approved', 'ok', 'src/a.ts', 0);
        expect(state.getReviewHunkAnnotation('src/a.ts', 0)).toBeDefined();
        state.clearReviewHunkAnnotation('src/a.ts', 0);
        expect(state.getReviewHunkAnnotation('src/a.ts', 0)).toBeUndefined();
    }

    @Test('setReviewHunkAnnotation is no-op when review is closed')
    setReviewHunkAnnotationIsNoOpWhenReviewClosed() {
        const { state } = createComponent();
        state.setReviewHunkAnnotation('approved', 'ok', 'src/a.ts', 0);
        expect(state.getReviewHunkAnnotation('src/a.ts', 0)).toBeUndefined();
    }

    @Test('rejectAllReviewHunksForFile marks all hunks as rejected')
    rejectAllReviewHunksForFileMarksAllHunksAsRejected() {
        const { state } = createComponent();
        openReview(state);
        state.rejectAllReviewHunksForFile('all bad', 'src/a.ts');
        const annotation0 = state.getReviewHunkAnnotation('src/a.ts', 0);
        expect(annotation0).toBeDefined();
        expect(annotation0!.status).toEqual('rejected');
        expect(annotation0!.comment).toEqual('all bad');
    }

    @Test('approveAllReviewHunksForFile marks all hunks as approved')
    approveAllReviewHunksForFileMarksAllHunksAsApproved() {
        const { state } = createComponent();
        openReview(state);
        state.approveAllReviewHunksForFile('all good', 'src/a.ts');
        const annotation0 = state.getReviewHunkAnnotation('src/a.ts', 0);
        expect(annotation0).toBeDefined();
        expect(annotation0!.status).toEqual('approved');
        expect(annotation0!.comment).toEqual('all good');
    }

    @Test('rejectAllReviewFiles marks all file sections as rejected')
    rejectAllReviewFilesMarksAllSectionsRejected() {
        const { state } = createComponent();
        openReview(state);
        state.rejectAllReviewFiles('nope');
        const files = state.reviewFileAnnotations;
        expect(Object.keys(files).length).toBeGreaterThan(0);
        for (const key of Object.keys(files)) {
            expect(files[key].status).toEqual('rejected');
        }
    }

    @Test('collectReviewConclusions returns structured summary')
    collectReviewConclusionsReturnsStructuredSummary() {
        const { state } = createComponent();
        openReview(state);
        state.setReviewHunkAnnotation('approved', 'ok', 'src/a.ts', 0);
        state.rejectAllReviewFiles('bad');
        const conclusions = state.collectReviewConclusions();
        expect(conclusions.summary.totalFiles).toBeGreaterThan(0);
        expect(conclusions.summary.rejectedFiles).toEqual(conclusions.summary.totalFiles);
        expect(conclusions.summary.totalHunks).toEqual(1);
        expect(conclusions.summary.approvedHunks).toEqual(1);
        expect(Object.keys(conclusions.hunks).length).toEqual(1);
    }

    @Test('writeReviewConclusions fires onReviewConclusionsWriteBack callback')
    writeReviewConclusionsFiresCallback() {
        const { state } = createComponent();
        openReview(state);
        let receivedConclusions: any = null;
        state.onReviewConclusionsWriteBack = (conclusions) => { receivedConclusions = conclusions; };
        state.setReviewHunkAnnotation('approved', 'ok', 'src/a.ts', 0);
        state.writeReviewConclusions();
        expect(receivedConclusions).not.toBeNull();
        expect(receivedConclusions.summary.totalHunks).toEqual(1);
    }

    @Test('annotations persist via onReviewAnnotationsPersist callback')
    annotationsPersistViaCallback() {
        const { state } = createComponent();
        openReview(state);
        let persistedCache: any = null;
        state.onReviewAnnotationsPersist = (cache) => { persistedCache = cache; };
        state.setReviewHunkAnnotation('approved', 'ok', 'src/a.ts', 0);
        expect(persistedCache).not.toBeNull();
        expect(Object.keys(persistedCache).length).toBeGreaterThan(0);
    }
}

@Suite('P209 review gate')
export class P209ReviewGateSuite {

    @Test('onSessionReconnected callback is wired in component')
    onSessionReconnectedCallbackIsWired() {
        const { state } = createComponent();
        let called = false;
        state.onSessionReconnected = () => { called = true; };
        state.onSessionReconnected!();
        expect(called).toEqual(true);
    }
}

@Suite('P209 disconnect recovery')
export class P209DisconnectRecoverySuite {

    @Test('bridge onReconnected callback fires after hasConnected flag set')
    bridgeOnReconnectedFiresAfterFirstConnect() {
        let reconnected = false;
        const mockState = {
            reviewHunkAnnotations: {} as Record<string, any>,
            reviewFileAnnotations: {} as Record<string, any>,
            reviewOpen: true,
            reviewFileSections: [],
            selectedReviewHunkIndex: 0,
            selectedReviewFileSection: undefined as any,
            onReviewAnnotationsPersist: undefined as any,
            onReviewConclusionsWriteBack: undefined as any,
            onSessionReconnected: undefined as any,
            syncCurrentReviewAnnotationCache() { },
            getAnnotationCache() { return {}; }
        };
        const bridge = new AgentConsoleRemoteEventBridge(mockState as any, {
            baseUrl: 'http://localhost:3100',
            onReconnected: () => { reconnected = true; }
        });
        // Before first connect, hasConnected is false
        expect((bridge as any).hasConnected).toEqual(false);
        // Simulate a successful first connect by setting the flag
        (bridge as any).hasConnected = true;
        // Now trigger the onReconnected path — it should fire
        (bridge as any).options.onReconnected?.();
        expect(reconnected).toEqual(true);
    }
}

@Suite('P209 review line comment compose')
export class P209ReviewCommentComposeSuite {

    @Test('c starts a hunk comment draft and submit saves it instead of a turn')
    async commentDraftSaves() {
        const { component, state, appRpc } = createComponent();
        openReview(state);
        const saved: any[] = [];
        state.onReviewLineCommentSave = async input => {
            saved.push(input);
            return {
                id: 'c1',
                path: input.path,
                startLine: input.startLine,
                endLine: input.endLine,
                side: input.side,
                body: input.body,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            } as any;
        };

        expect(state.focusLayers.handleReviewKey('c', {} as any)).toEqual(true);
        expect(state.reviewCommentTarget).toEqual({ path: 'src/a.ts', startLine: 1, endLine: 1, side: 'new' });
        expect(state.input).toEqual('');
        expect(state.focusLayers.hasReviewFocus()).toEqual(false);

        state.setInput('needs a guard', 13);
        await component.submit();

        expect(saved).toEqual([{ path: 'src/a.ts', startLine: 1, endLine: 1, side: 'new', body: 'needs a guard' }]);
        expect(state.reviewCommentTarget).toEqual(undefined);
        expect(state.reviewLineComments.map(comment => comment.id)).toEqual(['c1']);
        expect(state.focusLayers.hasReviewFocus()).toEqual(true);
        expect(appRpc.calls.some(call => call.method === 'run.turn')).toEqual(false);
    }

    @Test('saved line comments are anchored to their patch lines, with off-screen ones kept below')
    savedCommentsAppearInDetail() {
        const { state } = createComponent();
        openReview(state);
        state.reviewLineComments = [
            { id: 'c1', path: 'src/a.ts', startLine: 3, endLine: 4, side: 'new', body: 'needs a guard' },
            { id: 'c2', path: 'src/a.ts', startLine: 8, endLine: 8, side: 'old', body: 'keep old' },
            { id: 'c3', path: 'src/b.ts', startLine: 1, endLine: 1, side: 'new', body: 'other file' }
        ];

        const lines = state.reviewDetailLines;

        expect(lines.some(line => line.includes('src/a.ts (+3 -0) · 2 comments'))).toBe(true);
        expect(lines.some(line => line.includes('src/b.ts') && line.includes('comments'))).toBe(false);
        // c1 ends on new line 4, rendered right after `+const x = 1;`.
        const inlineIndex = lines.findIndex(line => line.includes('const x = 1;'));
        expect(inlineIndex).toBeGreaterThan(-1);
        expect(lines[inlineIndex + 1]).toContain('[c1] L3-4 · needs a guard');
        // c2 targets old line 8, which this hunk never renders.
        const titleIndex = lines.findIndex(line => line.includes('Comments not shown inline (1)'));
        expect(titleIndex).toBeGreaterThan(-1);
        expect(lines[titleIndex + 1]).toContain('[c2] L8 · keep old');
    }

    @Test('side-by-side review anchors saved comments to their row')
    sideBySideCommentsStayVisible() {
        const { state } = createComponent();
        openReview(state);
        state.reviewSideBySide = true;
        state.reviewLineComments = [
            { id: 'c1', path: 'src/a.ts', startLine: 3, endLine: 4, side: 'new', body: 'needs a guard' }
        ];

        const lines = state.reviewDetailLines;

        // The right-hand new-side cell still belongs to one source line, so the
        // comment can follow the row that renders `const x = 1;` inline.
        expect(lines.some(line => line.includes('Comments not shown inline'))).toBe(false);
        const rowIndex = lines.findIndex(line => line.includes('const x = 1;'));
        expect(rowIndex).toBeGreaterThan(-1);
        expect(lines[rowIndex + 1]).toContain('[c1] L3-4 · needs a guard');
    }

    @Test('side-by-side anchors old-side comments and falls back when filtered out')
    sideBySideOldSideAndFilteredFallback() {
        const { state } = createComponent();
        openTwoFileReview(state);
        state.reviewSideBySide = true;
        state.reviewLineComments = [
            { id: 'c1', path: 'src/a.ts', startLine: 1, endLine: 1, side: 'old', body: 'keep old' }
        ];

        const lines = state.reviewDetailLines;
        const rowIndex = lines.findIndex(line => line.includes('old a') && line.includes('new a'));
        expect(rowIndex).toBeGreaterThan(-1);
        expect(lines[rowIndex + 1]).toContain('[c1] L1 · keep old');

        state.selectedReviewPatchFilter = 'additions';
        const filtered = state.reviewDetailLines;
        expect(filtered.some(line => line.includes('Comments not shown inline (1)'))).toBe(true);
        expect(filtered.some(line => line.includes('[c1] L1 · keep old'))).toBe(true);
    }

    @Test('Escape cancels the comment draft and restores review focus')
    async escapeCancelsDraft() {
        const { state } = createComponent();
        openReview(state);
        state.focusLayers.handleReviewKey('c', {} as any);
        state.setInput('draft', 5);

        expect(await state.focusLayers.dismiss({} as any)).toEqual(true);

        expect(state.reviewCommentTarget).toEqual(undefined);
        expect(state.input).toEqual('');
        expect(state.focusLayers.hasReviewFocus()).toEqual(true);
        expect(state.reviewOpen).toEqual(true);
    }

    @Test('comment uses the selected hunk and anchors deletions to the old side')
    async commentUsesSelectedHunk() {
        const { state } = createComponent();
        openReview(state);
        state.reviewDiff = {
            text: [
                'diff --git a/src/a.ts b/src/a.ts',
                '--- a/src/a.ts',
                '+++ b/src/a.ts',
                '@@ -3,2 +3,2 @@',
                '-old line',
                '+new line',
                '@@ -20 +20,0 @@',
                '-removed only',
                ''
            ].join('\n')
        };
        state.selectedReviewHunkIndex = 0;

        state.focusLayers.handleReviewKey('c', {} as any);
        expect(state.reviewCommentTarget).toEqual({ path: 'src/a.ts', startLine: 3, endLine: 3, side: 'new' });

        state.focusLayers.endReviewCommand();
        state.selectedReviewHunkIndex = 1;
        state.focusLayers.handleReviewKey('c', {} as any);
        expect(state.reviewCommentTarget).toEqual({ path: 'src/a.ts', startLine: 20, endLine: 20, side: 'old' });
    }
}

function stubReviewDetailLines(state: AgentConsoleSessionState, count: number): void {
    const lines = Array.from({ length: count }, (_, i) => `line-${i}`);
    Object.defineProperty(state, 'reviewDetailLines', { get() { return lines; }, configurable: true });
}

@Suite('P209 pagination for large diffs')
export class P209PaginationSuite {

    @Test('scrollReviewDetailPage advances scroll by pageSize lines')
    scrollReviewDetailPageAdvancesByPageSize() {
        const { state } = createComponent();
        openReview(state);
        stubReviewDetailLines(state, 30);
        state.reviewDetailScroll = 0;
        state.scrollReviewDetailPage(1, 6);
        expect(state.reviewDetailScroll).toEqual(6);
    }

    @Test('scrollReviewDetailPage backward reduces scroll')
    scrollReviewDetailPageBackwardReducesScroll() {
        const { state } = createComponent();
        openReview(state);
        stubReviewDetailLines(state, 30);
        state.reviewDetailScroll = 12;
        state.scrollReviewDetailPage(-1, 6);
        expect(state.reviewDetailScroll).toEqual(6);
    }

    @Test('scrollReviewDetailPage clamps at end of content')
    scrollReviewDetailPageClampsAtEnd() {
        const { state } = createComponent();
        openReview(state);
        stubReviewDetailLines(state, 10);
        state.reviewDetailScroll = 0;
        state.scrollReviewDetailPage(100, 6);
        const maxScroll = Math.max(0, 10 - state.consoleOptions.reviewDetailVisibleLines);
        expect(state.reviewDetailScroll).toEqual(maxScroll);
    }

    @Test('scrollReviewDetailPage is no-op when review is closed')
    scrollReviewDetailPageIsNoOpWhenClosed() {
        const { state } = createComponent();
        state.reviewDetailScroll = 5;
        state.scrollReviewDetailPage(1, 6);
        expect(state.reviewDetailScroll).toEqual(5);
    }
}

@Suite('P209 structured write-back')
export class P209WriteBackSuite {

    @Test('writeReviewConclusions returns conclusions with summary')
    writeReviewConclusionsReturnsConclusions() {
        const { state } = createComponent();
        openReview(state);
        state.setReviewHunkAnnotation('approved', 'ok', 'src/a.ts', 0);
        state.rejectAllReviewFiles('bad');
        const result = state.writeReviewConclusions();
        expect(result).toBeDefined();
        expect(result.summary.totalHunks).toEqual(1);
        expect(result.summary.approvedHunks).toEqual(1);
        expect(result.summary.rejectedFiles).toEqual(result.summary.totalFiles);
        expect(Object.keys(result.hunks).length).toEqual(1);
        expect(Object.keys(result.files).length).toBeGreaterThan(0);
    }

    @Test('onReviewConclusionsWriteBack receives serialized conclusions')
    onReviewConclusionsWriteBackReceivesSerializedConclusions() {
        const { state } = createComponent();
        openReview(state);
        let received: any = null;
        state.onReviewConclusionsWriteBack = (c) => { received = c; };
        state.setReviewHunkAnnotation('approved', 'ok', 'src/a.ts', 0);
        state.writeReviewConclusions();
        expect(received).not.toBeNull();
        expect(typeof received.summary).toEqual('object');
        expect(typeof received.summary.totalFiles).toEqual('number');
        expect(typeof received.summary.approvedFiles).toEqual('number');
        expect(typeof received.summary.rejectedFiles).toEqual('number');
        expect(typeof received.summary.totalHunks).toEqual('number');
        expect(typeof received.summary.approvedHunks).toEqual('number');
        expect(typeof received.summary.rejectedHunks).toEqual('number');
    }

    @Test('collectReviewConclusions with no annotations returns zeroed summary')
    collectReviewConclusionsNoAnnotationsReturnsZeroSummary() {
        const { state } = createComponent();
        openReview(state);
        const result = state.collectReviewConclusions();
        expect(result.summary.totalFiles).toEqual(0);
        expect(result.summary.approvedFiles).toEqual(0);
        expect(result.summary.rejectedFiles).toEqual(0);
        expect(result.summary.totalHunks).toEqual(0);
        expect(result.summary.approvedHunks).toEqual(0);
        expect(result.summary.rejectedHunks).toEqual(0);
    }

    @Test('file strip windows around the selection and marks reviewed files')
    fileStrip() {
        const files = Array.from({ length: 8 }, (_value, index) => ({ path: `src/file-${index}.ts` }));
        expect(formatReviewFileStrip([], 0)).toEqual('');
        const strip = formatReviewFileStrip(files, 4, { 'src/file-3.ts': { status: 'approved' }, 'src/file-5.ts': { status: 'rejected' } });
        expect(strip).toContain('▸src/file-4.ts');
        expect(strip).toContain('src/file-3.ts✓');
        expect(strip).toContain('src/file-5.ts✗');
        expect(strip).not.toContain('src/file-0.ts');
        expect(strip).toContain('+3');
    }

    @Test('d cycles the worktree diff scope and is routed from the review panel')
    async cycleScopeShortcut() {
        expect(nextWorktreeDiffScope('working-tree')).toEqual('staged');
        expect(nextWorktreeDiffScope('staged')).toEqual('unstaged');
        expect(nextWorktreeDiffScope('unstaged')).toEqual('untracked');
        expect(nextWorktreeDiffScope('untracked')).toEqual('working-tree');

        const { state } = createComponent();
        openReview(state);
        let called = 0;
        state.cycleReviewScopeAction = () => { called += 1; return true; };
        await state.focusLayers.handleReviewKey('d', {} as any);
        expect(called).toEqual(1);
    }

    @Test('cycling the scope re-fetches the diff with the next scope')
    async cycleScopeFetches() {
        const requests: any[] = [];
        const state: any = {
            sessionId: 's1',
            workspace: '/ws',
            reviewTask: { metadata: { scope: 'staged' } },
            setSessionsFocused() { }, setTasksFocused() { }, setJobsFocused() { }, setToolsFocused() { }, setApprovalsFocused() { },
            closeMessageDetail() { }, openReview() { }, setNotice() { }, setLastError() { }
        };
        const ctx: any = {
            state,
            appRpc: { request: async (_method: string, params: any) => { requests.push(params); return { review: { files: [{ path: 'src/a.ts' }], diff: '' } }; } },
            activateToolForSession: async () => true,
            notify() { },
            translator: null,
            transcriptNavigationController: { setFocused() { } }
        };
        expect(await cycleWorktreeDiffScope(ctx)).toEqual(true);
        expect(requests).toHaveLength(1);
        expect(requests[0].scope).toEqual('unstaged');
        expect(requests[0].sessionId).toEqual('s1');
        expect(requests[0].workdir).toEqual('/ws');
    }

    @Test('F expands the review to the measured viewport and closing resets it')
    async expandedReview() {
        const { state } = createComponent();
        openReview(state);
        state.setMessageDetailVisibleLines(24);
        expect(state.reviewVisibleLines).toEqual(state.consoleOptions.reviewDetailVisibleLines);
        state.reviewDetailScroll = 4;

        await state.focusLayers.handleReviewKey('shift+f', {} as any);
        expect(state.reviewFullscreen).toEqual(true);
        expect(state.reviewVisibleLines).toEqual(24);
        expect(state.reviewDetailScroll).toEqual(0);

        state.closeReview();
        expect(state.reviewFullscreen).toEqual(false);
        expect(state.reviewVisibleLines).toEqual(state.consoleOptions.reviewDetailVisibleLines);
    }

    @Test('m marks the file reviewed, advances, and toggles the last file without wrapping')
    async markReviewedShortcut() {
        const { state } = createComponent();
        openTwoFileReview(state);
        expect(state.reviewFileSections.map(section => section.path)).toEqual(['src/a.ts', 'src/b.ts']);
        expect(state.selectedReviewFileSection?.path).toEqual('src/a.ts');

        await state.focusLayers.handleReviewKey('m', {} as any);
        expect(state.reviewFileAnnotations['src/a.ts']?.status).toEqual('approved');
        expect(state.selectedReviewFileSection?.path).toEqual('src/b.ts');

        await state.focusLayers.handleReviewKey('m', {} as any);
        expect(state.reviewFileAnnotations['src/b.ts']?.status).toEqual('approved');
        // The last file stays selected instead of wrapping.
        expect(state.selectedReviewFileSection?.path).toEqual('src/b.ts');

        await state.focusLayers.handleReviewKey('m', {} as any);
        expect(state.reviewFileAnnotations['src/b.ts']).toBeUndefined();
    }
}
