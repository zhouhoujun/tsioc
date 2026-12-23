/**
 * Structured Markdown for the agent console transcript.
 *
 * Implementation is split by feature under `./markdown`:
 * model, inline, structure, blocks, code, table, spacing, parser. This file is
 * the stable facade for renderers/worker imports.
 */

export type {
    MarkdownTone,
    MarkdownToken,
    MarkdownLine,
    MarkdownTableData,
    MarkdownCodeData,
    MarkdownRenderOptions
} from './markdown/model';
export { MARKDOWN_TABLE_WIDTH } from './markdown/model';
export { renderMarkdownLines } from './markdown/parser';
export { flattenMarkdownLine } from './markdown/spacing';
export { tokenizeMarkdownInline } from './markdown/inline';
