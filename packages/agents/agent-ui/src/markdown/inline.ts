import type { AgentConsoleMarkdownToken, AgentConsoleMarkdownTone } from './model';

/**
 * Inline Markdown: images, links, strong, strikethrough, code spans, emphasis.
 * Order matters: most specific construct first; `_` emphasis is guarded so
 * snake_case identifiers survive.
 */
const INLINE_MARKDOWN_RE = /!\[([^\]]*)\]\(([^)]+)\)|\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|(?<![A-Za-z0-9\u4e00-\u9fff])__([^_]+)__(?![A-Za-z0-9\u4e00-\u9fff])|~~([^~]+)~~|`([^`]+)`|\*([^*]+)\*|(?<![A-Za-z0-9\u4e00-\u9fff])_([^_]+)_(?![A-Za-z0-9\u4e00-\u9fff])/g;

/**
 * Only render anchors for schemes that cannot execute script. Terminal output
 * can echo arbitrary model text, so `javascript:`/`data:`/`vbscript:` links
 * stay plain text instead of becoming clickable.
 */
export function sanitizeMarkdownHref(value: string): string | undefined {
    const href = String(value || '').trim();
    if (!href || /[\u0000-\u001f\u007f]/.test(href)) {
        return undefined;
    }
    if (href.startsWith('#') || href.startsWith('/') || href.startsWith('./') || href.startsWith('../')) {
        return href;
    }
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href)?.[1]?.toLowerCase();
    return scheme === 'http' || scheme === 'https' || scheme === 'mailto' ? href : undefined;
}

/** Image sources additionally allow inline raster data URLs; script vectors do not. */
export function sanitizeMarkdownImageSrc(value: string): string | undefined {
    const src = String(value || '').trim();
    if (!src || /[\u0000-\u001f\u007f]/.test(src)) {
        return undefined;
    }
    if (src.startsWith('/') || src.startsWith('./') || src.startsWith('../')) {
        return src;
    }
    if (/^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i.test(src)) {
        return src;
    }
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(src)?.[1]?.toLowerCase();
    return scheme === 'http' || scheme === 'https' ? src : undefined;
}

export function tokenizeMarkdownInline(value: string, baseTone?: AgentConsoleMarkdownTone): AgentConsoleMarkdownToken[] {
    const input = String(value || '');
    if (!input) {
        return [];
    }
    const tokens: AgentConsoleMarkdownToken[] = [];
    let lastIndex = 0;
    INLINE_MARKDOWN_RE.lastIndex = 0;
    let match = INLINE_MARKDOWN_RE.exec(input);
    while (match) {
        if (match.index > lastIndex) {
            tokens.push({
                text: input.slice(lastIndex, match.index),
                tone: baseTone
            });
        }
        if (match[1] !== undefined) {
            const alt = match[1] || 'image';
            const src = sanitizeMarkdownImageSrc(match[2] || '');
            tokens.push({
                text: alt,
                tone: 'accent',
                ...(src ? { image: { src, alt: match[1] || '' } } : {})
            });
        } else if (match[3] !== undefined) {
            const href = sanitizeMarkdownHref(match[4] || '');
            tokens.push({
                text: match[3] || match[4] || '',
                tone: 'link',
                ...(href ? { href } : {})
            });
        } else if (match[5] !== undefined || match[6] !== undefined) {
            tokens.push({
                text: match[5] || match[6] || '',
                tone: 'strong'
            });
        } else if (match[7] !== undefined) {
            tokens.push({
                text: match[7],
                tone: 'strike'
            });
        } else if (match[8] !== undefined) {
            tokens.push({
                text: match[8],
                tone: 'inline-code'
            });
        } else if (match[9] !== undefined || match[10] !== undefined) {
            tokens.push({
                text: match[9] || match[10] || '',
                tone: baseTone === 'quote' ? 'quote' : 'emphasis'
            });
        }
        lastIndex = match.index + match[0].length;
        match = INLINE_MARKDOWN_RE.exec(input);
    }
    if (lastIndex < input.length) {
        tokens.push({
            text: input.slice(lastIndex),
            tone: baseTone
        });
    }
    return tokens.length ? tokens : [{ text: input, tone: baseTone }];
}
