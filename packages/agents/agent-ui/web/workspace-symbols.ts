export interface WorkspaceSymbol {
    name: string;
    kind: string;
    line: number;
}

const CODE_EXTENSIONS = /\.(?:ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|kts|cs|rb|php|swift|c|h|cc|cpp|hpp)$/i;
const JS_PATTERNS: RegExp[] = [
    /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(class|interface|enum|type|function|const|let|var)\s+([A-Za-z_$][\w$]*)/
];
const PYTHON_PATTERNS: RegExp[] = [/^\s*(def|class)\s+([A-Za-z_][\w]*)/];
const NATIVE_PATTERNS: RegExp[] = [/^\s*(?:export\s+)?(struct|impl|trait|fn|func|mod|type)\s+([A-Za-z_][\w]*)/];
const JVM_PATTERNS: RegExp[] = [/^\s*(?:public|private|protected|internal)?\s*(?:static\s+)?(class|interface|enum|record|object)\s+([A-Za-z_][\w]*)/];

function patternsFor(path: string): RegExp[] {
    if (/\.(?:py|rb)$/i.test(path)) return PYTHON_PATTERNS;
    if (/\.(?:go|rs)$/i.test(path)) return NATIVE_PATTERNS;
    if (/\.(?:java|kt|kts|cs|swift)$/i.test(path)) return JVM_PATTERNS;
    return JS_PATTERNS;
}

/** Lightweight declaration outline; no language server required. */
export function extractWorkspaceSymbols(content: string, path: string): WorkspaceSymbol[] {
    if (!CODE_EXTENSIONS.test(String(path || ''))) {
        return [];
    }
    const patterns = patternsFor(String(path || ''));
    const symbols: WorkspaceSymbol[] = [];
    const lines = String(content || '').split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index];
        const trimmed = line.trimStart();
        if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('#')) {
            continue;
        }
        for (const pattern of patterns) {
            const match = line.match(pattern);
            if (!match) continue;
            symbols.push({ kind: match[1], name: match[2], line: index + 1 });
            break;
        }
        if (symbols.length >= 500) {
            break;
        }
    }
    return symbols;
}

/** Best-effort scroll of the preview pane to a symbol's line. */
export function scrollToWorkspaceSymbol(symbol: WorkspaceSymbol): void {
    const doc = (globalThis as { document?: any }).document;
    const pre = doc?.querySelector?.('.agent-web-workspace-content') as HTMLElement | null;
    if (!pre) return;
    const lineHeight = Number.parseFloat(globalThis.getComputedStyle?.(pre).lineHeight || '') || 17;
    pre.scrollTop = Math.max(0, (symbol.line - 3) * lineHeight);
}
