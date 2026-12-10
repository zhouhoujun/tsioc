/**
 * Display-width helpers are renderer-neutral; keep a single implementation in
 * `@tsdi/components/ui` for agent-ui, console and web chrome.
 */
export {
    fitByDisplayWidth,
    getDisplayWidth,
    isWideCodePoint,
    padByDisplayWidth,
    sliceByDisplayWidth
} from '@tsdi/components/ui/display-width';
