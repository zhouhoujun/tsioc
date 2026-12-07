export function reviewLineTone(text: string): 'add' | 'remove' | 'hunk' | 'meta' | 'context' {
    if (text.startsWith('@@')) return 'hunk';
    if (/^(\+\+\+ |--- |diff --git |index |new file mode |deleted file mode |rename (from|to) )/.test(text)) return 'meta';
    if (text.startsWith('+')) return 'add';
    if (text.startsWith('-')) return 'remove';
    return 'context';
}
