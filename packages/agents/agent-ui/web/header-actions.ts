import type { SplitButtonItem } from '@tsdi/components/ui/split-button';

/** Session header actions: Review is the primary action, diff/share live in its menu. */
export function buildReviewActionItems(text: (key: string) => string): SplitButtonItem[] {
    return [
        { id: 'review', label: text('review'), icon: 'layout-right' },
        { id: 'diff', label: text('diff'), icon: 'diff' },
        { id: 'share', label: text('share'), icon: 'external-link' }
    ];
}

export function runReviewActionItem(item: SplitButtonItem, run: (command: string) => void): void {
    run(item.id === 'diff' ? '/diff' : item.id === 'share' ? '/share' : '/review diff');
}
