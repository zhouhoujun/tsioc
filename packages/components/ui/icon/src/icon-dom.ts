import { ICON_SVG_NAMESPACE, type IconSize } from './icon.types';
import { iconGlyphText, iconPathAttributes } from './icon-library';
import { installIconStyles } from './icon.styles';

const SIZES: readonly IconSize[] = ['xs', 'sm', 'md', 'lg'];

export interface IconElementOptions {
    size?: IconSize;
    label?: string;
    glyph?: string | null;
    strokeWidth?: number | string;
    className?: string;
}

/**
 * Create the same string-free icon node the `IconDirective` paints, for DOM
 * owners that build nodes imperatively (for example CodeMirror widgets).
 *
 * The returned host carries the `tsdi-icon` skin classes, the vector SVG and
 * the text-renderer glyph fallback, and installs the shared icon stylesheet.
 */
export function createIconElement(
    doc: Document,
    name?: string | null,
    options: IconElementOptions = {}
): HTMLElement {
    const size = options.size && SIZES.includes(options.size) ? options.size : 'sm';
    const label = options.label || '';
    const el = doc.createElement('span');
    const classes = ['tsdi-icon', `tsdi-icon-${size}`];
    if (options.className) {
        classes.push(...options.className.split(/\s+/).filter(Boolean));
    }
    el.setAttribute('class', classes.join(' '));
    el.setAttribute('data-icon', name ? String(name) : '');
    el.setAttribute('role', label ? 'img' : 'presentation');
    el.setAttribute('aria-hidden', label ? 'false' : 'true');
    if (label) {
        el.setAttribute('aria-label', label);
        el.setAttribute('title', label);
    }
    installIconStyles(doc);

    const paths = iconPathAttributes(name, options.glyph, options.strokeWidth);
    if (paths.length) {
        const svg = doc.createElementNS(ICON_SVG_NAMESPACE, 'svg');
        svg.setAttribute('class', 'tsdi-icon-svg');
        svg.setAttribute('viewBox', '0 0 16 16');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        paths.forEach(attrs => {
            const path = doc.createElementNS(ICON_SVG_NAMESPACE, 'path');
            Object.entries(attrs).forEach(([key, value]) => path.setAttribute(key, value));
            svg.appendChild(path);
        });
        el.appendChild(svg);
    }

    const glyph = iconGlyphText(name, options.glyph);
    if (glyph) {
        const span = doc.createElement('span');
        span.setAttribute('class', 'tsdi-icon-glyph');
        span.setAttribute('aria-hidden', 'true');
        span.textContent = glyph;
        el.appendChild(span);
    }
    return el;
}
