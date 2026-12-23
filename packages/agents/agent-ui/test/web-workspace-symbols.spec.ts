import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { extractWorkspaceSymbols } from '../src/AgentWorkspaceFilesModel';

@Suite('web workspace symbols')
export class WebWorkspaceSymbolsTest {
    @Test('extracts top-level declarations from code files')
    extracts() {
        const content = [
            '// class Ignored {}',
            'export class App {}',
            'export async function run() {}',
            'interface Shape {',
            'const ANSWER = 42;',
            'def python_helper():'
        ].join('\n');
        const symbols = extractWorkspaceSymbols(content, 'src/app.ts');
        expect(symbols.map(symbol => symbol.name)).toEqual(['App', 'run', 'Shape', 'ANSWER']);
        expect(symbols[0].line).toEqual(2);
    }

    @Test('ignores non-code files')
    ignoresTextFiles() {
        expect(extractWorkspaceSymbols('class Fake {}', 'README.md')).toEqual([]);
    }
}
