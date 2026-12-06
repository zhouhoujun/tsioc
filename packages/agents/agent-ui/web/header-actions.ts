import type { SplitButtonItem } from '@tsdi/components/common/split-button';

/** Session header actions: Review is the primary action, diff/share live in its menu. */
export function buildReviewActionItems(text: (key: string) => string): SplitButtonItem[] {
    return [
        { id: 'review', label: text('review') },
        { id: 'diff', label: text('diff') },
        { id: 'share', label: text('share') }
    ];
}

export function runReviewActionItem(item: SplitButtonItem, run: (command: string) => void): void {
    run(item.id === 'diff' ? '/diff' : item.id === 'share' ? '/share' : '/review diff');
}
