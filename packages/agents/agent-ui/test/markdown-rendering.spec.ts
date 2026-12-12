import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { renderAgentConsoleMarkdownLines } from '../src/AgentConsoleMarkdown';
import { AgentConsoleRoutedTokensComponent } from '../src/AgentConsoleMessageTemplates';
import { getDisplayWidth } from '../src/AgentConsoleTextWidth';
import { renderAgentConsoleMessageItems } from '../src/AgentConsoleMessageRenderers';
import { resolveAgentConsoleMarkdownToneStyle } from '../src/AgentConsoleMarkdownStyles';
import { defaultAgentConsoleTheme } from '../src/AgentConsoleTheme';

const plain = (value: string): string => String(value || '').replace(/\x1b\[[0-9;]*m/g, '');
const flatten = (line: { prefix?: string; tokens: Array<{ text: string }> }): string =>
    `${line.prefix || ''}${line.tokens.map(token => token.text).join('')}`;

@Suite('agent console markdown rendering')
export class AgentConsoleMarkdownRenderingTest {
    @Test('renders grid tables with aligned CJK-aware columns')
    rendersGridTable() {
        const lines = renderAgentConsoleMarkdownLines([
            '| Name | Status | Notes |',
            '| :--- | :---: | ---: |',
            '| alpha | ok | `fast` |',
            '| 中文 | 完成 | long value |'
        ].join('\n'), { compactBlankLines: true, tableWidth: 60 });
        const text = lines.map(line => plain(line.rawText));
        expect(text[0].startsWith('┌')).toEqual(true);
        expect(text[0]).toContain('┬');
        expect(text[0]).toContain('┐');
        expect(text.some(line => line.includes('Name') && line.includes('Status'))).toEqual(true);
        expect(text.some(line => line.includes('中文') && line.includes('完成'))).toEqual(true);
        expect(text.some(line => line.includes('├') && line.includes('┼'))).toEqual(true);
        expect(text[text.length - 1].startsWith('└')).toEqual(true);

        const widths = new Set(lines.map(line => getDisplayWidth(plain(line.rawText))));
        expect(widths.size).toEqual(1);
        lines.forEach(line => expect(getDisplayWidth(plain(line.rawText))).toBeLessThanOrEqual(60));
        const header = lines.find(line => plain(line.rawText).includes('Name'));
        expect(header?.tokens.some(token => token.tone === 'heading' && token.text.includes('Name'))).toEqual(true);
        // Renderer-neutral metadata lets the DOM skin use a code/table surface
        // while the terminal keeps the same grid rows.
        expect(lines.some(line => line.table === true)).toEqual(true);
        const table = lines.find(line => line.tableData)?.tableData;
        expect(table?.header).toEqual(['Name', 'Status', 'Notes']);
        expect(table?.rows[0]).toEqual(['alpha', 'ok', '`fast`']);
        expect(table?.aligns).toEqual(['left', 'center', 'right']);
        expect(table?.headerTokens?.[0].some(token => token.tone === 'heading')).toEqual(true);
        expect(table?.rowTokens?.[0]?.[2].some(token => token.tone === 'inline-code')).toEqual(true);
    }

    @Test('wraps narrow table cells instead of overflowing the terminal')
    wrapsNarrowTable() {
        const lines = renderAgentConsoleMarkdownLines([
            '| key | description |',
            '| --- | --- |',
            '| alpha | a very long description that must wrap inside its column |'
        ].join('\n'), { compactBlankLines: true, tableWidth: 36 });
        const text = lines.map(line => plain(line.rawText));
        expect(text[0].startsWith('┌')).toEqual(true);
        expect(text.some(line => line.includes('that must wrap'))).toEqual(true);
        text.forEach(line => expect(getDisplayWidth(line)).toBeLessThanOrEqual(36));
    }

    @Test('falls back to readable columns when the grid cannot fit')
    fallsBackToColumns() {
        const lines = renderAgentConsoleMarkdownLines([
            '| a | b | c | d | e | f |',
            '| --- | --- | --- | --- | --- | --- |',
            '| 1 | 2 | 3 | 4 | 5 | 6 |'
        ].join('\n'), { compactBlankLines: true, tableWidth: 24 });
        const text = lines.map(line => plain(line.rawText));
        expect(text.some(line => line.includes('┌'))).toEqual(false);
        expect(text[0]).toContain('a');
        expect(text[0]).toContain('f');
    }

    @Test('keeps version numbers and decimals on one line')
    keepsVersionNumbersInline() {
        const lines = renderAgentConsoleMarkdownLines(
            '当前 Node 版本为 v24.21.0，npm 版本为 11.19.0，Node 内置的 node:test 可直接运行。',
            { compactBlankLines: true, tableWidth: 118 }
        );
        const text = lines.map(line => flatten(line)).filter(Boolean);
        expect(text.length).toEqual(1);
        expect(text[0]).toContain('v24.21.0');
        expect(text[0]).toContain('11.19.0');
        expect(text[0]).toContain('node:test');
    }

    @Test('still splits an inline numbered plan into list lines')
    splitsInlineNumberedPlan() {
        const lines = renderAgentConsoleMarkdownLines(
            '步骤：1. 读取配置；2. 运行测试；3. 报告结果',
            { compactBlankLines: true, tableWidth: 118 }
        );
        const text = lines.map(line => flatten(line)).filter(Boolean);
        expect(text.some(line => line.includes('步骤'))).toEqual(true);
        expect(text.filter(line => /^[•]?\s*\d+\.\s/.test(line)).length).toEqual(3);
    }

    @Test('carries heading depth and horizontal-rule semantics to the DOM skin')
    marksHeadingLevelsAndRules() {
        const lines = renderAgentConsoleMarkdownLines([
            '# One',
            '',
            '## Two',
            '',
            '### Three',
            '',
            '---'
        ].join('\n'), { compactBlankLines: true });
        const headings = lines.filter(line => line.headingLevel);
        expect(headings.map(line => line.headingLevel)).toEqual([1, 2, 3]);
        expect(headings[0].tone).toEqual('heading');
        expect(headings[2].tone).toEqual('strong');
        const rule = lines.find(line => line.rule);
        expect(rule?.tone).toEqual('muted');
        // The terminal still draws the shared glyph row; only the browser skin
        // swaps it for a hairline via data-rule.
        expect(rule?.tokens.map(token => token.text).join('')).toContain('─');
    }

    @Test('carries list kind, depth and marker for the browser gutter')
    marksListMetadata() {
        const lines = renderAgentConsoleMarkdownLines([
            '1. first ordered item',
            '2. second ordered item',
            '   - nested bullet',
            '',
            '- top bullet',
            '- [x] finished task'
        ].join('\n'), { compactBlankLines: true });
        const ordered = lines.filter(line => line.listKind === 'ordered');
        expect(ordered.map(line => line.listMarker)).toEqual(['1.', '2.']);
        expect(ordered.every(line => line.listDepth === 0)).toEqual(true);
        const bullets = lines.filter(line => line.listKind === 'bullet');
        expect(bullets.map(line => line.listMarker)).toEqual(['◦', '•']);
        expect(bullets[0].listDepth).toEqual(1);
        expect(bullets[1].listDepth).toEqual(0);
        const task = lines.find(line => line.listKind === 'task');
        expect(task?.listMarker).toEqual('☑');
        // The terminal prefix still carries the glyph and trailing space.
        expect(task?.prefix).toContain('☑ ');
    }

    @Test('renders syntax-highlighted code without an ASCII frame')
    rendersSyntaxHighlightedCodeFence() {
        const lines = renderAgentConsoleMarkdownLines([
            '```python',
            'def run(value):',
            '    return "ok"  # done',
            '```'
        ].join('\n'), { compactBlankLines: true, tableWidth: 60 });
        const bodies = lines.filter(line => line.code);
        const bodyTokens = bodies.flatMap(line => line.tokens);
        expect(bodyTokens.some(token => token.tone === 'syntax-keyword' && token.text === 'def')).toEqual(true);
        expect(bodyTokens.some(token => token.tone === 'syntax-string' && token.text.includes('"ok"'))).toEqual(true);
        expect(bodyTokens.some(token => token.tone === 'syntax-comment' && token.text.includes('# done'))).toEqual(true);
        // opencode renders code blocks as plain syntax lines: no fence/rail.
        expect(bodies.every(line => !line.prefix)).toEqual(true);
        expect(lines.some(line => plain(line.rawText).includes('python'))).toEqual(false);
        const code = lines.find(line => line.codeData)?.codeData;
        expect(code?.language).toEqual('python');
        expect(code?.text).toContain('def run(value):');
        expect(code?.text).toContain('return "ok"');
        expect(code?.lines?.[0].some(token => token.tone === 'syntax-keyword' && token.text === 'def')).toEqual(true);
        expect(lines.some(line => flatten(line).includes('╭') || flatten(line).includes('╰'))).toEqual(false);
    }

    @Test('styles emphasis, strike, strong, code, and links distinctly')
    stylesInlineMarkdown() {
        const lines = renderAgentConsoleMarkdownLines(
            'a *em* ~~gone~~ **strong** `code` [label](https://example.com)',
            { compactBlankLines: true }
        );
        const tones = lines[0].tokens.map(token => token.tone);
        expect(tones).toContain('emphasis');
        expect(tones).toContain('strike');
        expect(tones).toContain('strong');
        expect(tones).toContain('inline-code');
        expect(tones).toContain('link');
        expect(lines[0].rawText).toContain('label');
        expect(lines[0].rawText).toContain('https://example.com');
    }

    @Test('keeps link/image targets for browser renderers without unsafe schemes')
    keepsLinkAndImageTargets() {
        const [line] = renderAgentConsoleMarkdownLines(
            'Read [docs](https://example.com/x) and ![shot](https://example.com/a.png)',
            { compactBlankLines: true }
        );
        const link = line.tokens.find(token => token.href);
        expect(link?.text).toEqual('docs');
        expect(link?.href).toEqual('https://example.com/x');
        const image = line.tokens.find(token => token.image);
        expect(image?.text).toEqual('shot');
        expect(image?.image?.src).toEqual('https://example.com/a.png');
        expect(line.tokens.some(token => token.text.includes('https://example.com/a.png'))).toEqual(false);

        // The terminal has no bitmap surface; the shared token component keeps
        // the old readable `alt (src)` form while the browser renders <img>.
        const routed = new AgentConsoleRoutedTokensComponent();
        routed.tokens = [{ text: 'shot', tone: 'accent', image: { src: 'https://example.com/a.png' }, style: {} }] as any;
        expect(routed.renderedTokens[0].text).toEqual('shot (https://example.com/a.png)');

        const [unsafe] = renderAgentConsoleMarkdownLines(
            '[x](javascript:alert(1)) ![y](javascript:alert(1))',
            { compactBlankLines: true }
        );
        expect(unsafe.tokens.some(token => token.href)).toEqual(false);
        expect(unsafe.tokens.some(token => token.image)).toEqual(false);
        expect(unsafe.tokens.map(token => token.text).join('')).toContain('x');
        expect(unsafe.tokens.map(token => token.text).join('')).toContain('y');
    }

    @Test('uses quote rail, nested bullets, and task glyphs')
    stylesBlockMarkers() {
        const lines = renderAgentConsoleMarkdownLines([
            '> quoted',
            '',
            '- first',
            '  - nested',
            '',
            '- [x] done',
            '- [ ] todo'
        ].join('\n'), { compactBlankLines: true });
        const flat = lines.map(flatten);
        expect(flat).toContain('│ quoted');
        expect(flat).toContain('• first');
        expect(flat).toContain('  ◦ nested');
        expect(flat).toContain('☑ done');
        expect(flat).toContain('☐ todo');
    }

    @Test('routes the terminal column budget through the message renderer')
    usesMessageRenderContextWidth() {
        const content = [
            '| Name | Status | Notes |',
            '| --- | --- | --- |',
            '| alpha | ok | a fairly long note that keeps going |'
        ].join('\n');
        const items = renderAgentConsoleMessageItems([{
            id: 'a1',
            role: 'assistant',
            content,
            createdAt: 1
        }] as any, { markdownContentWidth: 44 });
        const text = items[0].lines.map(line => plain(line.content));
        expect(text.some(line => line.includes('┌'))).toEqual(true);
        text.forEach(line => expect(getDisplayWidth(line)).toBeLessThanOrEqual(44));
    }

    @Test('DOM hosts drop the terminal assistant body inset')
    domAnswerHasNoTerminalInset() {
        const messages = [{ id: 'a1', role: 'assistant', content: 'line one\nline two', createdAt: 1 }] as any;
        const tui = renderAgentConsoleMessageItems(messages, { markdownContentWidth: 60 });
        const web = renderAgentConsoleMessageItems(messages, { markdownContentWidth: 60, webHost: true });
        const prefixOf = (items: any[]): string => String(items[0].lines[0].prefix || '');
        expect(prefixOf(tui).startsWith('    ')).toEqual(true);
        expect(prefixOf(web)).toEqual('');
        // The whole reading column is available without the terminal inset.
        expect(web[0].lines[0].continuationIndent).toEqual(undefined);
    }

    @Test('message markdown gets block rhythm while compact timeline rows stay single-spaced')
    messageMarkdownRhythmOnly() {
        // No authored blank lines: the renderer must add the rhythm itself.
        const content = [
            '## Heading',
            'Paragraph body.',
            '```ts',
            'const value = 1;',
            '```',
            '| col | value |',
            '| --- | --- |',
            '| a | 1 |'
        ].join('\n');
        const messageLines = renderAgentConsoleMarkdownLines(content);
        const compactLines = renderAgentConsoleMarkdownLines(content, { compactBlankLines: true });
        const blankMarkerRows = (lines: Array<{ tokens: Array<{ text: string }> }>): number =>
            lines.filter(line => line.tokens.map(token => token.text).join('').replace(/\u200b/g, '').trim() === '').length;
        expect(blankMarkerRows(messageLines)).toBeGreaterThan(0);
        expect(messageLines.length).toBeGreaterThan(compactLines.length);
        // Timeline event rows pass compactBlankLines: no rhythm rows leak there.
        expect(blankMarkerRows(compactLines)).toEqual(0);
    }

    @Test('list and quote lines expose a continuation indent for wrapped rows')
    continuationIndent() {
        const lines = renderAgentConsoleMarkdownLines([
            '- one',
            '  - two',
            '1. three',
            '> quote'
        ].join('\n'), { compactBlankLines: true });
        const nested = lines.find(line => String(line.prefix || '').includes('◦'));
        const ordered = lines.find(line => String(line.prefix || '').includes('1.'));
        const quote = lines.find(line => String(line.prefix || '').includes('│'));
        expect(lines.find(line => String(line.prefix || '').includes('•'))?.continuationIndent).toEqual(2);
        expect(nested?.continuationIndent).toEqual(4);
        expect(ordered?.continuationIndent).toEqual(3);
        expect(quote?.continuationIndent).toEqual(2);
    }

    @Test('assistant list rows carry the DOM hanging indent')
    listRowsHang() {
        const items = renderAgentConsoleMessageItems([{
            id: 'a1',
            role: 'assistant',
            content: `- ${'很长的列表内容'.repeat(12)}`,
            createdAt: 1
        }] as any, { markdownContentWidth: 40 });
        const row = items[0].lines.find(line => String(line.prefix || '').includes('•'));
        expect(row?.continuationIndent).toEqual(6);
        expect(row?.itemStyle?.['padding-left']).toEqual('6ch');
        expect(row?.itemStyle?.['text-indent']).toEqual('-6ch');
    }

    @Test('heading hierarchy keeps h1/h2 accent and drops h3+ to body weight')
    headingHierarchy() {
        const lines = renderAgentConsoleMarkdownLines('# Section\n\n### Detail', { compactBlankLines: true });
        const h1 = lines.find(line => line.prefixTone === 'heading' && line.tokens.some(token => token.text === 'Section'));
        const h3 = lines.find(line => line.prefixTone === 'heading' && line.tokens.some(token => token.text === 'Detail'));
        expect(h1?.tone).toEqual('heading');
        expect(h3?.tone).toEqual('strong');
    }

    @Test('code body stays unboxed and quotes render italic')
    tonePalette() {
        const code = resolveAgentConsoleMarkdownToneStyle('code', defaultAgentConsoleTheme);
        const quote = resolveAgentConsoleMarkdownToneStyle('quote', defaultAgentConsoleTheme);
        const strong = resolveAgentConsoleMarkdownToneStyle('strong', defaultAgentConsoleTheme);
        expect(code.background).toBeFalsy();
        expect(code['background-color']).toBeFalsy();
        expect(quote['font-style']).toEqual('italic');
        expect(strong['font-weight']).toEqual('bold');
    }

    @Test('blank rhythm rows carry no padding, meta, or ARIA content')
    blankRhythmRowsAreNotContent() {
        const items = renderAgentConsoleMessageItems([{
            id: 'a1',
            role: 'assistant',
            content: '## Heading\n\nParagraph body.',
            createdAt: 1
        }] as any);
        const blank = items[0].lines.filter(line => String(line.content || '').replace(/\u200b/g, '').trim() === '');
        expect(blank.length).toBeGreaterThan(0);
        blank.forEach(line => {
            expect(line.itemStyle?.padding).toEqual('0');
            expect(line.itemStyle?.margin).toEqual('0');
            expect(line.ariaLabel).toEqual('');
        });
    }
}
