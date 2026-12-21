import { Attribute, Component, ElementRef } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean, normalizeSize, UiSize } from '@tsdi/components/ui/common';
import { installFileIconStyles } from './file-icon.styles';

export type FileIconKind =
    | 'directory'
    | 'typescript'
    | 'javascript'
    | 'json'
    | 'markdown'
    | 'style'
    | 'html'
    | 'python'
    | 'go'
    | 'rust'
    | 'java'
    | 'shell'
    | 'yaml'
    | 'image'
    | 'archive'
    | 'lock'
    | 'file';

export interface FileIconDescriptor {
    kind: FileIconKind;
    glyph: string;
}

const EXTENSIONS: Record<string, FileIconDescriptor> = {
    ts: { kind: 'typescript', glyph: 'TS' },
    tsx: { kind: 'typescript', glyph: 'TS' },
    mts: { kind: 'typescript', glyph: 'TS' },
    cts: { kind: 'typescript', glyph: 'TS' },
    js: { kind: 'javascript', glyph: 'JS' },
    jsx: { kind: 'javascript', glyph: 'JS' },
    mjs: { kind: 'javascript', glyph: 'JS' },
    cjs: { kind: 'javascript', glyph: 'JS' },
    json: { kind: 'json', glyph: '{}' },
    jsonc: { kind: 'json', glyph: '{}' },
    md: { kind: 'markdown', glyph: 'MD' },
    markdown: { kind: 'markdown', glyph: 'MD' },
    css: { kind: 'style', glyph: '#' },
    scss: { kind: 'style', glyph: '#' },
    less: { kind: 'style', glyph: '#' },
    html: { kind: 'html', glyph: '<>' },
    htm: { kind: 'html', glyph: '<>' },
    py: { kind: 'python', glyph: 'PY' },
    go: { kind: 'go', glyph: 'GO' },
    rs: { kind: 'rust', glyph: 'RS' },
    java: { kind: 'java', glyph: 'JV' },
    sh: { kind: 'shell', glyph: '$' },
    bash: { kind: 'shell', glyph: '$' },
    zsh: { kind: 'shell', glyph: '$' },
    yml: { kind: 'yaml', glyph: 'YM' },
    yaml: { kind: 'yaml', glyph: 'YM' },
    png: { kind: 'image', glyph: 'IM' },
    jpg: { kind: 'image', glyph: 'IM' },
    jpeg: { kind: 'image', glyph: 'IM' },
    gif: { kind: 'image', glyph: 'IM' },
    svg: { kind: 'image', glyph: 'IM' },
    webp: { kind: 'image', glyph: 'IM' },
    ico: { kind: 'image', glyph: 'IM' },
    zip: { kind: 'archive', glyph: 'ZP' },
    gz: { kind: 'archive', glyph: 'ZP' },
    tar: { kind: 'archive', glyph: 'ZP' },
    lock: { kind: 'lock', glyph: 'LK' }
};

const SPECIAL_NAMES: Record<string, FileIconDescriptor> = {
    dockerfile: { kind: 'shell', glyph: '$' },
    makefile: { kind: 'shell', glyph: '$' },
    'go.mod': { kind: 'go', glyph: 'GO' },
    'go.sum': { kind: 'go', glyph: 'GO' },
    'cargo.toml': { kind: 'rust', glyph: 'RS' },
    'cargo.lock': { kind: 'rust', glyph: 'RS' },
    'package.json': { kind: 'json', glyph: '{}' },
    'package-lock.json': { kind: 'lock', glyph: 'LK' },
    'tsconfig.json': { kind: 'json', glyph: '{}' },
    '.gitignore': { kind: 'file', glyph: '·' },
    '.env': { kind: 'file', glyph: '·' }
};

/** Resolve one path/file name to the shared icon kind and terminal glyph. */
export function resolveFileIcon(name: string, directory = false): FileIconDescriptor {
    if (directory) {
        return { kind: 'directory', glyph: '▣' };
    }
    const file = String(name || '').split(/[\\/]/).filter(Boolean).pop() || '';
    const lower = file.toLowerCase();
    if (SPECIAL_NAMES[lower]) {
        return SPECIAL_NAMES[lower];
    }
    const dot = lower.lastIndexOf('.');
    const extension = dot > 0 ? lower.slice(dot + 1) : lower.startsWith('.') ? lower.slice(1) : '';
    return EXTENSIONS[extension] || { kind: 'file', glyph: '·' };
}

/**
 * File-type mark for trees and lists (opencode `file-icon`).
 *
 * The glyph is fixed-width text so terminal hosts and browsers paint the same
 * identifier; `kind` drives the browser tone. The accessible name defaults to
 * the file name, not the icon kind.
 */
@Component({
    selector: 'ui-file-icon',
    template: `
    <span class="ui-file-icon {{iconClass}}" role="img" aria-label="{{resolvedLabel}}"
        data-kind="{{descriptor.kind}}">{{descriptor.glyph}}</span>`
})
export class FileIconComponent {
    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installFileIconStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    @Attribute() name = '';
    @Attribute() ariaLabel = '';
    @Attribute() className = '';

    private _directory = false;
    private _size: UiSize = 'sm';

    @Attribute()
    get directory(): boolean { return this._directory; }
    set directory(value: boolean | string) { this._directory = normalizeBoolean(value); }

    @Attribute()
    get size(): UiSize { return this._size; }
    set size(value: string) { this._size = normalizeSize(value, 'sm'); }

    get descriptor(): FileIconDescriptor {
        return resolveFileIcon(this.name, this._directory);
    }

    get resolvedLabel(): string {
        return this.ariaLabel || this.name || this.descriptor.kind;
    }

    get iconClass(): string {
        return [`is-${this._size}`, `is-${this.descriptor.kind}`, this.className].filter(Boolean).join(' ');
    }
}
