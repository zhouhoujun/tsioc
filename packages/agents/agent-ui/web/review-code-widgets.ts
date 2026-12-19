import type { EditorView } from '@codemirror/view';
import { createIconElement } from '@tsdi/components/ui/icon';
import type { CodeMirrorRuntime } from './workspace-code-editor';

export interface CommentCardModel {
    id: string;
    body: string;
    range: string;
    jumpLabel: string;
    editLabel: string;
    deleteLabel: string;
}

export interface SplitCellModel {
    side: 'old' | 'new';
    tone: string;
    line: string;
    text: string;
    selected: boolean;
    hasCell: boolean;
}

export interface SplitRowModel {
    tone: string;
    wide?: string;
    left?: SplitCellModel;
    right?: SplitCellModel;
}

export interface ReviewWidgetClasses {
    lineNumber: any;
    foldToggle: any;
    commentList: any;
    splitRow: any;
}

export function createReviewWidgetClasses(runtime: CodeMirrorRuntime): ReviewWidgetClasses {
    const WidgetBase = runtime.view.WidgetType;

    class LineNumberWidget extends WidgetBase {
        constructor(readonly text: string) { super(); }
        eq(other: LineNumberWidget): boolean { return other.text === this.text; }
        toDOM(view: EditorView): HTMLElement {
            const span = view.dom.ownerDocument.createElement('span');
            span.className = 'agent-web-review-line-number';
            span.textContent = this.text;
            return span;
        }
    }

    class FoldToggleWidget extends WidgetBase {
        constructor(readonly foldKey: string, readonly label: string) { super(); }
        eq(other: FoldToggleWidget): boolean {
            return other.foldKey === this.foldKey && other.label === this.label;
        }
        toDOM(view: EditorView): HTMLElement {
            const doc = view.dom.ownerDocument;
            const wrap = doc.createElement('div');
            wrap.className = 'agent-web-review-folded-context';
            const button = doc.createElement('button');
            button.className = 'agent-web-review-fold-toggle';
            button.type = 'button';
            button.setAttribute('data-fold-key', this.foldKey);
            const chevron = createIconElement(doc, 'chevron-right', { size: 'xs', className: 'agent-web-review-fold-chevron' });
            const text = doc.createElement('span');
            text.className = 'agent-web-review-fold-text';
            text.textContent = this.label;
            button.appendChild(chevron);
            button.appendChild(text);
            wrap.appendChild(button);
            return wrap;
        }
    }

    class CommentListWidget extends WidgetBase {
        constructor(readonly cards: CommentCardModel[], readonly key: string) { super(); }
        eq(other: CommentListWidget): boolean { return other.key === this.key; }
        toDOM(view: EditorView): HTMLElement {
            const doc = view.dom.ownerDocument;
            const wrap = doc.createElement('div');
            wrap.className = 'agent-web-review-inline-comments';
            for (const card of this.cards) {
                const item = doc.createElement('div');
                item.className = 'agent-web-review-line-comment';
                item.setAttribute('data-comment-id', card.id);
                const range = doc.createElement('button');
                range.className = 'agent-web-review-line-comment-range';
                range.type = 'button';
                range.setAttribute('aria-label', card.jumpLabel);
                range.setAttribute('data-comment-action', 'focus');
                range.setAttribute('data-comment-id', card.id);
                range.textContent = card.range;
                const body = doc.createElement('div');
                body.className = 'agent-web-review-line-comment-body';
                const comment = doc.createElement('div');
                comment.className = 'ui-line-comment';
                comment.setAttribute('role', 'group');
                comment.setAttribute('aria-label', card.body || card.range);
                comment.setAttribute('data-clickable', 'false');
                comment.setAttribute('tabindex', '-1');
                const commentBody = doc.createElement('div');
                commentBody.className = 'ui-line-comment-body';
                const commentText = doc.createElement('div');
                commentText.className = 'ui-line-comment-text';
                commentText.textContent = card.body;
                const actions = doc.createElement('div');
                actions.className = 'ui-line-comment-actions';
                commentBody.appendChild(commentText);
                comment.appendChild(commentBody);
                comment.appendChild(actions);
                body.appendChild(comment);
                const edit = doc.createElement('button');
                edit.className = 'agent-web-review-line-comment-edit';
                edit.type = 'button';
                edit.setAttribute('aria-label', card.editLabel);
                edit.setAttribute('data-comment-action', 'edit');
                edit.setAttribute('data-comment-id', card.id);
                edit.textContent = card.editLabel;
                const remove = doc.createElement('button');
                remove.className = 'agent-web-review-line-comment-delete';
                remove.type = 'button';
                remove.setAttribute('aria-label', card.deleteLabel);
                remove.setAttribute('data-comment-action', 'delete');
                remove.setAttribute('data-comment-id', card.id);
                remove.appendChild(createIconElement(doc, 'close', { size: 'xs' }));
                item.appendChild(range);
                item.appendChild(body);
                item.appendChild(edit);
                item.appendChild(remove);
                wrap.appendChild(item);
            }
            return wrap;
        }
    }

    class SplitRowWidget extends WidgetBase {
        constructor(readonly model: SplitRowModel, readonly key: string) { super(); }
        eq(other: SplitRowWidget): boolean { return other.key === this.key; }
        toDOM(view: EditorView): HTMLElement {
            const doc = view.dom.ownerDocument;
            const row = doc.createElement('div');
            row.className = `agent-web-review-split-row is-${this.model.tone}`;
            if (this.model.wide !== undefined) {
                const wide = doc.createElement('div');
                wide.className = `agent-web-review-split-wide is-${this.model.tone}`;
                wide.textContent = this.model.wide;
                row.appendChild(wide);
                return row;
            }
            for (const cellModel of [this.model.left, this.model.right]) {
                if (!cellModel) {
                    continue;
                }
                const cell = doc.createElement('div');
                const tone = cellModel.hasCell ? `is-${cellModel.tone}` : 'is-empty';
                cell.className = [
                    'agent-web-review-split-cell',
                    cellModel.side === 'old' ? 'is-old' : 'is-new',
                    tone,
                    cellModel.selected ? 'is-selected' : ''
                ].filter(Boolean).join(' ');
                cell.setAttribute('data-line', cellModel.line);
                cell.setAttribute('data-cell', cellModel.side);
                const number = doc.createElement('span');
                number.className = 'agent-web-review-line-number';
                number.textContent = cellModel.line;
                const text = doc.createElement('span');
                text.className = 'agent-web-review-line-text';
                text.textContent = cellModel.text;
                cell.appendChild(number);
                cell.appendChild(text);
                row.appendChild(cell);
            }
            return row;
        }
    }

    return {
        lineNumber: LineNumberWidget,
        foldToggle: FoldToggleWidget,
        commentList: CommentListWidget,
        splitRow: SplitRowWidget
    };
}

/**
 * Read-only CodeMirror 6 renderer for the Web review diff body.
 *
 * The review panel still owns the diff model, comments, folds and selection;
 * this host projects the visible rows into one CodeMirror document with line,
 * mark and widget decorations. Add/remove/hunk/context tones, `data-line`
 * anchors, fold toggles and inline comment cards live in decorations so
 * CodeMirror's native viewport handles large diffs without DOM slices.
 */
