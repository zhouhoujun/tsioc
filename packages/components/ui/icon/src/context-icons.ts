import { IconDefinition } from './icon.types';

/**
 * Shared custom product icons (Context categories and settings sections).
 *
 * Kept in the shared icon library (no third-party icon dependency) so the
 * browser and terminal renderers resolve the same names. The artwork follows
 * the library's renderer-neutral 0 0 16 16 line style and opencode's Context
 * category / extensions vocabulary.
 */
export const CONTEXT_ICON_LIBRARY: Record<string, IconDefinition> = {
    console: {
        glyph: '⊳',
        paths: ['M2.5 3.5h11v9h-11z', 'M4.5 6.5 6.5 8l-2 1.5', 'M8 10h3.5']
    },
    'branch-out': {
        glyph: '⑃',
        paths: ['M4 13V3', 'M4 7.5c0-2 1.5-3.5 3.5-3.5H11', 'M9.5 2.5 11 4 9.5 5.5', 'M11 10.5 12.5 12 14 10.5', 'M12.5 12V6']
    },
    code: {
        glyph: '‹›',
        paths: ['M5.5 4 2.5 8l3 4', 'M10.5 4l3 4-3 4', 'M9 3.5l-2 9']
    },
    'file-document': {
        glyph: '▧',
        paths: ['M4 2.5h5l3 3v8H4z', 'M9 2.5v3h3', 'M6 8h4', 'M6 10.5h4']
    },
    'speech-bubble': {
        glyph: '❝',
        paths: ['M3 3.5h10v7H8l-3 2.5v-2.5H3z', 'M5.5 6.5h5', 'M5.5 8.5h3']
    },
    brain: {
        glyph: '✳',
        paths: [
            'M8 3.2a2 2 0 0 0-3.6 1.1A2 2 0 0 0 3.2 7a2 2 0 0 0 1 2.9A2 2 0 0 0 8 11.8z',
            'M8 3.2a2 2 0 0 1 3.6 1.1A2 2 0 0 1 12.8 7a2 2 0 0 1-1 2.9A2 2 0 0 1 8 11.8z',
            'M8 11.8v1.7'
        ]
    },
    'graduation-cap': {
        glyph: '▲',
        paths: ['M2 6.5 8 3.5l6 3-6 3z', 'M4.5 8.2v3.1c1 .8 2.2 1.2 3.5 1.2s2.5-.4 3.5-1.2V8.2', 'M14 6.5v4']
    },
    'bullet-list': {
        glyph: '≣',
        paths: ['M3 4h1M6 4h7', 'M3 8h1M6 8h7', 'M3 12h1M6 12h7']
    },
    mcp: {
        glyph: '⟐',
        paths: ['M6 2.5v3M10 2.5v3', 'M4.5 5.5h7v2.2a3.5 3.5 0 0 1-7 0z', 'M8 11.2v2.3']
    },
    hook: {
        glyph: '⌁',
        paths: ['M8 2.5v5.8a3 3 0 1 0 3 0']
    },
    globe: {
        glyph: '◍',
        paths: [
            'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z',
            'M2.5 8h11',
            'M8 2.5c1.6 1.5 2.5 3.4 2.5 5.5s-.9 4-2.5 5.5c-1.6-1.5-2.5-3.4-2.5-5.5S6.4 4 8 2.5z'
        ]
    },
    photo: {
        glyph: '▣',
        paths: ['M2.5 3.5h11v9h-11z', 'M2.5 10.5 5.5 8l2.5 2.2L10 8l3.5 3', 'M10.7 5.5a.7.7 0 1 1 0 1.4.7.7 0 0 1 0-1.4z']
    },
    archive: {
        glyph: '▨',
        paths: ['M2.5 3.5h11v3h-11z', 'M3.5 6.5h9v6h-9z', 'M6.5 9h3']
    },
    'outline-dots': {
        glyph: '…',
        paths: [
            'M3.5 8a.9.9 0 1 1 1.8 0 .9.9 0 0 1-1.8 0z',
            'M7.1 8a.9.9 0 1 1 1.8 0 .9.9 0 0 1-1.8 0z',
            'M10.7 8a.9.9 0 1 1 1.8 0 .9.9 0 0 1-1.8 0z'
        ]
    }
};
