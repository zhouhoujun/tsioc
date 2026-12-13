/**
 * Native text-selection keeping is DOM-generic, so it lives in
 * `@tsdi/components/html` alongside the other DOM behaviours (scroll
 * following, pager, overlay anchors). The facade keeps the transcript names
 * used by the web console and its tests.
 */
export {
    captureTextSelection as captureTranscriptSelection,
    restoreTextSelection as restoreTranscriptSelection,
    keepTextSelection as keepTranscriptSelection,
    type TextSelectionSnapshot as TranscriptSelectionSnapshot,
    type TextSelectionKeeper as TranscriptSelectionKeeper
} from '@tsdi/components/html';
