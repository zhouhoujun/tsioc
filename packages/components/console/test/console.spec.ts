import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    buildClearScreenSequence,
    buildTerminalBrandBlock,
    buildTerminalCleanupSequence,
    buildTerminalCursorSequence,
    composePrimaryTerminalScreen,
    ConsoleElement,
    ConsoleRenderer,
    ConsoleTerminalSurfaceLifecycleService,
    ConsoleTemplateModule,
    ConsoleText,
    renderPanel,
    renderPrimaryTerminalScreen,
    renderSelectMenu,
    wrapPrefixedText,
    compactRenderedLines,
    compactRenderedBlocks,
    compactRenderedBlocksWindow,
    windowRenderedLinesFromBottom,
    windowRenderedBlocksFromBottomWithContext,
    buildOsc52ClipboardSequence,
    getDisplayWidth,
    sliceByDisplayWidth,
    parseTerminalInputControlKey,
    parseTerminalTextPromptChunk,
    shouldUseAlternateScreen,
    shouldPlaceConsoleCursor,
    shouldSuppressConsoleDuplicatedKeypress,
    resolveConsoleEnterAction,
    TerminalInputSequenceDecoder,
    resolveTerminalMenuInputKey,
    resolveTerminalMenuNextIndex,
    TuiRenderer,
    TuiTerminalSurface,
    TuiTemplateModule
} from '../src';
import { Application } from '@tsdi/core';
import { Component, ComponentRef, ComponentsModule, Attribute } from '@tsdi/components';
import { PanelComponent } from '@tsdi/components/common/panel';

@Component({
    selector: 'console-test',
    template: `
    <section class="screen">
        <h1>{{title}}</h1>
        <p>{{message}}</p>
    </section>
    `
})
class ConsoleTestComponent {
    title = 'Console';
    message = 'Ready';
}

@Component({
    selector: 'console-wrap-test',
    template: `
    <section>
        <label class="wrap-line">alpha bravo charlie delta echo foxtrot golf hotel india juliet</label>
    </section>
    `
})
class ConsoleWrapTestComponent {
}

@Component({
    selector: 'console-loop-test',
    template: `
    <section>
        <button class="loop-item" v-for="item in items" @click="choose(item.value)">{{item.label}}</button>
    </section>
    `
})
class ConsoleLoopTestComponent {
    items = [
        { label: 'One', value: '1' },
        { label: 'Two', value: '2' }
    ];

    selected = '';

    choose(value: string): void {
        this.selected = value;
    }
}

@Component({
    selector: 'console-deferred-leaf',
    template: `
    <div class="expand-row">
        <label class="expand-line" v-for="line in item.lines">{{line}}</label>
    </div>
    `
})
class ConsoleDeferredLeafComponent {
    @Attribute() item: { lines: string[] } = { lines: [] };
}

@Component({
    selector: 'console-deferred-expand-test',
    imports: [ConsoleDeferredLeafComponent],
    template: `
    <section>
        <console-deferred-leaf v-for="item in items" :item="item"></console-deferred-leaf>
    </section>
    `
})
class ConsoleDeferredExpandTestComponent {
    items = Array.from({ length: 12 }, (_value, index) => ({
        lines: [`row ${index} line a`, `row ${index} line b`]
    }));
}

@Component({
    selector: 'console-loop-update-test',
    template: `
    <section>
        <label class="loop-row" v-for="item in items">{{item.label}}</label>
    </section>
    `
})
class ConsoleLoopUpdateTestComponent {
    items = [
        { label: '› hi' },
        { label: '…' }
    ];
}

@Component({
    selector: 'console-viewport-test',
    template: `
    <section>
        <div renderRegion="transcript">
            <label v-for="line in lines">{{line}}</label>
        </div>
        <div renderRegion="footer">
            <label>fixed footer</label>
        </div>
    </section>
    `
})
class ConsoleViewportTestComponent {
    lines = Array.from({ length: 30 }, (_value, index) => `transcript ${String(index + 1).padStart(2, '0')}`);
}

@Component({
    selector: 'console-loop-scope-update-test',
    template: `
    <section>
        <label class="loop-row" v-for="item in items">{{title}} {{item.label}}</label>
    </section>
    `
})
class ConsoleLoopScopeUpdateTestComponent {
    title = 'Chat';
    items = [
        { label: 'One' },
        { label: 'Two' }
    ];
}

@Component({
    selector: 'console-inline-padding-test',
    template: `
    <section>
        <label style="padding: 0 1;">› hi</label>
    </section>
    `
})
class ConsoleInlinePaddingTestComponent {
}

@Component({
    selector: 'console-brand-lines-test',
    template: `
    <section>
        <label v-for="line in lines">{{line}}</label>
    </section>
    `
})
class ConsoleBrandLinesTestComponent {
    lines = buildTerminalBrandBlock(28, 'TSDI-AGENT', 'gpt-5.4', '/home/zhouyou/workspace/core');
}

@Component({
    selector: 'console-style-test',
    template: `
    <section>
        <p style="color: #2f6f57; background: #dff3e8;">Styled</p>
    </section>
    `
})
class ConsoleStyleTestComponent {
}

@Component({
    selector: 'console-decoration-test',
    template: `
    <section>
        <p style="font-style: italic; text-decoration: underline line-through;">Decorated</p>
    </section>
    `
})
class ConsoleDecorationTestComponent {
}

@Component({
    selector: 'console-working-child',
    template: '<p>Working</p>'
})
class ConsoleWorkingChildComponent {
}

@Component({
    selector: 'console-show-host-test',
    imports: [ConsoleWorkingChildComponent],
    template: `
    <section>
        <console-working-child v-show="visible"></console-working-child>
        <textarea prompt="> " value="ask"></textarea>
    </section>
    `
})
class ConsoleShowHostTestComponent {
    visible = false;
}

@Component({
    selector: 'console-inline-show-test',
    template: `
    <section>
        <p>Inline<span v-show="visible">Hidden</span></p>
        <div style="display: flex"><span>Flex</span><span v-show="visible">Secret</span></div>
    </section>
    `
})
class ConsoleInlineShowTestComponent {
    visible = false;
}

@Component({
    selector: 'console-stable-region-test',
    template: `
    <section>
        <label>Header</label>
        <div renderRegion="body">
            <label>{{message}}</label>
        </div>
    </section>
    `
})
class ConsoleStableRegionTestComponent {
    message = 'short';
}

@Component({
    selector: 'console-panel-test',
    template: `
    <section style="background: #102218; color: #d8ffea; padding: 1; border: 1px solid #29543d;">
        <p style="color: #7dd9a8;">Panel</p>
        <p style="background: #173323; color: #7ef0a6;">Body</p>
    </section>
    `
})
class ConsolePanelTestComponent {
}

@Component({
    selector: 'console-block-gap-test',
    template: `
    <div>
        <section style="border: 1px solid #29543d;"><p>Default</p></section>
        <section blockGap="none" style="border: 1px solid #29543d;"><p>Opt out</p></section>
        <label>tail</label>
    </div>
    `
})
class ConsoleBlockGapTestComponent {
}

@Component({
    selector: 'console-bordered-wrap-test',
    template: `
    <section style="border: 1px solid #29543d;">
        <p style="color: #7dd9a8;">abcdefghijklmnopqrstuvwxyz</p>
    </section>
    `
})
class ConsoleBorderedWrapTestComponent {
}

@Component({
    selector: 'console-railed-row-test',
    template: `
    <div style="border-left: 3px solid #58a6ff; background: rgba(88, 166, 255, 0.05); padding: 0.6em 1ch; display: block; box-sizing: border-box;">
        <label>abcdefghijklmnopqrstuvwxyz</label>
    </div>
    `
})
class ConsoleRailedRowTestComponent {
}

@Component({
    selector: 'console-fold-panel-test',
    imports: [PanelComponent],
    template: `
    <section>
        <panel>
            <panel-header>{{summary}}</panel-header>
            <panel-summary>
                <label v-for="line in summaryLines">{{line}}</label>
            </panel-summary>
            <panel-body>
                <label v-for="line in detailLines">{{line}}</label>
                <label v-if="showFooter">{{footer}}</label>
            </panel-body>
        </panel>
    </section>
    `
})
class ConsoleFoldPanelTestComponent {
    summary = 'Preview';
    summaryLines = ['line 1', 'line 2', '… 2 more lines'];
    detailLines = ['line 1', 'line 2', 'line 3', 'line 4'];
    showFooter = true;
    footer = 'Footer';
}


@Component({
    selector: 'console-cjk-test',
    template: `
    <section style="background: #102218; color: #d8ffea; padding: 1; border: 1px solid #29543d;">
        <p>你好世界你好世界</p>
    </section>
    `
})
class ConsoleCjkTestComponent {
}

@Component({
    selector: 'console-textarea-test',
    template: `
    <section>
        <textarea prompt="> " value="line1\nline2" cursorPos="7" placeholder="Ask"></textarea>
    </section>
    `
})
class ConsoleTextareaTestComponent {
}

@Component({
    selector: 'console-textarea-focused-test',
    template: `
    <section>
        <textarea
            prompt="> "
            continuationPrompt=".. "
            value="line1\nline2"
            cursorPos="7"
            cursorTarget="draft"
            focused="true"></textarea>
    </section>
    `
})
class ConsoleTextareaFocusedTestComponent {
}

@Component({
    selector: 'console-placeholder-textarea-test',
    template: `
    <section>
        <textarea prompt="> " value="" placeholder="Ask code or files" focused="false"></textarea>
    </section>
    `
})
class ConsolePlaceholderTextareaTestComponent {
}

@Component({
    selector: 'console-nested-textarea-test',
    template: `
    <section>
        <div style="background: #1b2128; color: #c9d1d9; padding: 1 1;">
            <div>
                <textarea prompt="> " value="hi" cursorTarget="draft"></textarea>
            </div>
        </div>
    </section>
    `
})
class ConsoleNestedTextareaTestComponent {
}

@Component({
    selector: 'console-region-test',
    template: `
    <section>
        <div renderRegion="input">
            <textarea prompt="> " value="hi" cursorTarget="draft"></textarea>
        </div>
    </section>
    `
})
class ConsoleRegionTestComponent {
}

@Component({
    selector: 'console-nested-region-test',
    template: `
    <section>
        <div style="padding: 1 1;">
            <div renderRegion="inner">
                <textarea prompt="> " value="hi"></textarea>
            </div>
        </div>
    </section>
    `
})
class ConsoleNestedRegionTestComponent {
}

@Component({
    selector: 'console-all-region-test',
    template: `
    <section>
        <label class="label-region">Label</label>
        <span class="span-region">Span</span>
        <input class="input-region" prompt="> " value="one"></input>
        <textarea class="textarea-region" prompt="> " value="two"></textarea>
        <select
            class="select-region"
            title="Menu"
            options='[{"label":"A","value":"a"}]'></select>
        <br class="break-region"></br>
    </section>
    `
})
class ConsoleAllRegionTestComponent {
}

@Component({
    selector: 'console-select-test',
    template: `
    <section>
        <select
            title="Help"
            meta="2/3"
            hint="enter confirm"
            selectedIndex="1"
            visibleCount="2"
            detailTitle="Preview"
            options='[{"label":"/help","value":"/help","description":"Show help"},{"label":"/messages","value":"/messages","description":"Browse messages"},{"label":"/exit","value":"/exit","description":"Exit"}]'
            detailLines='["Browse messages"]'></select>
    </section>
    `
})
class ConsoleSelectTestComponent {
}

@Suite('Console Renderer')
export class ConsoleRendererTest {
    @Test('renders console nodes to indented lines')
    rendersConsoleNodesToIndentedLines() {
        const renderer = new ConsoleRenderer();
        const root = renderer.createElement('screen') as ConsoleElement;
        const title = renderer.createElement('title') as ConsoleElement;
        const text = renderer.createText('Agent Console') as ConsoleText;
        renderer.appendChild(title, text);
        renderer.appendChild(root, title);

        expect(renderer.renderToLines(root)).toEqual(['Agent Console']);
    }

    @Test('moves a wide CJK glyph to the next row instead of clipping it at the boundary')
    wrapsWideGlyphAtBoundary() {
        const renderer = new TuiRenderer();
        const row = renderer.createElement('label') as ConsoleElement;
        renderer.appendChild(row, renderer.createText(`${'a'.repeat(9)}非b`));
        const lines = renderer.renderToTuiLines(row, { width: 10 })
            .map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
        expect(lines[0]).toEqual('aaaaaaaaa');
        expect(lines[1]).toContain('非b');
        lines.forEach(line => expect(getDisplayWidth(line)).toBeLessThanOrEqual(10));
    }

    @Test('wraps at word boundaries without splitting latin words')
    wrapsAtWordBoundaries() {
        const renderer = new TuiRenderer();
        const clean = (lines: string[]) => lines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
        const row = renderer.createElement('label') as ConsoleElement;
        renderer.appendChild(row, renderer.createText('Esc dismiss now please'));
        const lines = clean(renderer.renderToTuiLines(row, { width: 10 }));
        expect(lines).toEqual(['Esc', 'dismiss', 'now please']);
        lines.forEach(line => expect(getDisplayWidth(line)).toBeLessThanOrEqual(10));
    }

    @Test('keeps a label and its value together when wrapping')
    keepsLabelAndValueTogether() {
        const renderer = new TuiRenderer();
        const clean = (lines: string[]) => lines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
        const row = renderer.createElement('label') as ConsoleElement;
        renderer.appendChild(row, renderer.createText('aaaa key: value'));
        const lines = clean(renderer.renderToTuiLines(row, { width: 12 }));
        expect(lines).toEqual(['aaaa', 'key: value']);
        lines.forEach(line => expect(getDisplayWidth(line)).toBeLessThanOrEqual(12));
    }

    @Test('drops a field separator that lands at the end of a wrapped row')
    dropsDanglingSeparator() {
        const renderer = new TuiRenderer();
        const clean = (lines: string[]) => lines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
        const row = renderer.createElement('label') as ConsoleElement;
        renderer.appendChild(row, renderer.createText('alpha beta · gamma'));
        const lines = clean(renderer.renderToTuiLines(row, { width: 12 }));
        expect(lines).toEqual(['alpha beta', 'gamma']);
        expect(lines.some(line => line.endsWith('·'))).toEqual(false);
    }

    @Test('keeps CJK characters together as breakable units')
    wrapsCjkAtCharacterBoundaries() {
        const renderer = new TuiRenderer();
        const clean = (lines: string[]) => lines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
        const row = renderer.createElement('label') as ConsoleElement;
        renderer.appendChild(row, renderer.createText('你好世界你好'));
        const lines = clean(renderer.renderToTuiLines(row, { width: 4 }));
        expect(lines).toEqual(['你好', '世界', '你好']);
        lines.forEach(line => expect(getDisplayWidth(line)).toBeLessThanOrEqual(4));
    }

    @Test('falls back to character wrapping for a token without break points')
    wrapsLongTokenByCharacter() {
        const renderer = new TuiRenderer();
        const clean = (lines: string[]) => lines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
        const row = renderer.createElement('label') as ConsoleElement;
        renderer.appendChild(row, renderer.createText('supercalifragilistic'));
        const lines = clean(renderer.renderToTuiLines(row, { width: 8 }));
        expect(lines).toEqual(['supercal', 'ifragili', 'stic']);
        lines.forEach(line => expect(getDisplayWidth(line)).toBeLessThanOrEqual(8));
    }

    @Test('continuation indent aligns wrapped markdown list rows')
    continuationIndentAlignsWrappedRows() {
        const renderer = new TuiRenderer();
        const clean = (lines: string[]) => lines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
        const row = renderer.createElement('label') as ConsoleElement;
        row.setAttribute('continuationIndent', '2');
        renderer.appendChild(row, renderer.createText('alpha beta gamma delta'));
        const lines = clean(renderer.renderToTuiLines(row, { width: 12 }));
        expect(lines[0].startsWith('alpha')).toEqual(true);
        expect(lines.length).toBeGreaterThan(1);
        expect(lines[1].startsWith('  ')).toEqual(true);
        lines.forEach(line => expect(getDisplayWidth(line)).toBeLessThanOrEqual(12));
    }

    @Test('applies host stylesheet classes before inline overrides')
    appliesStylesheetClasses() {
        const renderer = new TuiRenderer();
        renderer.setStyleSheet(`
            .sheet-row { color: #ff0000; font-weight: bold; }
            .sheet-row[aria-selected="true"] { color: #00ff00; }
        `);
        const row = renderer.createElement('label') as ConsoleElement;
        row.setAttribute('class', 'sheet-row');
        renderer.appendChild(row, renderer.createText('styled'));
        const selected = renderer.renderToTuiLines(row)[0];
        expect(selected).toContain('\x1b[38;2;255;0;0m');
        row.setAttribute('aria-selected', 'true');
        const active = renderer.renderToTuiLines(row)[0];
        expect(active).toContain('\x1b[38;2;0;255;0m');
    }

    @Test('resolves stylesheet variables inherited from a surface root')
    resolvesStylesheetVariables() {
        const renderer = new TuiRenderer();
        renderer.setStyleSheet('.sheet-var { color: var(--sheet-color, #111111); }');
        const root = renderer.createElement('div') as ConsoleElement;
        root.setAttribute('style', '--sheet-color: #00ff00;');
        const row = renderer.createElement('label') as ConsoleElement;
        row.setAttribute('class', 'sheet-var');
        renderer.appendChild(row, renderer.createText('variable'));
        renderer.appendChild(root, row);
        expect(renderer.renderToTuiLines(root)[0]).toContain('\x1b[38;2;0;255;0m');
    }

    @Test('resolves data-theme variable blocks inherited from the surface root')
    resolvesDataThemeVariableBlocks() {
        const renderer = new TuiRenderer();
        renderer.setStyleSheet(`
            .theme-root[data-theme="light"] { --theme-text: #24292f; }
            .theme-root[data-theme="dark"] { --theme-text: #c9d1d9; }
            .theme-child { color: var(--theme-text, #111111); }
        `);
        const root = renderer.createElement('div') as ConsoleElement;
        root.setAttribute('class', 'theme-root');
        root.setAttribute('data-theme', 'dark');
        const row = renderer.createElement('label') as ConsoleElement;
        row.setAttribute('class', 'theme-child');
        renderer.appendChild(row, renderer.createText('variable'));
        renderer.appendChild(root, row);

        expect(renderer.renderToTuiLines(root)[0]).toContain('\x1b[38;2;201;209;217m');

        root.setAttribute('data-theme', 'light');
        expect(renderer.renderToTuiLines(root)[0]).toContain('\x1b[38;2;36;41;47m');
    }

    @Test('preserves inline space tokens so markdown table padding survives')
    preservesInlineSpaceTokens() {
        const renderer = new TuiRenderer();
        const clean = (lines: string[]) => lines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
        const row = renderer.createElement('label') as ConsoleElement;
        ['│', ' ', 'cell', ' ', '│'].forEach(part => renderer.appendChild(row, renderer.createText(part)));
        expect(clean(renderer.renderToTuiLines(row, { width: 20 }))).toEqual(['│ cell │']);
    }

    @Test('reuses cached layout for non-dirty top-level subtrees')
    reusesNonDirtyTopLevelLayout() {
        const renderer = new TuiRenderer();
        const clean = (lines: string[]) => lines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
        const first = renderer.createElement('div') as ConsoleElement;
        renderer.appendChild(first, renderer.createText('A'));
        const second = renderer.createElement('div') as ConsoleElement;
        renderer.appendChild(second, renderer.createText('B'));

        expect(clean(renderer.renderToTuiLayout([first, second], { width: 10 }).lines)).toEqual(['A', 'B']);

        const walked: any[] = [];
        const original = (renderer as any).walkTuiNode.bind(renderer);
        (renderer as any).walkTuiNode = (node: any, ...rest: any[]) => {
            walked.push(node);
            return original(node, ...rest);
        };
        try {
            expect(clean(renderer.renderToTuiLayout([first, second], { width: 10, dirty: second }).lines)).toEqual(['A', 'B']);
        } finally {
            (renderer as any).walkTuiNode = original;
        }

        expect(walked).toContain(second);
        expect(walked).not.toContain(first);
    }

    @Test('supports basic query and click semantics')
    supportsBasicQueryAndClickSemantics() {
        const renderer = new ConsoleRenderer();
        const root = renderer.createElement('screen') as ConsoleElement;
        const button = renderer.createElement('button') as ConsoleElement;
        renderer.setAttribute(button, 'role', 'action');
        renderer.addClass(button, 'primary');
        let clicked = false;
        button.addEventListener('click', () => {
            clicked = true;
        });
        renderer.appendChild(root, button);

        expect(renderer.querySelector(root, 'button')).toBe(button);
        expect(renderer.querySelector(root, '.primary')).toBe(button);
        expect(renderer.querySelector(root, '[role]')).toBe(button);

        renderer.click(button);
        expect(clicked).toBe(true);
    }

    @Test('supports listener removal without a Node event emitter')
    supportsListenerRemoval() {
        const renderer = new ConsoleRenderer();
        const button = renderer.createElement('button') as ConsoleElement;
        let clicks = 0;
        const listener = () => clicks++;
        button.addEventListener('click', listener);
        button.addEventListener('click', listener);

        expect(button.hasEventListener('click')).toBe(true);
        expect(button.dispatchEvent({ type: 'click' } as Event)).toBe(true);
        expect(clicks).toBe(2);

        button.removeEventListener('click', listener);
        button.dispatchEvent({ type: 'click' } as Event);
        expect(clicks).toBe(3);

        button.removeEventListener('click');
        expect(button.hasEventListener('click')).toBe(false);
        expect(button.dispatchEvent({ type: 'click' } as Event)).toBe(false);
    }

    @Test('renders component template into console node tree')
    async registersConsoleTemplateModule() {
        const ctx = await Application.run(ConsoleTestComponent, {
            deps: [ConsoleTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleTestComponent) as ComponentRef<ConsoleTestComponent>;
            const renderer = ctx.get(ConsoleRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            expect(ref.instance.title).toBe('Console');
            expect(root.tagName).toBe('section');
            expect(renderer.renderToLines(root)).toEqual([
                'Console',
                'Ready'
            ]);
        } finally {
            await ctx.close();
        }
    }

    @Test('updates tui terminal surface from component property changes')
    async updatesTuiTerminalSurfaceFromComponentChanges() {
        const ctx = await Application.run(ConsoleTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        const output: string[] = [];
        try {
            const ref = ctx.runners.getRef(ConsoleTestComponent) as ComponentRef<ConsoleTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const surface = new TuiTerminalSurface({
                renderer,
                root,
                width: 40,
                output: { write: value => output.push(value) },
                scheduler: task => task()
            });

            expect(output.join('')).toContain('Ready');
            ref.instance.message = 'Updated';

            expect(surface.lastRenderedLines.join('\n')).toContain('Updated');
            expect(output.join('')).toContain('Updated');
            surface.destroy();
        } finally {
            await ctx.close();
        }
    }

    @Test('render batching coalesces intermediate frames into one')
    async renderBatchCoalesces() {
        let renders = 0;
        const surface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => { renders += 1; return { lines: ['frame'] }; } } as any,
            root: { addEventListener: () => undefined, removeEventListener: () => undefined } as any,
            width: 40,
            output: { write: () => undefined },
            scheduler: task => task()
        });
        const initial = renders;
        surface.beginRenderBatch();
        surface.requestRender();
        surface.requestRender();
        expect(renders).toEqual(initial);
        surface.endRenderBatch();
        expect(renders).toEqual(initial + 1);
    }

    @Test('expanding a nested v-for paints one frame after deferred bindings settle')
    async deferredBindingsCoalesceFrame() {
        const ctx = await Application.run(ConsoleDeferredExpandTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleDeferredExpandTestComponent) as ComponentRef<ConsoleDeferredExpandTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const surface = new TuiTerminalSurface({
                renderer,
                root,
                width: 60,
                height: 40,
                output: { write: () => undefined }
            });
            const original = renderer.renderToTuiLayout.bind(renderer);
            let renders = 0;
            renderer.renderToTuiLayout = (...args: Parameters<TuiRenderer['renderToTuiLayout']>) => {
                renders += 1;
                return original(...args);
            };
            try {
                ref.instance.items = [
                    ...ref.instance.items,
                    ...Array.from({ length: 12 }, (_value, index) => ({
                        lines: [`row ${index + 12} line a`, `row ${index + 12} line b`]
                    }))
                ];
                // Each new row defers its bindings; the nested line v-for defers
                // another wave. Painting between waves re-lays out the transcript.
                for (let index = 0; index < 64; index++) {
                    await Promise.resolve();
                }
                expect(renders).toEqual(1);
                expect(surface.lastRenderedLines.join('\n')).toContain('row 23 line a');
            } finally {
                renderer.renderToTuiLayout = original;
                surface.destroy();
            }
        } finally {
            await ctx.close();
        }
    }

    @Test('pager surface opens, searches, navigates and closes without a component root')
    async pagerSurfaceOpensSearchesNavigatesCloses() {
        const output: string[] = [];
        const surface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => ({ lines: [] }) } as any,
            width: 24,
            height: 6,
            output: { write: value => output.push(value) },
            scheduler: task => task()
        });
        const strip = (line: string) => line.replace(/\x1b\[[0-9;]*m/g, '');

        surface.openPager({ lines: ['alpha', 'beta needle', 'gamma', 'delta', 'epsilon', 'needle two', 'zeta', 'needle three'] });
        expect(surface.pagerOpen).toEqual(true);
        expect(surface.lastRenderedLines.map(strip)[0]).toContain('Pager');
        expect(surface.lastRenderedLines.map(strip).join('\n')).toContain('alpha');

        expect(surface.pagerSearch('needle')).toEqual(3);
        let lines = surface.lastRenderedLines.map(strip);
        expect(lines[0]).toContain('1/3');
        expect(lines.join('\n')).toContain('beta needle');

        expect(surface.pagerNextMatch()).toEqual(true);
        lines = surface.lastRenderedLines.map(strip);
        expect(lines[0]).toContain('2/3');
        expect(lines.join('\n')).toContain('needle two');

        expect(surface.pagerNextMatch()).toEqual(true);
        lines = surface.lastRenderedLines.map(strip);
        expect(lines[0]).toContain('3/3');
        expect(lines.join('\n')).toContain('needle three');

        expect(surface.pagerHandleKey('home')).toEqual(true);
        expect(surface.lastRenderedLines.map(strip).join('\n')).toContain('alpha');

        surface.closePager();
        expect(surface.pagerOpen).toEqual(false);
        surface.destroy();
    }

    @Test('pager surface renders host-supplied HUD copy')
    async pagerSurfaceHostCopy() {
        const output: string[] = [];
        const surface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => ({ lines: [] }) } as any,
            width: 30,
            height: 6,
            output: { write: value => output.push(value) },
            scheduler: task => task()
        });
        const strip = (line: string) => line.replace(/\x1b\[[0-9;]*m/g, '');
        const copy = { plain: '翻页 · Esc 关闭 · ↑↓ 滚动', withMatches: '翻页 {index}/{total} · Esc 关闭 · ↑↓ 滚动' };

        surface.openPager({ lines: ['alpha', 'beta needle'], statusCopy: copy });
        expect(surface.lastRenderedLines.map(strip)[0]).toContain('翻页 · Esc 关闭');

        expect(surface.pagerSearch('needle')).toEqual(1);
        expect(surface.lastRenderedLines.map(strip)[0]).toContain('翻页 1/1 · Esc 关闭');

        surface.closePager();
        surface.openPager({ lines: ['alpha'] });
        expect(surface.lastRenderedLines.map(strip)[0]).toContain('Pager · Esc close');
        surface.destroy();
    }

    @Test('pager surface types an incremental find')
    async pagerSurfaceIncrementalFind() {
        const output: string[] = [];
        const surface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => ({ lines: [] }) } as any,
            width: 24,
            height: 6,
            output: { write: value => output.push(value) },
            scheduler: task => task()
        });
        const strip = (line: string) => line.replace(/\x1b\[[0-9;]*m/g, '');

        surface.openPager({ lines: ['alpha', 'beta', 'gamma'] });
        expect(surface.pagerTypeChar('b')).toEqual(1);
        expect(surface.lastRenderedLines.map(strip)[0]).toContain('1/1');
        expect(surface.pagerTypeChar('e')).toEqual(1);
        expect(surface.pagerBackspace()).toEqual(1);
        expect(surface.pagerBackspace()).toEqual(0);
        surface.destroy();
    }

    @Test('pager surface highlights matches with the current one emphasized')
    async pagerSurfaceHighlightsMatches() {
        const output: string[] = [];
        const surface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => ({ lines: [] }) } as any,
            width: 40,
            height: 6,
            output: { write: value => output.push(value) },
            scheduler: task => task()
        });

        surface.openPager({ lines: ['alpha', 'beta needle and needle', 'gamma'] });
        surface.pagerSearch('needle');
        const raw = surface.lastRenderedLines.join('\n');
        expect(raw).toContain('\u001b[1;7mneedle\u001b[0m'); // current match emphasized
        expect(raw).toContain('\u001b[7mneedle\u001b[0m'); // other matches highlighted
        surface.destroy();
    }

    @Test('hides v-show nodes inside inline and flex containers')
    async hidesInlineShowNodes() {
        const ctx = await Application.run(ConsoleInlineShowTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleInlineShowTestComponent) as ComponentRef<ConsoleInlineShowTestComponent>;
            await ref.render();
            const renderer = ctx.get(TuiRenderer);
            const plain = () => renderer
                .renderToTuiLayout(ref.hostView.rootNodes as any, { width: 40 })
                .lines.join('\n')
                .replace(/\x1b\[[0-9;]*m/g, '');

            expect(plain()).toContain('Inline');
            expect(plain()).toContain('Flex');
            expect(plain()).not.toContain('Hidden');
            expect(plain()).not.toContain('Secret');

            ref.instance.visible = true;
            await Promise.resolve();
            await Promise.resolve();

            expect(plain()).toContain('InlineHidden');
            expect(plain()).toContain('Secret');
        } finally {
            await ctx.close();
        }
    }

    @Test('updates terminal surface when component host v-show changes')
    async updatesTerminalSurfaceFromHostShowDirective() {
        const ctx = await Application.run(ConsoleShowHostTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        const output: string[] = [];
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleShowHostTestComponent) as ComponentRef<ConsoleShowHostTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: ref.elementRef.nativeElement,
                width: 60,
                output: { write: value => output.push(value) }
            });
            await Promise.resolve();

            expect(surface.lastRenderedLines.some(line => line.includes('Working'))).toBe(false);

            ref.instance.visible = true;
            await Promise.resolve();
            await Promise.resolve();

            expect(surface.lastRenderedLines.some(line => line.includes('Working'))).toBe(true);
            expect(output.join('')).toContain('Working');
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('keeps stable prefix when a tracked region grows')
    async keepsStablePrefixWhenTrackedRegionGrows() {
        const ctx = await Application.run(ConsoleStableRegionTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        const output: string[] = [];
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleStableRegionTestComponent) as ComponentRef<ConsoleStableRegionTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            surface = new TuiTerminalSurface({
                renderer,
                root,
                width: 12,
                output: { write: value => output.push(value) },
                stableRegionId: 'body',
                scheduler: task => task()
            });

            const initialWrites = output.length;
            ref.instance.message = '12345678901234567890';

            expect(surface.lastRenderedLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''))).toEqual([
                'Header',
                '123456789012',
                '34567890'
            ]);
            const lastWrite = output.slice(initialWrites).join('');
            expect(lastWrite).not.toContain('Header');
            expect(lastWrite).toContain('123456789012');
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('keeps common prefix when trailing content grows without tracked regions')
    async keepsCommonPrefixWhenTrailingContentGrowsWithoutTrackedRegions() {
        const ctx = await Application.run(ConsoleStableRegionTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        const output: string[] = [];
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleStableRegionTestComponent) as ComponentRef<ConsoleStableRegionTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            surface = new TuiTerminalSurface({
                renderer,
                root,
                width: 12,
                output: { write: value => output.push(value) },
                scheduler: task => task()
            });

            const initialWrites = output.length;
            ref.instance.message = '12345678901234567890';

            expect(surface.lastRenderedLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''))).toEqual([
                'Header',
                '123456789012',
                '34567890'
            ]);
            const lastWrite = output.slice(initialWrites).join('');
            expect(lastWrite).not.toContain('Header');
            expect(lastWrite).toContain('123456789012');
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('supports v-for scoped text and events')
    async supportsVForScopedBindings() {
        const ctx = await Application.run(ConsoleLoopTestComponent, {
            deps: [ConsoleTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleLoopTestComponent) as ComponentRef<ConsoleLoopTestComponent>;
            const renderer = ctx.get(ConsoleRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const items = renderer.querySelectorAll(root, '.loop-item') as ConsoleElement[];

            expect(items.length).toBe(2);
            expect(renderer.renderToLines(root)).toEqual(['One', 'Two']);

            renderer.click(items[1]);
            expect(ref.instance.selected).toBe('2');
        } finally {
            await ctx.close();
        }
    }

    @Test('updates reused v-for view context values')
    async updatesReusedVForViewContextValues() {
        const ctx = await Application.run(ConsoleLoopUpdateTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleLoopUpdateTestComponent) as ComponentRef<ConsoleLoopUpdateTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;

            expect(renderer.renderToTuiLines(root, { width: 40 }).map(line => line.replace(/\x1b\[[0-9;]*m/g, ''))).toEqual(['› hi', '…']);

            ref.instance.items = [
                { label: '› hi' },
                { label: 'Echo: hi' }
            ];

            expect(renderer.renderToTuiLines(root, { width: 40 }).map(line => line.replace(/\x1b\[[0-9;]*m/g, ''))).toEqual(['› hi', 'Echo: hi']);
        } finally {
            await ctx.close();
        }
    }

    @Test('updates reused v-for view context values with inherited parent scope bindings')
    async updatesReusedVForViewContextValuesWithInheritedParentScope() {
        const ctx = await Application.run(ConsoleLoopScopeUpdateTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleLoopScopeUpdateTestComponent) as ComponentRef<ConsoleLoopScopeUpdateTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;

            expect(renderer.renderToTuiLines(root, { width: 40 }).map(line => line.replace(/\x1b\[[0-9;]*m/g, ''))).toEqual(['Chat One', 'Chat Two']);

            ref.instance.items = [
                { label: 'One' },
                { label: 'Updated' }
            ];

            expect(renderer.renderToTuiLines(root, { width: 40 }).map(line => line.replace(/\x1b\[[0-9;]*m/g, ''))).toEqual(['Chat One', 'Chat Updated']);
        } finally {
            await ctx.close();
        }
    }

    @Test('removes stale v-for views when the collection shrinks')
    async removesStaleVForViewsWhenCollectionShrinks() {
        const ctx = await Application.run(ConsoleLoopUpdateTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleLoopUpdateTestComponent) as ComponentRef<ConsoleLoopUpdateTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;

            expect(renderer.renderToTuiLines(root, { width: 40 }).map(line => line.replace(/\x1b\[[0-9;]*m/g, ''))).toEqual(['› hi', '…']);

            ref.instance.items = [{ label: '› hi' }];

            expect(renderer.renderToTuiLines(root, { width: 40 }).map(line => line.replace(/\x1b\[[0-9;]*m/g, ''))).toEqual(['› hi']);
        } finally {
            await ctx.close();
        }
    }

    @Test('preserves inline padding in tui renderer')
    async preservesInlinePaddingInTuiRenderer() {
        const ctx = await Application.run(ConsoleInlinePaddingTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleInlinePaddingTestComponent) as ComponentRef<ConsoleInlinePaddingTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToTuiLines(root, { width: 12 }).map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            expect(lines[0]).toBe(' › hi       ');
            expect(lines[0].length).toBe(12);
        } finally {
            await ctx.close();
        }
    }

    @Test('preserves preformatted brand line spacing in tui renderer')
    async preservesPreformattedBrandLineSpacingInTuiRenderer() {
        const ctx = await Application.run(ConsoleBrandLinesTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleBrandLinesTestComponent) as ComponentRef<ConsoleBrandLinesTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToTuiLines(root, { width: 40 }).map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            expect(lines[0]).toBe('╭──────────────────────────╮');
            expect(lines[1]).toBe('│        TSDI-AGENT        │');
            expect(lines[1].length).toBe(lines[0].length);
            expect(lines[2].length).toBe(lines[0].length);
            expect(lines[3]).toBe('╰──────────────────────────╯');
        } finally {
            await ctx.close();
        }
    }

    @Test('renders ansi styles through tui renderer')
    async rendersAnsiStylesThroughTuiRenderer() {
        const ctx = await Application.run(ConsoleStyleTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleStyleTestComponent) as ComponentRef<ConsoleStyleTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToTuiLines(root, { width: 20 });
            expect(lines.length).toBeGreaterThan(0);
            expect(lines[0]).toContain('\x1b[');
            expect(lines[0]).toContain('Styled');
        } finally {
            await ctx.close();
        }
    }

    @Test('renders italic, underline, and strike-through styles in tui output')
    async rendersDecorationStylesThroughTuiRenderer() {
        const ctx = await Application.run(ConsoleDecorationTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleDecorationTestComponent) as ComponentRef<ConsoleDecorationTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToTuiLines(root, { width: 20 });
            expect(lines[0]).toContain('\x1b[3m');
            expect(lines[0]).toContain('\x1b[4m');
            expect(lines[0]).toContain('\x1b[9m');
            expect(lines[0]).toContain('Decorated');
        } finally {
            await ctx.close();
        }
    }

    @Test('renders placeholder text with dimmer placeholder style')
    async rendersPlaceholderTextWithDarkerStyle() {
        const ctx = await Application.run(ConsolePlaceholderTextareaTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsolePlaceholderTextareaTestComponent) as ComponentRef<ConsolePlaceholderTextareaTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToTuiLines(root, { width: 40 });
            expect(lines[0]).toContain('Ask code or files');
            expect(lines[0]).toContain('[38;2;110;118;129m');
        } finally {
            await ctx.close();
        }
    }

    @Test('renders framed panel blocks through tui renderer')
    async rendersFramedPanelBlocksThroughTuiRenderer() {
        const ctx = await Application.run(ConsolePanelTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsolePanelTestComponent) as ComponentRef<ConsolePanelTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToTuiLines(root, { width: 24 });
            expect(lines.some(line => line.includes('┌'))).toBe(true);
            expect(lines.some(line => line.includes('┐'))).toBe(true);
            expect(lines.some(line => line.includes('│'))).toBe(true);
            expect(lines.some(line => line.includes('Panel'))).toBe(true);
            expect(lines.some(line => line.includes('Body'))).toBe(true);
            expect(lines.some(line => line.includes('\x1b['))).toBe(true);
        } finally {
            await ctx.close();
        }
    }

    @Test('blockGap="none" opts a framed block out of the trailing spacer row')
    async blockGapOptsOutOfTrailingSpacer() {
        const ctx = await Application.run(ConsoleBlockGapTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleBlockGapTestComponent) as ComponentRef<ConsoleBlockGapTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToTuiLines(root, { width: 24 })
                .map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            const defaults = lines.findIndex(line => line.includes('Default'));
            const optOut = lines.findIndex(line => line.includes('Opt out'));
            const tail = lines.findIndex(line => line.includes('tail'));
            expect(defaults).toBeGreaterThanOrEqual(0);
            expect(optOut).toBeGreaterThan(defaults);
            expect(tail).toBeGreaterThan(optOut);
            // The default framed block keeps one blank spacer row before the
            // next block; the opted-out block is followed directly by the label.
            expect(lines[optOut - 2].trim()).toEqual('');
            expect(lines[tail - 1].trim().startsWith('└')).toEqual(true);
        } finally {
            await ctx.close();
        }
    }

    @Test('wraps bordered block content to the inner width without dropping characters')
    async wrapsBorderedBlockContentToInnerWidth() {
        const ctx = await Application.run(ConsoleBorderedWrapTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleBorderedWrapTestComponent) as ComponentRef<ConsoleBorderedWrapTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToTuiLines(root, { width: 16 });
            const content = lines
                .filter(line => !/[\u250c\u2510\u2514\u2518]/.test(line))
                .map(line => line.replace(/\x1b\[[0-9;]*m/g, '').replace(/[\u2502]/g, '').trim())
                .join('');
            expect(content).toBe('abcdefghijklmnopqrstuvwxyz');
        } finally {
            await ctx.close();
        }
    }

    @Test('keeps full content for a railed row that uses border-left plus background and padding')
    async keepsFullContentForRailedRow() {
        const ctx = await Application.run(ConsoleRailedRowTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleRailedRowTestComponent) as ComponentRef<ConsoleRailedRowTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToTuiLines(root, { width: 16 });
            const content = lines
                .map(line => line.replace(/\x1b\[[0-9;]*m/g, '').replace(/[\u2502]/g, '').trim())
                .join('');
            expect(content).toBe('abcdefghijklmnopqrstuvwxyz');
        } finally {
            await ctx.close();
        }
    }

    @Test('paints a left rail for a border-left row without closing it into a full box')
    async paintsLeftRailForBorderLeftRow() {
        const ctx = await Application.run(ConsoleRailedRowTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleRailedRowTestComponent) as ComponentRef<ConsoleRailedRowTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer
                .renderToTuiLines(root, { width: 16 })
                .map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            const rows = lines.filter(line => line.trim().length > 0);
            rows.forEach(line => expect(line.startsWith('\u2502')).toBeTruthy());
            expect(lines.some(line => /[\u250c\u2510\u2514\u2518]/.test(line))).toBeFalsy();
            expect(rows.map(line => line.replace(/[\u2502]/g, '').trim()).join(''))
                .toBe('abcdefghijklmnopqrstuvwxyz');
        } finally {
            await ctx.close();
        }
    }

    @Test('renders panel body at natural height before footer when height is unset')
    rendersPanelBodyAtNaturalHeightBeforeFooterWhenHeightIsUnset() {
        const lines = renderPanel('Tasks', ['one', 'two', 'three'], 24, undefined, {
            footerLines: ['status ready']
        });
        expect(lines).toEqual([
            'Tasks',
            '  one',
            '  two',
            '  three',
            'status ready'
        ]);
    }

    @Test('clips panel body only when height is set')
    clipsPanelBodyOnlyWhenHeightIsSet() {
        expect(renderPanel('Tasks', ['one', 'two', 'three'], 24, 4, {
            footerLines: ['footer']
        })).toEqual(['Tasks', '  two', '  three', 'footer']);
        expect(renderPanel('Tasks', ['hidden'], 24, 2, {
            footerLines: ['footer']
        })).toEqual(['Tasks', 'footer']);
        expect(renderPanel('Tasks', ['hidden'], 24, 2, {
            footerLines: ['footer one', 'footer two']
        })).toEqual(['Tasks', 'footer one', 'footer two']);
    }

    @Test('toggles panel summary and detail through tui renderer')
    async togglesPanelSummaryAndDetailThroughTuiRenderer() {
        const ctx = await Application.run(ConsoleFoldPanelTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleFoldPanelTestComponent) as ComponentRef<ConsoleFoldPanelTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            surface = new TuiTerminalSurface({
                renderer,
                root,
                width: 48,
                output: { write() {} }
            });
            await Promise.resolve();
            await Promise.resolve();

            expect(surface.lastRenderedLines.join('\n')).toContain('Preview');
            expect(surface.lastRenderedLines.join('\n')).toContain('line 1');
            expect(surface.lastRenderedLines.join('\n')).toContain('line 2');
            expect(surface.lastRenderedLines.join('\n')).toContain('… 2 more lines');
            expect(surface.lastRenderedLines.join('\n')).not.toContain('line 4');
            expect(surface.lastRenderedLines.join('\n')).toContain('点击展开');

            const expandRow = surface.lastRenderedLines.findIndex(line => line.includes('点击展开'));
            expect(expandRow).toBeGreaterThanOrEqual(0);
            expect(surface.dispatchMouse({
                button: 0,
                x: 3,
                y: expandRow + 1,
                release: true
            })).toBe(true);
            await Promise.resolve();
            await Promise.resolve();

            expect(surface.lastRenderedLines.join('\n')).toContain('line 4');
            expect(surface.lastRenderedLines.join('\n')).not.toContain('… 2 more lines');
            expect(surface.lastRenderedLines.join('\n')).toContain('点击折叠');

            const collapseRow = surface.lastRenderedLines.findIndex(line => line.includes('点击折叠'));
            expect(surface.dispatchMouse({
                button: 0,
                x: 3,
                y: collapseRow + 1,
                release: true
            })).toBe(true);
            await Promise.resolve();
            await Promise.resolve();

            expect(surface.lastRenderedLines.join('\n')).toContain('… 2 more lines');
            expect(surface.lastRenderedLines.join('\n')).not.toContain('line 4');
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('owns focus in the console document and focuses the mouse hit target')
    async focusesMouseHitTarget() {
        const renderer = new TuiRenderer();
        const root = renderer.createElement('div');
        const first = renderer.createElement('textarea');
        const second = renderer.createElement('textarea');
        first.setAttribute('value', 'first');
        second.setAttribute('value', 'second');
        renderer.appendChild(root, first);
        renderer.appendChild(root, second);
        const events: string[] = [];
        first.addEventListener('focus', () => events.push('first:focus'));
        first.addEventListener('blur', () => events.push('first:blur'));
        second.addEventListener('focus', () => events.push('second:focus'));
        second.addEventListener('keydown', (event: any) => events.push(`second:key:${event.key}`));
        const surface = new TuiTerminalSurface({ renderer, root, width: 40, output: { write() {} } });
        try {
            await Promise.resolve();
            expect(surface.clickTargets.length).toBe(2);
            surface.dispatchMouse({ button: 0, x: 1, y: 1, release: false });
            expect(surface.dispatchMouse({ button: 0, x: 1, y: 1, release: true })).toBe(true);
            expect(renderer.document.activeElement).toBe(first);
            expect(first.focused).toBe(true);

            surface.dispatchMouse({ button: 0, x: 1, y: 2, release: false });
            expect(surface.dispatchMouse({ button: 0, x: 1, y: 2, release: true })).toBe(true);
            expect(renderer.document.activeElement).toBe(second);
            expect(first.focused).toBe(false);
            expect(surface.dispatchKey({ key: 'PageUp' })).toBe(true);
            expect(events).toEqual(['first:focus', 'first:blur', 'second:focus', 'second:key:PageUp']);
            renderer.removeChild(root, second);
            expect(renderer.document.activeElement).toBe(null);
        } finally {
            surface.destroy();
        }
    }

    @Test('updates projected panel summary and body from dynamic v-for and v-if content')
    async updatesProjectedPanelContent() {
        const ctx = await Application.run(ConsoleFoldPanelTestComponent, {
            deps: [ConsoleTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleFoldPanelTestComponent) as ComponentRef<ConsoleFoldPanelTestComponent>;
            const panel = ref.hostView.query(PanelComponent) as ComponentRef<PanelComponent>;

            expect(panel.instance.headerLines).toEqual(['Preview']);
            expect(panel.instance.summaryLines).toEqual(['line 1', 'line 2', '… 2 more lines']);
            expect(panel.instance.bodyLines).toEqual(['line 1', 'line 2', 'line 3', 'line 4', 'Footer']);
            expect(panel.instance.hasSummary).toBe(true);
            expect(panel.instance.bodyVisible).toBe(false);
            expect(panel.instance.toggleLabel).toBe('点击展开');

            panel.instance.locale = 'en-US';
            expect(panel.instance.toggleLabel).toBe('Click to expand');

            panel.instance.expandText = 'Show details';
            panel.instance.collapseText = 'Hide details';
            expect(panel.instance.toggleLabel).toBe('Show details');

            ref.instance.summaryLines = ['Updated summary'];
            ref.instance.detailLines = ['Updated body', 'Second body line'];
            ref.instance.showFooter = false;

            expect(panel.instance.summaryLines).toEqual(['Updated summary']);
            expect(panel.instance.bodyLines).toEqual(['Updated body', 'Second body line']);

            panel.instance.toggle();
            expect(panel.instance.expanded).toBe(true);
            expect(panel.instance.bodyVisible).toBe(true);
            expect(panel.instance.toggleLabel).toBe('Hide details');

            ref.instance.summaryLines = [];
            await Promise.resolve();
            await Promise.resolve();
            panel.instance.expanded = false;
            expect(panel.instance.hasSummary).toBe(false);
            expect(panel.instance.bodyVisible).toBe(true);
            panel.instance.toggle();
            expect(panel.instance.expanded).toBe(false);
        } finally {
            await ctx.close();
        }
    }


    @Test('prefers six digit hex colors in tui renderer')
    prefersSixDigitHexColors() {
        const renderer = new TuiRenderer();
        expect((renderer as any).extractHexColor('background: #0d1117;')).toBe('#0d1117');
        expect((renderer as any).extractHexColor('color: #abc;')).toBe('#abc');
    }

    @Test('fits cjk content by terminal display width in tui renderer')
    async fitsCjkContentByDisplayWidth() {
        const ctx = await Application.run(ConsoleCjkTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleCjkTestComponent) as ComponentRef<ConsoleCjkTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToTuiLines(root, { width: 16 });
            expect(lines.some(line => line.includes('你好世界'))).toBe(true);
            expect(lines.every(line => !line.includes('�'))).toBe(true);
        } finally {
            await ctx.close();
        }
    }

    @Test('renders textarea content through tui renderer')
    async rendersTextareaContentThroughTuiRenderer() {
        const ctx = await Application.run(ConsoleTextareaTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleTextareaTestComponent) as ComponentRef<ConsoleTextareaTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToTuiLines(root, { width: 24 });
            expect(lines.some(line => line.includes('line1'))).toBe(true);
            expect(lines.some(line => line.includes('line2'))).toBe(true);
            expect(lines.some(line => line.includes('>'))).toBe(true);
        } finally {
            await ctx.close();
        }
    }

    @Test('renders focused textarea cursor and continuation prompt through tui renderer')
    async rendersFocusedTextareaCursorThroughTuiRenderer() {
        const ctx = await Application.run(ConsoleTextareaFocusedTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleTextareaFocusedTestComponent) as ComponentRef<ConsoleTextareaFocusedTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToTuiLines(root, { width: 24 });
            const layout = renderer.renderToTuiLayout(root, { width: 24 });
            expect(lines.some(line => line.includes('>'))).toBe(true);
            expect(lines.some(line => line.includes('.. '))).toBe(true);
            expect(lines.some(line => line.includes('\x1b['))).toBe(true);
            expect(layout.cursorTargets).toEqual([{
                id: 'draft',
                row: 1,
                column: 4
            }]);
            const narrowLayout = renderer.renderToTuiLayout(root, { width: 10 });
            expect(narrowLayout.lines.some(line => line.includes('...'))).toBe(false);
        } finally {
            await ctx.close();
        }
    }

    @Test('leaves the final terminal column unpainted for an unbordered input background')
    async leavesFinalColumnUnpaintedForInputBackground() {
        const ctx = await Application.run(ConsoleNestedTextareaTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleNestedTextareaTestComponent) as ComponentRef<ConsoleNestedTextareaTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToTuiLines(root, { width: 24 });
            const visibleWidths = lines.map(line => getDisplayWidth(line.replace(/\x1b\[[0-9;]*m/g, '')));
            expect(visibleWidths.some(width => width === 23)).toBe(true);
            expect(visibleWidths.every(width => width <= 23)).toBe(true);
        } finally {
            await ctx.close();
        }
    }

    @Test('does not add extra spacer rows for plain div wrappers around inputs')
    async avoidsExtraSpacerRowsForPlainDivWrappers() {
        const ctx = await Application.run(ConsoleNestedTextareaTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleNestedTextareaTestComponent) as ComponentRef<ConsoleNestedTextareaTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const layout = renderer.renderToTuiLayout(root, { width: 20 });
            const visible = layout.lines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            const inputRow = visible.findIndex(line => line.includes('> hi'));
            expect(inputRow).toBeGreaterThan(0);
            expect(layout.cursorTargets).toEqual([{
                id: 'draft',
                row: inputRow,
                column: 3
            }]);
            expect(visible[inputRow - 1].trim()).toBe('');
            let blankRowsAfterInput = 0;
            for (let index = inputRow + 1; index < visible.length; index++) {
                if (visible[index].trim()) {
                    break;
                }
                blankRowsAfterInput += 1;
            }
            expect(blankRowsAfterInput).toBeLessThanOrEqual(1);
        } finally {
            await ctx.close();
        }
    }

    @Test('renders select window and detail preview through tui renderer')
    async rendersSelectWindowThroughTuiRenderer() {
        const ctx = await Application.run(ConsoleSelectTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleSelectTestComponent) as ComponentRef<ConsoleSelectTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const lines = renderer.renderToTuiLines(root, { width: 48 });
            expect(lines.some(line => line.includes('Help'))).toBe(true);
            expect(lines.some(line => line.includes('2. /messages'))).toBe(true);
            expect(lines.some(line => /1\. \/help\s{4,}Show help/.test(line))).toBe(true);
            expect(lines.some(line => /2\. \/messages\s{2,}Browse messages/.test(line))).toBe(true);
            expect(lines.some(line => line.includes('Preview'))).toBe(true);
            expect(lines.some(line => line.includes('Browse messages'))).toBe(true);
        } finally {
            await ctx.close();
        }
    }

    @Test('records render regions declared by console directives')
    async recordsRenderRegionsThroughTuiRenderer() {
        const ctx = await Application.run(ConsoleRegionTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleRegionTestComponent) as ComponentRef<ConsoleRegionTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const layout = renderer.renderToTuiLayout(root, { width: 20 });
            expect(layout.regions.find(region => region.id === 'input')).toEqual({
                id: 'input',
                startRow: 0,
                endRow: 1
            });
        } finally {
            await ctx.close();
        }
    }

    @Test('records nested render regions after parent block offsets')
    async recordsNestedRenderRegionsAfterOffsets() {
        const ctx = await Application.run(ConsoleNestedRegionTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleNestedRegionTestComponent) as ComponentRef<ConsoleNestedRegionTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const layout = renderer.renderToTuiLayout(root, { width: 20 });
            const region = layout.regions.find(item => item.id === 'inner');
            expect(region?.startRow).toBe(1);
            expect(region?.endRow).toBe(2);
        } finally {
            await ctx.close();
        }
    }

    @Test('records render regions for all base tui directives')
    async recordsRenderRegionsForAllBaseTuiDirectives() {
        const ctx = await Application.run(ConsoleAllRegionTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(ConsoleAllRegionTestComponent) as ComponentRef<ConsoleAllRegionTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            const layout = renderer.renderToTuiLayout(root, { width: 32 });
            const regionIds = layout.regions.map(region => region.id);
            ['label-region', 'span-region', 'input-region', 'textarea-region', 'select-region', 'break-region'].forEach(id => {
                expect(regionIds).toContain(id);
                expect(layout.regions.find(region => region.id === id)?.endRow).toBeGreaterThanOrEqual(
                    layout.regions.find(region => region.id === id)?.startRow || 0
                );
            });
        } finally {
            await ctx.close();
        }
    }

    @Test('resolves console enter actions at the base input layer')
    resolvesConsoleEnterActions() {
        expect(resolveConsoleEnterAction()).toBe('submit');
        expect(resolveConsoleEnterAction({ ctrlKey: true })).toBe('newline');
        expect(resolveConsoleEnterAction({ altKey: true })).toBe('newline');
        expect(resolveConsoleEnterAction({ hasSelectMenu: true })).toBe('confirm-selection');
    }

    @Test('renders select menu descriptions as compact table rows')
    rendersSelectMenuDescriptionsAsCompactTableRows() {
        const lines = renderSelectMenu('Commands', [
            { label: '/a', value: '/a', description: 'short' },
            { label: '/very-long-command', value: '/very-long-command', description: 'very long command description that should not flood the menu' }
        ], 0);
        expect(lines.some(line => /\/a\s{10,}short/.test(line))).toBe(true);
        expect(lines.some(line => line.includes('very long command description...'))).toBe(true);
        expect(lines.every(line => !line.includes('should not flood'))).toBe(true);
    }

    @Test('resolves terminal menu input keys in the base console layer')
    resolvesTerminalMenuInputKeys() {
        expect(resolveTerminalMenuInputKey('down')).toBe('down');
        expect(resolveTerminalMenuInputKey('escape')).toBe('');
        expect(resolveTerminalMenuInputKey('', '2', { blockingMenu: true })).toBe('2');
        expect(resolveTerminalMenuInputKey('', '2', { blockingMenu: false })).toBe('');
        expect(resolveTerminalMenuNextIndex(0, 3, -1)).toBe(2);
        expect(resolveTerminalMenuNextIndex(2, 3, 1)).toBe(0);
        expect(resolveTerminalMenuNextIndex(0, 0, 1)).toBe(-1);
    }

    @Test('decodes split terminal input control sequences in the base console layer')
    decodesSplitTerminalInputControlSequences() {
        const decoder = new TerminalInputSequenceDecoder();
        expect(decoder.decode('\u001b')).toEqual({ text: '', partial: true });
        expect(decoder.decode('[')).toEqual({ text: '', partial: true });
        expect(decoder.decode('B')).toEqual({ text: '\u001b[B', controlKey: 'down', partial: false });
        expect(decoder.decode('\u001b[A')).toEqual({ text: '\u001b[A', controlKey: 'up', partial: false });
        expect(decoder.decode('x')).toEqual({ text: 'x', partial: false });
    }

    @Test('tokenizes batched terminal input sequences into separate keys')
    tokenizesBatchedTerminalInputSequences() {
        const decoder = new TerminalInputSequenceDecoder();
        expect(decoder.decodeAll('\u001b[A\u001b[A\u001b[B')).toEqual([
            { text: '\u001b[A', controlKey: 'up', partial: false },
            { text: '\u001b[A', controlKey: 'up', partial: false },
            { text: '\u001b[B', controlKey: 'down', partial: false }
        ]);
        expect(decoder.decodeAll('\u001b[5~\u001b[6~')).toEqual([
            { text: '\u001b[5~', controlKey: 'pageup', partial: false },
            { text: '\u001b[6~', controlKey: 'pagedown', partial: false }
        ]);
        expect(decoder.decodeAll('a\u001b[Ab')).toEqual([
            { text: 'a', partial: false },
            { text: '\u001b[A', controlKey: 'up', partial: false },
            { text: 'b', partial: false }
        ]);
        expect(decoder.decodeAll('\u001b\r')).toEqual([{ text: '\u001b\r', partial: false }]);
        expect(decoder.decodeAll('\u001b[')).toEqual([{ text: '', partial: true }]);
        expect(decoder.decodeAll('A')).toEqual([{ text: '\u001b[A', controlKey: 'up', partial: false }]);
    }

    @Test('splits Enter/Tab that arrive in the same read as their text')
    tokenizesTrailingEnterAndTab() {
        const decoder = new TerminalInputSequenceDecoder();
        // Fast typing / a pasted line: the menu must see the Enter as its own
        // key, otherwise the raw prefix is submitted (`Ambiguous command`).
        expect(decoder.decodeAll('/se\r')).toEqual([
            { text: '/se', partial: false },
            { text: '\r', controlKey: 'return', partial: false }
        ]);
        expect(decoder.decodeAll('/se\t')).toEqual([
            { text: '/se', partial: false },
            { text: '\t', controlKey: 'tab', partial: false }
        ]);
        expect(decoder.decodeAll('alpha\tbeta')).toEqual([
            { text: 'alpha', partial: false },
            { text: '\t', controlKey: 'tab', partial: false },
            { text: 'beta', partial: false }
        ]);
        // A CR in the middle of a read stays a pasted newline; only a trailing
        // CR is the Enter key.
        expect(decoder.decodeAll('line1\rline2')).toEqual([{ text: 'line1\rline2', partial: false }]);
        expect(decoder.decodeAll('line1\nline2')).toEqual([{ text: 'line1\nline2', partial: false }]);
        expect(decoder.decodeAll('line1\r')).toEqual([
            { text: 'line1', partial: false },
            { text: '\r', controlKey: 'return', partial: false }
        ]);
    }

    @Test('extracts bracketed paste payloads and preserves embedded newlines')
    decodesBracketedPaste() {
        const decoder = new TerminalInputSequenceDecoder();
        expect(decoder.decodeAll('\u001b[200~line1\nline2\u001b[201~')).toEqual([
            { text: 'line1\nline2', paste: true, partial: false }
        ]);
        // A plain key after the paste terminator is still tokenized separately.
        expect(decoder.decodeAll('\u001b[200~abc\u001b[201~\r')).toEqual([
            { text: 'abc', paste: true, partial: false },
            { text: '\r', controlKey: 'return', partial: false }
        ]);

        // The paste terminator may arrive in a later read.
        const split = new TerminalInputSequenceDecoder();
        expect(split.decode('\u001b[200~hello\nworld')).toEqual({ text: '', partial: true });
        expect(split.decode('\u001b[201~')).toEqual({ text: 'hello\nworld', paste: true, partial: false });
    }

    @Test('decodes split terminal mouse sequences in the base console layer')
    decodesSplitTerminalMouseSequences() {
        const decoder = new TerminalInputSequenceDecoder();
        expect(decoder.decode('\u001b[<0;12;7')).toEqual({ text: '', partial: true });
        expect(decoder.decode('m')).toEqual({
            text: '\u001b[<0;12;7m',
            mouse: {
                button: 0,
                x: 12,
                y: 7,
                release: true
            },
            partial: false
        });
    }

    @Test('decodes X10 mouse events so touch taps work without SGR support')
    decodesX10MouseEvents() {
        const decoder = new TerminalInputSequenceDecoder();
        const x = String.fromCharCode(12 + 32);
        const y = String.fromCharCode(7 + 32);
        const press = `\u001b[M ${x}${y}`;
        expect(decoder.decode(press)).toEqual({
            text: press,
            mouse: { button: 0, x: 12, y: 7, release: false },
            partial: false
        });
        const release = `\u001b[M#${x}${y}`;
        expect(decoder.decode(release)).toEqual({
            text: release,
            mouse: { button: 0, x: 12, y: 7, release: true },
            partial: false
        });
        const wheel = `\u001b[M\u0060${x}${y}`;
        expect(decoder.decode(wheel)).toEqual({
            text: wheel,
            mouse: { button: 64, x: 12, y: 7, release: false },
            partial: false
        });
        // The payload may arrive in separate reads.
        const split = new TerminalInputSequenceDecoder();
        expect(split.decode('\u001b[M ')).toEqual({ text: '', partial: true });
        expect(split.decode(`${x}${y}`)).toEqual({
            text: `\u001b[M ${x}${y}`,
            mouse: { button: 0, x: 12, y: 7, release: false },
            partial: false
        });
        // Batched reads must also recognize the X10 sequence between text runs.
        const batched = new TerminalInputSequenceDecoder();
        const results = batched.decodeAll(`a${press}b`);
        expect(results.some(result => result.mouse?.x === 12 && result.mouse?.y === 7)).toEqual(true);
    }

    @Test('decodes terminal mouse motion events for drag detection')
    decodesTerminalMouseMotionEventsForDragDetection() {
        const decoder = new TerminalInputSequenceDecoder();
        expect(decoder.decode('\u001b[<32;12;7M')).toEqual({
            text: '\u001b[<32;12;7M',
            mouse: {
                button: 32,
                x: 12,
                y: 7,
                release: false
            },
            partial: false
        });
    }

    @Test('dispatches tui mouse clicks to clickable nodes')
    async dispatchesTuiMouseClicks() {
        const ctx = await Application.run(ConsoleLoopTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleLoopTestComponent) as ComponentRef<ConsoleLoopTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            surface = new TuiTerminalSurface({
                renderer,
                root,
                width: 40,
                output: { write() {} }
            });
            await Promise.resolve();
            await Promise.resolve();

            const targetRow = surface.lastRenderedLines.findIndex(line => line.includes('Two'));
            expect(targetRow).toBeGreaterThanOrEqual(0);
            expect(surface.dispatchMouse({
                button: 0,
                x: 1,
                y: targetRow + 1,
                release: true
            })).toBe(true);
            expect(ref.instance.selected).toBe('2');
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('scrolls the rendered transcript by terminal rows while keeping the footer fixed')
    async scrollsRenderedTranscriptViewport() {
        const ctx = await Application.run(ConsoleViewportTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleViewportTestComponent) as ComponentRef<ConsoleViewportTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: ref.hostView.rootNodes[0] as ConsoleElement,
                width: 40,
                height: 8,
                output: { write() {} }
            });
            await Promise.resolve();
            await Promise.resolve();

            expect(surface.lastRenderedLines.some(line => line.includes('transcript 30'))).toBe(true);
            expect(surface.lastRenderedLines[surface.lastRenderedLines.length - 1]).toContain('fixed footer');
            expect(surface.dispatchMouse({ button: 64, x: 1, y: 1, release: false })).toBe(true);
            await Promise.resolve();
            expect(surface.lastRenderedLines.some(line => line.includes('transcript 30'))).toBe(false);
            expect(surface.lastRenderedLines.some(line => line.includes('transcript 23'))).toBe(true);
            expect(surface.lastRenderedLines[surface.lastRenderedLines.length - 1]).toContain('fixed footer');

            expect(surface.dispatchMouse({ button: 65, x: 1, y: 1, release: false })).toBe(true);
            await Promise.resolve();
            expect(surface.lastRenderedLines.some(line => line.includes('transcript 30'))).toBe(true);
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('touch mode scrolls on a vertical drag instead of selecting text')
    async touchModeDragScrolls() {
        const ctx = await Application.run(ConsoleViewportTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleViewportTestComponent) as ComponentRef<ConsoleViewportTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: ref.hostView.rootNodes[0] as ConsoleElement,
                width: 40,
                height: 8,
                output: { write() {} },
                touchMode: true
            });
            await Promise.resolve();
            await Promise.resolve();

            expect(surface.lastRenderedLines.some(line => line.includes('transcript 30'))).toBe(true);
            expect(surface.dispatchMouse({ button: 0, x: 1, y: 2, release: false })).toBe(false);
            expect(surface.dispatchMouse({ button: 32, x: 1, y: 5, release: false })).toBe(true);
            await Promise.resolve();
            expect(surface.lastRenderedLines.some(line => line.includes('transcript 30'))).toBe(false);
            expect(surface.lastRenderedLines.some(line => line.includes('transcript 23'))).toBe(true);
            expect(surface.lastRenderedLines[surface.lastRenderedLines.length - 1]).toContain('fixed footer');
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('touch mode long press selects text instead of scrolling')
    async touchModeLongPressSelects() {
        const ctx = await Application.run(ConsoleViewportTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleViewportTestComponent) as ComponentRef<ConsoleViewportTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: ref.hostView.rootNodes[0] as ConsoleElement,
                width: 40,
                height: 8,
                output: { write() {} },
                touchMode: true
            });
            await Promise.resolve();
            await Promise.resolve();

            expect(surface.lastRenderedLines.some(line => line.includes('transcript 30'))).toBe(true);
            expect(surface.dispatchMouse({ button: 0, x: 1, y: 2, release: false })).toBe(false);
            // Hold past the long-press threshold, then drag: select, do not scroll.
            await new Promise(resolve => setTimeout(resolve, 500));
            expect(surface.dispatchMouse({ button: 32, x: 6, y: 5, release: false })).toBe(false);
            await Promise.resolve();
            expect(surface.lastRenderedLines.some(line => line.includes('transcript 30'))).toBe(true);
            surface.dispatchMouse({ button: 0, x: 6, y: 5, release: true });
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('refreshes tui click targets after the rendered tree shrinks')
    async refreshesTuiClickTargetsAfterRenderedTreeShrinks() {
        const ctx = await Application.run(ConsoleLoopTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleLoopTestComponent) as ComponentRef<ConsoleLoopTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            surface = new TuiTerminalSurface({
                renderer,
                root,
                width: 40,
                output: { write() {} }
            });
            await Promise.resolve();
            await Promise.resolve();

            const firstRow = surface.lastRenderedLines.findIndex(line => line.includes('One'));
            const secondRow = surface.lastRenderedLines.findIndex(line => line.includes('Two'));
            expect(firstRow).toBeGreaterThanOrEqual(0);
            expect(secondRow).toBeGreaterThanOrEqual(0);
            expect(surface.dispatchMouse({
                button: 0,
                x: 1,
                y: secondRow + 1,
                release: true
            })).toBe(true);
            expect(ref.instance.selected).toBe('2');

            ref.instance.items = [{ label: 'Only', value: '1' }];
            await Promise.resolve();
            await Promise.resolve();

            expect(surface.lastRenderedLines.some(line => line.includes('Two'))).toBe(false);
            expect(surface.dispatchMouse({
                button: 0,
                x: 1,
                y: secondRow + 1,
                release: true
            })).toBe(false);
            expect(ref.instance.selected).toBe('2');

            const onlyRow = surface.lastRenderedLines.findIndex(line => line.includes('Only'));
            expect(onlyRow).toBeGreaterThanOrEqual(0);
            expect(surface.dispatchMouse({
                button: 0,
                x: 1,
                y: onlyRow + 1,
                release: true
            })).toBe(true);
            expect(ref.instance.selected).toBe('1');
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('ignores non-release and out-of-range tui mouse clicks')
    async ignoresNonReleaseAndOutOfRangeTuiMouseClicks() {
        const ctx = await Application.run(ConsoleLoopTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleLoopTestComponent) as ComponentRef<ConsoleLoopTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            surface = new TuiTerminalSurface({
                renderer,
                root,
                width: 40,
                output: { write() {} }
            });
            await Promise.resolve();
            await Promise.resolve();

            const targetRow = surface.lastRenderedLines.findIndex(line => line.includes('Two'));
            expect(targetRow).toBeGreaterThanOrEqual(0);
            expect(surface.dispatchMouse({
                button: 0,
                x: 1,
                y: targetRow + 1,
                release: false
            })).toBe(false);
            expect(ref.instance.selected).toBe('');
            expect(surface.dispatchMouse({
                button: 0,
                x: 1,
                y: targetRow + 3,
                release: true
            })).toBe(false);
            expect(ref.instance.selected).toBe('');
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('keeps app text selection anchored when redrawing and copies on right click')
    async keepsAppTextSelectionAndCopiesOnRightClick() {
        const ctx = await Application.run(ConsoleLoopTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        const writes: string[] = [];
        const copied: string[] = [];
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleLoopTestComponent) as ComponentRef<ConsoleLoopTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            surface = new TuiTerminalSurface({
                renderer,
                root,
                width: 40,
                output: { write: (value: string) => writes.push(value) },
                onTextCopied: text => copied.push(text)
            });
            await Promise.resolve();
            await Promise.resolve();

            const targetRow = surface.lastRenderedLines.findIndex(line => line.includes('Two'));
            expect(targetRow).toBeGreaterThanOrEqual(0);
            const originalLayout = renderer.renderToTuiLayout.bind(renderer) as any;
            let layouts = 0;
            renderer.renderToTuiLayout = ((...args: any[]) => { layouts += 1; return originalLayout(...(args as [any, any])); }) as any;
            const layoutsBeforeSelection = layouts;
            surface.dispatchMouse({ button: 0, x: 2, y: targetRow + 1, release: false });
            surface.dispatchMouse({ button: 32, x: 8, y: targetRow + 1, release: false });
            for (let index = 0; index < 10; index++) await Promise.resolve();
            expect(layouts).toEqual(layoutsBeforeSelection);
            expect(surface.getTextSelectionText()).toContain('Two');

            // A redraw keeps the selection anchored to the same source row.
            surface.requestRender();
            await Promise.resolve();
            expect(surface.getTextSelectionText()).toContain('Two');

            expect(surface.dispatchMouse({ button: 2, x: 3, y: targetRow + 1, release: false })).toBe(true);
            expect(copied.length).toEqual(1);
            expect(copied[0]).toContain('Two');
            expect(writes.join('')).toContain('\x1b]52;c;');
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('a selection repaint cannot swallow a dialog render inside a batch')
    async selectionRepaintDoesNotBypassRenderBatch() {
        let lines = ['Chat One', 'Chat Two'];
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const writes: string[] = [];
        const surface = new TuiTerminalSurface({
            renderer: {
                renderToTuiLayout: () => ({ lines, regions: [] })
            },
            root,
            width: 40,
            height: 10,
            nativeScrollback: false,
            scrollViewport: false,
            output: { write: (value: string) => writes.push(value) }
        });
        surface.render();
        surface.dispatchMouse({ button: 0, x: 2, y: 2, release: false });
        surface.dispatchMouse({ button: 32, x: 8, y: 2, release: false });
        for (let index = 0; index < 10; index++) await Promise.resolve();
        expect(surface.getTextSelectionText()).toContain('Tw');

        // A new dialog frame arrives while the selection repaint is queued.
        // The selection-only frame must not reuse the pre-dialog base lines and
        // swallow the deferred full render.
        lines = ['Chat One', 'Dialog'];
        surface.beginRenderBatch();
        surface.requestRender();
        // Extend the selection while the dialog render is pending. The old
        // fast path painted this selection against the pre-dialog base lines.
        surface.dispatchMouse({ button: 32, x: 6, y: 2, release: false });
        const writesBeforeFrame = writes.length;
        // Give a queued microtask the chance to paint. A selection-only frame
        // must not run while the transaction is still open.
        for (let index = 0; index < 10; index++) await Promise.resolve();
        expect(writes.length).toEqual(writesBeforeFrame);
        surface.endRenderBatch();
        for (let index = 0; index < 10; index++) await Promise.resolve();
        expect(surface.lastRenderedLines.join('\n').replace(/\x1b\[[0-9;]*m/g, '')).toContain('Dialog');
        surface.destroy();
    }

    @Test('selection bands keep wide glyphs so rows do not shift')
    async selectionKeepsWideGlyphs() {
        const lines = ['中文内容 abc', 'second row'];
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const surface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => ({ lines, regions: [] }) },
            root,
            width: 20,
            height: 5,
            nativeScrollback: false,
            scrollViewport: false,
            output: { write: () => undefined }
        });
        surface.render();
        // Start inside the first wide glyph (columns 0-1) and end inside a
        // later one: the highlight must snap to glyph edges instead of
        // dropping characters and shifting the rest of the row left.
        surface.dispatchMouse({ button: 0, x: 2, y: 1, release: false });
        surface.dispatchMouse({ button: 32, x: 6, y: 1, release: false });
        for (let index = 0; index < 10; index++) await Promise.resolve();
        const rendered = surface.lastRenderedLines.join('\n').replace(/\x1b\[[0-9;]*m/g, '');
        expect(rendered).toContain('中文内容 abc');
        expect(surface.getTextSelectionText()).toContain('中文内');
        surface.destroy();
    }

    @Test('app text selection stays anchored to the same transcript rows after scrolling')
    async appSelectionAnchorsAcrossScroll() {
        const ctx = await Application.run(ConsoleViewportTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleViewportTestComponent) as ComponentRef<ConsoleViewportTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: ref.hostView.rootNodes[0] as ConsoleElement,
                width: 40,
                height: 8,
                output: { write: () => undefined }
            });
            await Promise.resolve();
            await Promise.resolve();
            const targetRow = surface.lastRenderedLines.findIndex(line => line.includes('transcript 28'));
            expect(targetRow).toBeGreaterThanOrEqual(0);
            surface.dispatchMouse({ button: 0, x: 1, y: targetRow + 1, release: false });
            surface.dispatchMouse({ button: 32, x: 30, y: targetRow + 1, release: false });
            const before = surface.getTextSelectionText();
            expect(before).toContain('transcript 28');

            expect(surface.scrollViewport(3)).toBe(true);
            await Promise.resolve();
            expect(surface.getTextSelectionText()).toEqual(before);
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('double click selects a token and triple click selects the row')
    async multiClickSelection() {
        const ctx = await Application.run(ConsoleViewportTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleViewportTestComponent) as ComponentRef<ConsoleViewportTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const writes: string[] = [];
            surface = new TuiTerminalSurface({
                renderer,
                root: ref.hostView.rootNodes[0] as ConsoleElement,
                width: 40,
                height: 8,
                output: { write: (value: string) => writes.push(value) }
            });
            await Promise.resolve();
            await Promise.resolve();
            const targetRow = surface.lastRenderedLines.findIndex(line => line.includes('transcript 28'));
            expect(targetRow).toBeGreaterThanOrEqual(0);
            const y = targetRow + 1;
            surface.dispatchMouse({ button: 0, x: 3, y, release: false });
            surface.dispatchMouse({ button: 0, x: 3, y, release: true });
            surface.dispatchMouse({ button: 0, x: 3, y, release: false });
            for (let index = 0; index < 10; index++) await Promise.resolve();
            expect(surface.getTextSelectionText()).toEqual('transcript');
            writes.length = 0;
            expect(surface.dispatchMouse({ button: 2, x: 3, y, release: false })).toBe(true);
            expect(writes.join('')).toContain('\x1b]52;c;');

            surface.dispatchMouse({ button: 0, x: 3, y, release: true });
            surface.dispatchMouse({ button: 0, x: 3, y, release: false });
            for (let index = 0; index < 10; index++) await Promise.resolve();
            expect(surface.getTextSelectionText()).toEqual('transcript 28');
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('selecting text on a wrapped continuation row keeps that row text')
    async wrappedRowSelection() {
        const ctx = await Application.run(ConsoleWrapTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleWrapTestComponent) as ComponentRef<ConsoleWrapTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: ref.hostView.rootNodes[0] as ConsoleElement,
                width: 20,
                output: { write: () => undefined }
            });
            await Promise.resolve();
            await Promise.resolve();
            const rows = surface.lastRenderedLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
            const rowIndex = rows.findIndex(line => line.includes('charlie') || line.includes('bravo'));
            expect(rowIndex).toBeGreaterThanOrEqual(0);
            const y = rowIndex + 1;
            surface.dispatchMouse({ button: 0, x: 1, y, release: false });
            surface.dispatchMouse({ button: 32, x: 6, y, release: false });
            for (let index = 0; index < 10; index++) await Promise.resolve();
            const expected = rows[rowIndex].slice(0, 5).replace(/\s+$/, '');
            expect(surface.getTextSelectionText()).toEqual(expected);
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('a one-cell drag selects text instead of clicking')
    async oneCellDragSelects() {
        const lines = ['alpha beta', 'second row'];
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const surface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => ({ lines, regions: [] }) },
            root,
            width: 40,
            height: 5,
            nativeScrollback: false,
            scrollViewport: false,
            output: { write: () => undefined }
        });
        surface.render();
        surface.dispatchMouse({ button: 0, x: 2, y: 1, release: false });
        surface.dispatchMouse({ button: 32, x: 3, y: 1, release: false });
        for (let index = 0; index < 10; index++) await Promise.resolve();
        expect(surface.getTextSelectionText()).toEqual('l');
        expect(surface.dispatchMouse({ button: 0, x: 3, y: 1, release: true })).toBe(false);
        expect(surface.getTextSelectionText()).toEqual('l');
        surface.destroy();
    }

    @Test('an over-wide line keeps its selection band when fitted')
    async overWideSelectionKeepsBand() {
        const lines = ['x'.repeat(25), 'short'];
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const surface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => ({ lines, regions: [] }) },
            root,
            width: 20,
            height: 4,
            nativeScrollback: false,
            scrollViewport: false,
            output: { write: () => undefined }
        });
        surface.render();
        surface.dispatchMouse({ button: 0, x: 1, y: 1, release: false });
        surface.dispatchMouse({ button: 32, x: 6, y: 1, release: false });
        for (let index = 0; index < 10; index++) await Promise.resolve();
        const painted = (surface as any).renderedLines[0] as string;
        expect(painted).toContain('\x1b[7m');
        expect(getDisplayWidth(painted.replace(/\x1b\[[0-9;]*m/g, ''))).toBeLessThanOrEqual(20);
        surface.destroy();
    }

    @Test('selection paints the first visible row after scrolling')
    async topRowSelectionPaints() {
        const ctx = await Application.run(ConsoleViewportTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleViewportTestComponent) as ComponentRef<ConsoleViewportTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: ref.hostView.rootNodes[0] as ConsoleElement,
                width: 40,
                height: 8,
                output: { write: () => undefined }
            });
            await Promise.resolve();
            await Promise.resolve();
            expect(surface.scrollViewportToEdge('start')).toBe(true);
            for (let index = 0; index < 10; index++) await Promise.resolve();
            surface.dispatchMouse({ button: 0, x: 1, y: 1, release: false });
            surface.dispatchMouse({ button: 32, x: 10, y: 1, release: false });
            for (let index = 0; index < 10; index++) await Promise.resolve();
            expect(surface.getTextSelectionText()).not.toEqual('');
            expect((surface as any).renderedLines.join('\n')).toContain('\x1b[7m');
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('a text selection pauses sticky follow until it is cleared')
    async selectionPausesStickyFollow() {
        let transcript = Array.from({ length: 8 }, (_value, index) => `row ${index + 1}`);
        const footer = ['status', ' > input'];
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const surface = new TuiTerminalSurface({
            renderer: {
                renderToTuiLayout: () => ({
                    lines: [...transcript, ...footer],
                    regions: [
                        { id: 'transcript', startRow: 0, endRow: transcript.length },
                        { id: 'footer', startRow: transcript.length, endRow: transcript.length + footer.length }
                    ]
                })
            },
            root,
            width: 30,
            height: 5,
            output: { write: () => undefined }
        });
        surface.render();
        const box = (surface as any).scrollBox;
        const topBefore = box.top;
        const maxBefore = box.maxTop;
        expect(box.following).toBe(true);

        // Last visible transcript row (footer occupies the two rows below it).
        surface.dispatchMouse({ button: 0, x: 1, y: 3, release: false });
        surface.dispatchMouse({ button: 32, x: 5, y: 3, release: false });
        for (let index = 0; index < 10; index++) await Promise.resolve();
        expect(surface.getTextSelectionText()).not.toEqual('');

        transcript = [...transcript, 'row 9', 'row 10'];
        surface.requestRender();
        for (let index = 0; index < 10; index++) await Promise.resolve();
        expect(box.top).toEqual(topBefore);
        expect(box.maxTop).toBeGreaterThan(maxBefore);

        surface.notifyNonMouseInput();
        for (let index = 0; index < 10; index++) await Promise.resolve();
        expect(box.top).toEqual(box.maxTop);
        surface.destroy();
    }

    @Test('page scrolling keeps an active text selection')
    async pageScrollKeepsSelection() {
        const lines = ['alpha beta', 'second row'];
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const surface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => ({ lines, regions: [] }) },
            root,
            width: 40,
            height: 5,
            nativeScrollback: false,
            scrollViewport: false,
            output: { write: () => undefined }
        });
        surface.render();
        surface.dispatchMouse({ button: 0, x: 2, y: 1, release: false });
        surface.dispatchMouse({ button: 32, x: 8, y: 1, release: false });
        for (let index = 0; index < 10; index++) await Promise.resolve();
        const before = surface.getTextSelectionText();
        expect(before).not.toEqual('');

        surface.notifyNonMouseInput({ keepSelection: true });
        for (let index = 0; index < 10; index++) await Promise.resolve();
        expect(surface.getTextSelectionText()).toEqual(before);

        surface.notifyNonMouseInput();
        for (let index = 0; index < 10; index++) await Promise.resolve();
        expect(surface.getTextSelectionText()).toEqual('');
        surface.destroy();
    }

    @Test('dragging beyond the viewport edge auto-scrolls and extends the selection')
    async edgeDragAutoScrollsSelection() {
        const ctx = await Application.run(ConsoleViewportTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleViewportTestComponent) as ComponentRef<ConsoleViewportTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: ref.hostView.rootNodes[0] as ConsoleElement,
                width: 40,
                height: 8,
                output: { write: () => undefined }
            });
            await Promise.resolve();
            await Promise.resolve();
            expect(surface.scrollViewportToEdge('start')).toBe(true);
            for (let index = 0; index < 10; index++) await Promise.resolve();
            surface.dispatchMouse({ button: 0, x: 1, y: 1, release: false });
            surface.dispatchMouse({ button: 32, x: 20, y: 12, release: false });
            await new Promise(resolve => setTimeout(resolve, 240));
            surface.dispatchMouse({ button: 0, x: 20, y: 8, release: true });
            const text = surface.getTextSelectionText();
            expect(text).toContain('transcript 01');
            expect(text.split('\n').length).toBeGreaterThan(2);
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('auto-scrolling a drag keeps the selection anchored to the press row')
    async edgeDragKeepsAnchor() {
        const ctx = await Application.run(ConsoleViewportTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleViewportTestComponent) as ComponentRef<ConsoleViewportTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            surface = new TuiTerminalSurface({
                renderer,
                root: ref.hostView.rootNodes[0] as ConsoleElement,
                width: 40,
                height: 8,
                output: { write: () => undefined }
            });
            await Promise.resolve();
            await Promise.resolve();
            expect(surface.scrollViewportToEdge('start')).toBe(true);
            for (let index = 0; index < 10; index++) await Promise.resolve();
            surface.dispatchMouse({ button: 0, x: 1, y: 1, release: false });
            surface.dispatchMouse({ button: 32, x: 20, y: 12, release: false });
            const anchorBefore = (surface as any).textSelection?.anchorRow;
            expect(anchorBefore).not.toBeUndefined();
            // Keep dragging while the viewport auto-scrolls: every motion event
            // used to re-derive the anchor from the fixed screen row.
            for (let index = 0; index < 6; index++) {
                await new Promise(resolve => setTimeout(resolve, 80));
                surface.dispatchMouse({ button: 32, x: 20, y: 12, release: false });
            }
            expect((surface as any).textSelection?.anchorRow).toBe(anchorBefore);
            const anchorLine = String((surface as any).lastFullLines[anchorBefore] || '').trim();
            expect(anchorLine.length).toBeGreaterThan(0);
            expect(surface.getTextSelectionText().split('\n')[0].trim()).toContain(anchorLine);
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('tui drag selects text without turning it into a click, and keyboard input clears it')
    async dragSelectsTextWithoutClick() {
        const ctx = await Application.run(ConsoleLoopTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleLoopTestComponent) as ComponentRef<ConsoleLoopTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            surface = new TuiTerminalSurface({
                renderer,
                root,
                width: 40,
                output: { write: () => undefined }
            });
            await Promise.resolve();
            await Promise.resolve();

            const targetRow = surface.lastRenderedLines.findIndex(line => line.includes('Two'));
            expect(targetRow).toBeGreaterThanOrEqual(0);
            expect(surface.dispatchMouse({ button: 0, x: 2, y: targetRow + 1, release: false })).toBe(false);
            expect(surface.dispatchMouse({ button: 32, x: 8, y: targetRow + 1, release: false })).toBe(false);
            expect(surface.dispatchMouse({ button: 0, x: 8, y: targetRow + 1, release: true })).toBe(false);
            expect(ref.instance.selected).toBe('');
            expect(surface.getTextSelectionText()).toContain('Two');

            surface.notifyNonMouseInput();
            expect(surface.getTextSelectionText()).toBe('');
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('dispatches tui click on quick press-release without drag')
    async dispatchesTuiClickOnQuickPressReleaseWithoutDrag() {
        const ctx = await Application.run(ConsoleLoopTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        const writes: string[] = [];
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleLoopTestComponent) as ComponentRef<ConsoleLoopTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            surface = new TuiTerminalSurface({
                renderer,
                root,
                width: 40,
                output: { write: (value: string) => writes.push(value) }
            });
            await Promise.resolve();
            await Promise.resolve();

            const targetRow = surface.lastRenderedLines.findIndex(line => line.includes('Two'));
            expect(targetRow).toBeGreaterThanOrEqual(0);

            expect(surface.dispatchMouse({
                button: 0,
                x: 2,
                y: targetRow + 1,
                release: false
            })).toBe(false);
            expect(surface.dispatchMouse({
                button: 0,
                x: 2,
                y: targetRow + 1,
                release: true
            })).toBe(true);
            expect(ref.instance.selected).toBe('2');
            // a plain click never hands off tracking; it only cycles tracking
            // off/on to clear any native selection and ends re-enabled.
            expect((surface as any).mouseHandedOff).toBe(false);
            expect(writes.join('')).toContain(
                '\x1b[?1000l\x1b[?1003l\x1b[?1006l\x1b[?1000h\x1b[?1003h\x1b[?1006h'
            );
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('does not dispatch tui click when press and release are far apart')
    async doesNotDispatchTuiClickWhenPressAndReleaseAreFarApart() {
        const ctx = await Application.run(ConsoleLoopTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.runners.getRef(ConsoleLoopTestComponent) as ComponentRef<ConsoleLoopTestComponent>;
            const renderer = ctx.get(TuiRenderer);
            const root = ref.hostView.rootNodes[0] as ConsoleElement;
            surface = new TuiTerminalSurface({
                renderer,
                root,
                width: 40,
                output: { write() {} }
            });
            await Promise.resolve();
            await Promise.resolve();

            const targetRow = surface.lastRenderedLines.findIndex(line => line.includes('Two'));
            expect(targetRow).toBeGreaterThanOrEqual(0);

            expect(surface.dispatchMouse({
                button: 0,
                x: 2,
                y: targetRow + 1,
                release: false
            })).toBe(false);
            expect(surface.dispatchMouse({
                button: 0,
                x: 40,
                y: targetRow + 1,
                release: true
            })).toBe(false);
            expect(ref.instance.selected).toBe('');
        } finally {
            surface?.destroy();
            await ctx.close();
        }
    }

    @Test('builds terminal cleanup sequences for host cli adapters')
    buildsTerminalCleanupSequences() {
        expect(buildClearScreenSequence()).toBe('\x1b[2J\x1b[H');
        expect(buildClearScreenSequence(true)).toBe('\x1b[2J\x1b[3J\x1b[H');
        expect(buildTerminalCleanupSequence({
            reset: '\x1b[0m',
            preserveScreen: true
        })).toBe('\x1b[0m\r');
        expect(buildTerminalCleanupSequence({
            reset: '\x1b[0m',
            preserveScreen: true,
            paintedLineCount: 5,
            currentRow: 2
        })).toBe('\x1b[0m\x1b[3B\r');
        expect(buildTerminalCleanupSequence({
            reset: '\x1b[0m',
            paintedLineCount: 2,
            terminalRows: 1
        })).toBe('\x1b[0m\x1b[1;1H\x1b[2K\x1b[2;1H\x1b[2K\x1b[1;1H');
        expect(buildTerminalCursorSequence({
            target: { row: 2, column: 4 },
            width: 80
        })).toBe('\x1b[3;5H');
        expect(buildTerminalCursorSequence({
            target: { row: 2, column: 4 },
            width: 80,
            renderedLineCount: 5,
            mode: 'flow'
        })).toBe('\x1b[2A\r\x1b[4C');
        expect(buildTerminalCursorSequence({
            target: { row: 2, column: 4 },
            width: 80,
            mode: 'line'
        })).toBe('\r\x1b[4C');
        expect(buildTerminalCursorSequence({
            target: { row: 2, column: 4 },
            width: 80,
            currentRow: 1,
            mode: 'relative'
        })).toBe('\x1b[1B\r\x1b[4C');
    }

    @Test('terminal startup clears the viewport without deleting shell scrollback')
    terminalStartupPreservesShellScrollback() {
        const writes: string[] = [];
        const service = new ConsoleTerminalSurfaceLifecycleService({} as any);
        Object.defineProperty(service, 'output', {
            value: {
                isTTY: true,
                write(value: string) {
                    writes.push(value);
                }
            },
            configurable: true
        });
        Object.defineProperty(service, 'useAlternateScreen', { value: false, configurable: true });
        Object.defineProperty(service, 'mouseTrackingEnabled', { value: false, configurable: true });

        (service as any).prepare();

        expect(writes).toEqual(['\x1b[2J\x1b[H', '\x1b[?2004h']);
        expect(writes.join('')).not.toContain('\x1b[3J');
    }

    @Test('centers terminal brand title while keeping metadata left aligned')
    centersTerminalBrandTitle() {
        const lines = buildTerminalBrandBlock(40, 'TSDI Agent', 'gpt-5.4', '/home/zhouyou/workspace/core')
            .map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
        expect(lines[1]).toContain('│');
        expect(lines[1]).toContain(' TSDI AGENT ');
        expect(lines[2]).toContain('gpt-5.4 · ');
        expect(lines[2]).toContain('workspace/core');
    }

    @Test('keeps footer sections pinned and offsets their component positions')
    keepsFooterSectionsPinnedAndOffsetsComponentPositions() {
        const layout = composePrimaryTerminalScreen({
            topLines: ['logo'],
            transcriptBlocks: [
                ['u1'],
                ['a1', 'a2', 'a3', 'a4', 'a5']
            ],
            footerSections: [
                {
                    lines: ['status 1']
                },
                {
                    lines: ['> ask', 'model flash'],
                    regions: [{ id: 'input-shell', startRow: 0, endRow: 2 }],
                    cursorTargets: [{ row: 0, column: 4 }]
                }
            ],
            height: 5,
            minContextRows: 1
        });
        expect(layout.lines).toEqual(['logo', 'a5', 'status 1', '> ask', 'model flash']);
        expect(layout.regions.find(region => region.id === 'input-shell')).toEqual({ id: 'input-shell', startRow: 3, endRow: 5 });
        expect(layout.cursorTargets[0]).toEqual({ row: 3, column: 4 });
    }

    @Test('rewrites only the overlay band when a dialog opens over stable content')
    rewritesOnlyOverlayBandOnDialogOpen() {
        const first = renderPrimaryTerminalScreen({
            lines: ['logo', 'LEFT|OLD|RIGHT', '> ask'],
            width: 40
        });
        const second = renderPrimaryTerminalScreen({
            state: first.state,
            lines: ['logo', 'LEFT|BOX|RIGHT', '> ask'],
            width: 40,
            rowBands: new Map([[1, { start: 5, end: 8 }]])
        });
        expect(second.output).toContain('BOX');
        expect(second.output).not.toContain('LEFT');
        expect(second.output).not.toContain('RIGHT');
        expect(second.output).not.toContain('\x1b[J');
    }

    @Test('restores only the previous overlay band when a dialog closes')
    restoresOnlyPreviousOverlayBandOnDialogClose() {
        const first = renderPrimaryTerminalScreen({
            lines: ['logo', 'LEFT|   |RIGHT', '> ask'],
            width: 40
        });
        const opened = renderPrimaryTerminalScreen({
            state: first.state,
            lines: ['logo', 'LEFT|BOX|RIGHT', '> ask'],
            width: 40,
            rowBands: new Map([[1, { start: 5, end: 8 }]])
        });
        const closed = renderPrimaryTerminalScreen({
            state: opened.state,
            lines: ['logo', 'LEFT|   |RIGHT', '> ask'],
            width: 40,
            rowBands: new Map([[1, { start: 5, end: 8 }]])
        });
        expect(closed.output).not.toContain('LEFT');
        expect(closed.output).not.toContain('RIGHT');
        expect(closed.output).not.toContain('\x1b[J');
        expect(closed.state.paintedLines[1]).toBe('LEFT|   |RIGHT');
    }

    @Test('clears the whole previous band when a shorter dialog closes')
    clearsWholePreviousBandOnShortDialogClose() {
        const first = renderPrimaryTerminalScreen({
            lines: ['logo', 'LEFT|', '> ask'],
            width: 40
        });
        const opened = renderPrimaryTerminalScreen({
            state: first.state,
            lines: ['logo', 'LEFT|BOX|RIGHT', '> ask'],
            width: 40,
            rowBands: new Map([[1, { start: 5, end: 14 }]])
        });
        const closed = renderPrimaryTerminalScreen({
            state: opened.state,
            lines: ['logo', 'LEFT|', '> ask'],
            width: 40,
            rowBands: new Map([[1, { start: 5, end: 14 }]])
        });
        const plain = closed.output.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
        // Only the former band is repainted; the unchanged prefix stays on screen.
        expect(plain).toContain('         ');
        expect(plain).not.toContain('BOX');
        expect(closed.state.paintedLines[1]).toBe('LEFT|');
    }

    @Test('rewrites the full row when stable content outside a dialog band changes')
    rewritesFullRowWhenOutsideBandChanges() {
        const first = renderPrimaryTerminalScreen({
            lines: ['logo', 'OLD|BOX|RIGHT', '> ask'],
            width: 40
        });
        const second = renderPrimaryTerminalScreen({
            state: first.state,
            lines: ['logo', 'NEW|BOX2|RIGHT', '> ask'],
            width: 40,
            rowBands: new Map([[1, { start: 4, end: 8 }]])
        });
        expect(second.output).toContain('NEW');
        expect(second.output).toContain('BOX2');
        expect(second.output).toContain('RIGHT');
    }

    @Test('lets primary body grow when height is unset')
    letsPrimaryBodyGrowWhenHeightIsUnset() {
        const first = composePrimaryTerminalScreen({
            topLines: ['logo'],
            transcriptBlocks: [['message 1']],
            footerSections: [{ lines: ['footer'] }]
        });
        const render = renderPrimaryTerminalScreen({
            lines: first.lines,
            width: 40
        });
        const next = composePrimaryTerminalScreen({
            state: render.state,
            topLines: ['logo'],
            transcriptBlocks: [['message 1', 'message 2', 'message 3']],
            footerSections: [{ lines: ['footer'] }]
        });
        expect(first.lines).toEqual(['logo', 'message 1', 'footer']);
        expect(next.lines).toEqual(['logo', 'message 1', 'message 2', 'message 3', 'footer']);
    }

    @Test('renders primary terminal screen from previous render state')
    rendersPrimaryTerminalScreenFromState() {
        const first = renderPrimaryTerminalScreen({
            lines: ['logo', '> hi'],
            width: 20,
            stablePrefixRows: 1,
            cursorRow: 1,
            cursorMode: 'prompt'
        });
        expect(first.output).toContain('logo');
        const second = renderPrimaryTerminalScreen({
            state: first.state,
            lines: ['logo', '> hi'],
            width: 20,
            stablePrefixRows: 1,
            cursorRow: 1,
            cursorMode: 'prompt'
        });
        expect(second.changed).toBe(false);
        expect(second.output).toBe('');
    }

    @Test('fresh primary render clears the viewport so it cannot stack over previous content')
    freshPrimaryRenderClearsViewport() {
        const first = renderPrimaryTerminalScreen({
            lines: ['logo', '> hi'],
            width: 20
        });
        expect(first.output.startsWith('\x1b[2J\x1b[H')).toBe(true);
        expect(first.output.indexOf('\x1b[2J')).toBe(0);
        const second = renderPrimaryTerminalScreen({
            state: first.state,
            lines: ['logo', '> hi'],
            width: 20
        });
        expect(second.output).toBe('');
        const third = renderPrimaryTerminalScreen({
            state: second.state,
            lines: ['logo', 'Working', '> hi'],
            width: 20
        });
        expect(third.output).not.toContain('\x1b[2J');
    }

    @Test('does not emit cursor-only output for unchanged primary screen')
    doesNotEmitCursorOnlyOutputForUnchangedPrimaryScreen() {
        const first = renderPrimaryTerminalScreen({
            lines: ['logo', '> hi'],
            width: 20,
            stablePrefixRows: 1,
            cursorRow: 1,
            cursorTarget: { row: 1, column: 4 },
            cursorMode: 'prompt',
            placeCursor: true
        });
        const second = renderPrimaryTerminalScreen({
            state: first.state,
            lines: ['logo', '> hi'],
            width: 20,
            stablePrefixRows: 1,
            cursorRow: 1,
            cursorTarget: { row: 1, column: 4 },
            cursorMode: 'prompt',
            placeCursor: true
        });
        expect(second.changed).toBe(false);
        expect(second.output).toBe('');
    }

    @Test('rewrites primary tail growth without repainting stable history')
    rewritesPrimaryTailGrowthWithoutRepaintingStableHistory() {
        const first = renderPrimaryTerminalScreen({
            lines: ['logo', '> hi', 'footer'],
            width: 40,
            stablePrefixRows: 2,
            cursorRow: 1,
            cursorMode: 'prompt'
        });
        const second = renderPrimaryTerminalScreen({
            state: first.state,
            lines: ['logo', '> hi', 'answer', 'footer'],
            width: 40,
            stablePrefixRows: 3,
            cursorRow: 3,
            cursorMode: 'prompt'
        });
        expect(second.output).not.toContain('logo');
        expect(second.output).toContain('\x1b[J');
        expect(second.output).toContain('answer');
        expect(second.output).toContain('footer');
    }

    @Test('rewrites primary footer growth without repainting stable prefix')
    rewritesPrimaryFooterGrowthWithoutRepaintingStablePrefix() {
        const first = renderPrimaryTerminalScreen({
            lines: ['logo', '> hi', 'model'],
            width: 40,
            stablePrefixRows: 1,
            cursorRow: 1,
            cursorMode: 'prompt'
        });
        const second = renderPrimaryTerminalScreen({
            state: first.state,
            lines: ['logo', '› hi', '> Ask', 'model'],
            width: 40,
            stablePrefixRows: 2,
            cursorRow: 2,
            cursorMode: 'prompt'
        });
        expect(second.output).not.toContain('logo');
        expect(second.output).toContain('› hi');
        expect(second.output).toContain('> Ask');
    }

    @Test('keeps primary render state anchored after same-height region patch')
    keepsPrimaryRenderStateAnchoredAfterPatch() {
        const first = renderPrimaryTerminalScreen({
            lines: ['logo', 'Working (0s)', '> ask'],
            width: 40,
            stablePrefixRows: 1,
            cursorRow: 2,
            cursorTarget: { row: 2, column: 5 },
            cursorMode: 'prompt',
            placeCursor: true
        });
        const second = renderPrimaryTerminalScreen({
            state: first.state,
            lines: ['logo', 'Working (1s)', '> ask'],
            width: 40,
            stablePrefixRows: 1,
            cursorRow: 2,
            cursorTarget: { row: 2, column: 5 },
            cursorMode: 'prompt',
            placeCursor: true
        });
        expect(second.output).toContain('Working (1s)');
        expect(second.state.terminalRow).toBe(2);
        const third = renderPrimaryTerminalScreen({
            state: second.state,
            lines: ['logo', 'Working (2s)', '> ask'],
            width: 40,
            stablePrefixRows: 1,
            cursorRow: 2,
            cursorTarget: { row: 2, column: 5 },
            cursorMode: 'prompt',
            placeCursor: true
        });
        expect(third.output).toContain('Working (2s)');
        expect(third.output).toContain('\x1b[1A');
    }

    @Test('clears removed primary lines and restores prompt cursor after shrink')
    clearsRemovedPrimaryLinesAndRestoresPromptCursorAfterShrink() {
        const expanded = renderPrimaryTerminalScreen({
            lines: ['logo', 'line 1', 'line 2', 'line 3', '> ask'],
            width: 80,
            stablePrefixRows: 1,
            cursorRow: 4,
            cursorTarget: { row: 4, column: 5 },
            cursorMode: 'prompt',
            placeCursor: true
        });
        const collapsed = renderPrimaryTerminalScreen({
            state: expanded.state,
            lines: ['logo', '… 2 more lines. /messages + Enter to view', '> ask'],
            width: 80,
            stablePrefixRows: 1,
            cursorRow: 2,
            cursorTarget: { row: 2, column: 5 },
            cursorMode: 'prompt',
            placeCursor: true
        });
        expect(collapsed.output).toContain('\x1b[J');
        expect(collapsed.output).toContain('/messages + Enter to view');
        expect(collapsed.output).not.toContain('line 3');
        expect(collapsed.state.cursorTarget).toEqual({ row: 2, column: 5 });
        expect(collapsed.state.terminalRow).toBe(2);
    }

    @Test('wraps terminal prefixed text at word boundaries')
    wrapsTerminalPrefixedTextLocally() {
        expect(wrapPrefixedText('hello world wide', 10, '> ', '  ')).toEqual([
            '> hello',
            '  world',
            '  wide'
        ]);
    }

    @Test('keeps character-level wrapping when no word boundary exists')
    keepsCharacterLevelWrappingWithoutWordBoundaries() {
        expect(wrapPrefixedText('你好世界你好', 4, '', '')).toEqual(['你好', '世界', '你好']);
        expect(wrapPrefixedText('supercalifragilistic', 8, '', '')).toEqual([
            'supercal',
            'ifragili',
            'stic'
        ]);
    }

    @Test('does not split a latin word across a wrapped line')
    doesNotSplitLatinWordAcrossWrappedLine() {
        expect(wrapPrefixedText('the workspace currently holds', 12, '', '')).toEqual([
            'the',
            'workspace',
            'currently',
            'holds'
        ]);
    }

    @Test('resolves terminal rendering helpers locally')
    resolvesTerminalRenderingHelpersLocally() {
        expect(getDisplayWidth('你好')).toBe(4);
        expect(sliceByDisplayWidth('abc你好', 6)).toBe('abc你');
        expect(buildOsc52ClipboardSequence('hello')).toBe('\u001b]52;c;aGVsbG8=\u0007');
    }

    @Test('writes terminal clipboard text through the console surface lifecycle service')
    writesTerminalClipboardTextThroughConsoleSurfaceLifecycleService() {
        const writes: string[] = [];
        const service = new ConsoleTerminalSurfaceLifecycleService({} as any);
        Object.defineProperty(service, 'output', {
            value: {
                isTTY: true,
                write(value: string) {
                    writes.push(value);
                }
            },
            configurable: true
        });

        expect(service.writeTerminalClipboardText('hello')).toBe(true);
        expect(writes).toEqual([buildOsc52ClipboardSequence('hello')]);
    }

    @Test('returns stripped rendered text through the console surface lifecycle service')
    returnsStrippedRenderedTextThroughConsoleSurfaceLifecycleService() {
        const service = new ConsoleTerminalSurfaceLifecycleService({} as any);
        Object.defineProperty(service, 'surface', {
            value: {
                lastRenderedLines: ['\x1b[31mHello\x1b[0m ', ' World ']
            },
            configurable: true
        });

        expect(service.getLastRenderedText(value => value.replace(/\x1b\[[0-9;]*m/g, ''))).toBe('Hello\n World');
    }

    @Test('does not write terminal clipboard text when output is unavailable or text is empty')
    doesNotWriteTerminalClipboardTextWhenUnavailable() {
        const writes: string[] = [];
        const service = new ConsoleTerminalSurfaceLifecycleService({} as any);
        Object.defineProperty(service, 'output', {
            value: {
                isTTY: false,
                write(value: string) {
                    writes.push(value);
                }
            },
            configurable: true
        });

        expect(service.writeTerminalClipboardText('hello')).toBe(false);
        expect(service.writeTerminalClipboardText('')).toBe(false);
        expect(writes).toEqual([]);
    }

    @Test('ignores terminal mouse clicks after the surface is destroyed')
    async ignoresTerminalMouseClicksAfterSurfaceDestroy() {
        const ctx = await Application.run(ConsoleLoopTestComponent, {
            deps: [TuiTemplateModule, ComponentsModule]
        });
        const ref = ctx.runners.getRef(ConsoleLoopTestComponent) as ComponentRef<ConsoleLoopTestComponent>;
        const renderer = ctx.get(TuiRenderer);
        const root = ref.hostView.rootNodes[0] as ConsoleElement;
        const surface = new TuiTerminalSurface({
            renderer,
            root,
            width: 40,
            output: { write() {} }
        });
        await Promise.resolve();
        await Promise.resolve();

        surface.destroy();
        expect(surface.dispatchMouse({
            button: 0,
            x: 1,
            y: 1,
            release: true
        })).toBe(false);
        await ctx.close();
    }

    @Test('native scrollback preserves the complete unbounded stream')
    nativeScrollbackLongStreamWindow() {
        let lines = Array.from({ length: 200 }, (_value, index) => `line ${index + 1}`);
        const writes: string[] = [];
        const root = {
            addEventListener() {},
            removeEventListener() {}
        } as any;
        const surface = new TuiTerminalSurface({
            renderer: {
                renderToTuiLayout: () => ({ lines, cursorTargets: [{ row: lines.length - 1, column: 0 }] })
            },
            root,
            width: 80,
            height: 32,
            nativeScrollback: true,
            output: { write(value: string) { writes.push(value); } }
        });
        surface.render();
        expect(surface.lastRenderedLines).toHaveLength(200);
        expect(surface.lastRenderedLines[0]).toEqual('line 1');

        lines = [...lines.slice(0, -1), 'line 200 updated'];
        const updated = surface.render();
        expect(surface.lastRenderedLines[199]).toEqual('line 200 updated');
        surface.destroy();
    }

    @Test('viewport layout exposes no surface scroll region so the app owns history')
    viewportLayoutHasNoSurfaceScrollRegion() {
        const lines = Array.from({ length: 200 }, (_value, index) => `line ${index + 1}`);
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const surface = new TuiTerminalSurface({
            renderer: {
                renderToTuiLayout: () => ({
                    lines,
                    regions: [
                        { id: 'transcript', startRow: 0, endRow: lines.length },
                        { id: 'footer', startRow: lines.length, endRow: lines.length }
                    ]
                })
            },
            root,
            width: 80,
            height: 32,
            nativeScrollback: false,
            scrollViewport: false,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            output: { write() {} }
        });
        surface.render();

        expect(surface.lastRenderedLines).toHaveLength(32);
        expect(surface.lastRenderedLines[31]).toEqual('line 200');
        expect(surface.viewportMaxScrollOffset).toEqual(0);
        expect(surface.viewportScrollOffset).toEqual(0);
        expect(surface.scrollViewport(-3)).toBe(false);
        expect(surface.scrollViewportToRow(10)).toBe(false);
        expect(surface.scrollViewportToEdge('start')).toBe(false);
        surface.destroy();
    }

    @Test('viewport keeps the transcript pinned to the bottom and stable while reading history')
    viewportStickyFollowAndStableReadingPosition() {
        let lines = Array.from({ length: 200 }, (_value, index) => `line ${index + 1}`);
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const surface = new TuiTerminalSurface({
            renderer: {
                renderToTuiLayout: () => ({
                    lines,
                    regions: [
                        { id: 'transcript', startRow: 0, endRow: lines.length },
                        { id: 'footer', startRow: lines.length, endRow: lines.length }
                    ]
                })
            },
            root,
            width: 80,
            height: 32,
            nativeScrollback: false,
            scrollViewport: true,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            output: { write() {} }
        });
        surface.render();

        expect(surface.viewportMaxScrollOffset).toEqual(168);
        expect(surface.viewportScrollOffset).toEqual(0);
        expect(surface.viewportFollowing).toEqual(true);
        expect(surface.lastRenderedLines[31]).toEqual('line 200');

        expect(surface.scrollViewport(5)).toEqual(true);
        surface.render();
        expect(surface.viewportScrollOffset).toEqual(5);
        expect(surface.viewportFollowing).toEqual(false);
        const anchor = surface.lastRenderedLines[0];

        lines = [...lines, ...Array.from({ length: 10 }, (_value, index) => `line ${201 + index}`)];
        surface.render();
        expect(surface.viewportScrollOffset).toEqual(15);
        expect(surface.lastRenderedLines[0]).toEqual(anchor);

        expect(surface.scrollViewportToEdge('end')).toEqual(true);
        surface.render();
        expect(surface.viewportScrollOffset).toEqual(0);
        expect(surface.viewportFollowing).toEqual(true);
        expect(surface.lastRenderedLines[31]).toEqual('line 210');
        surface.destroy();
    }

    @Test('queued viewport offset lands the first frame of a new transcript')
    queuedViewportOffsetLandsFirstFrame() {
        let lines = Array.from({ length: 200 }, (_value, index) => `line ${index + 1}`);
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const surface = new TuiTerminalSurface({
            renderer: {
                renderToTuiLayout: () => ({
                    lines,
                    regions: [
                        { id: 'transcript', startRow: 0, endRow: lines.length },
                        { id: 'footer', startRow: lines.length, endRow: lines.length }
                    ]
                })
            },
            root,
            width: 80,
            height: 32,
            nativeScrollback: false,
            scrollViewport: true,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            output: { write() {} }
        });
        surface.render();
        expect(surface.scrollViewport(5)).toEqual(true);
        surface.render();
        expect(surface.viewportScrollOffset).toEqual(5);

        // Switch to a different transcript and supply its saved reading distance
        // before the first layout. The very first frame must already be at that
        // row, not at the bottom followed by a second-frame jump.
        lines = Array.from({ length: 100 }, (_value, index) => `beta ${index + 1}`);
        surface.queueViewportOffset(5);
        surface.render();
        expect(surface.viewportScrollOffset).toEqual(5);
        expect(surface.viewportFollowing).toEqual(false);
        expect(surface.lastRenderedLines[0]).toEqual('beta 64');
        expect(surface.lastRenderedLines[31]).toEqual('beta 95');
        surface.destroy();
    }

    @Test('opening and closing a dialog keeps the reader scroll distance')
    viewportChromeKeepsReadingDistance() {
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        let dialogOpen = false;
        const renderLayout = () => {
            const transcript = Array.from({ length: dialogOpen ? 98 : 100 }, (_value, index) => `line ${index + 1}`);
            const dialogLines = dialogOpen ? ['DIALOG-1', 'DIALOG-2', 'DIALOG-3', 'DIALOG-4'] : [];
            const lines = [...transcript, ...dialogLines, 'status', 'input', 'meta'];
            const dialogStart = transcript.length;
            const footerStart = transcript.length + dialogLines.length;
            return {
                lines,
                regions: [
                    { id: 'transcript', startRow: 0, endRow: transcript.length },
                    ...(dialogOpen ? [{ id: 'dialog', startRow: dialogStart, endRow: dialogStart + dialogLines.length }] : []),
                    { id: 'footer', startRow: footerStart, endRow: lines.length }
                ]
            };
        };
        const surface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => renderLayout() },
            root,
            width: 80,
            height: 24,
            nativeScrollback: false,
            scrollViewport: true,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            output: { write() {} }
        });
        surface.render();
        expect(surface.scrollViewport(5)).toEqual(true);
        surface.render();
        expect(surface.viewportScrollOffset).toEqual(5);

        dialogOpen = true;
        surface.render();
        expect(surface.viewportScrollOffset).toEqual(5);
        expect(surface.viewportFollowing).toEqual(false);

        dialogOpen = false;
        surface.render();
        expect(surface.viewportScrollOffset).toEqual(5);
        expect(surface.viewportFollowing).toEqual(false);
        surface.destroy();
    }

    @Test('a dialog opens centered between the header and composer; menus stay attached')
    dialogCentersAboveComposer() {
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const render = (overlayId: 'dialog' | 'menu') => {
            const transcript = Array.from({ length: 100 }, (_value, index) => `line ${index + 1}`);
            const overlay = ['OVERLAY-1', 'OVERLAY-2', 'OVERLAY-3', 'OVERLAY-4'];
            const lines = ['tab strip', ...transcript, ...overlay, 'status', 'input', 'meta'];
            const overlayStart = 1 + transcript.length;
            return {
                lines,
                regions: [
                    { id: 'header', startRow: 0, endRow: 1 },
                    { id: 'transcript', startRow: 1, endRow: overlayStart },
                    { id: overlayId, startRow: overlayStart, endRow: overlayStart + overlay.length },
                    { id: 'footer', startRow: overlayStart + overlay.length, endRow: lines.length }
                ]
            };
        };
        const dialogSurface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => render('dialog') },
            root,
            width: 80,
            height: 24,
            nativeScrollback: false,
            scrollViewport: true,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            output: { write() {} }
        });
        dialogSurface.render();
        const dialogTop = dialogSurface.lastRenderedLines.findIndex(line => line.includes('OVERLAY-1'));
        // Content area = rows 1..20 (footer starts after row 20); a four-row
        // dialog leaves eight rows above and below.
        expect(dialogTop).toEqual(9);
        dialogSurface.destroy();

        const menuSurface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => render('menu') },
            root,
            width: 80,
            height: 24,
            nativeScrollback: false,
            scrollViewport: true,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            output: { write() {} }
        });
        menuSurface.render();
        const menuTop = menuSurface.lastRenderedLines.findIndex(line => line.includes('OVERLAY-1'));
        // Menus stay glued to the composer's top edge instead of floating.
        expect(menuTop).toBeGreaterThan(dialogTop);
        menuSurface.destroy();
    }

    @Test('requests an older transcript page at the top and preserves the reading row on prepend')
    viewportPaginationPreservesReadingRow() {
        let lines = Array.from({ length: 100 }, (_value, index) => `line ${index + 1}`);
        let topRequests = 0;
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const surface = new TuiTerminalSurface({
            renderer: {
                renderToTuiLayout: () => ({
                    lines,
                    regions: [
                        { id: 'transcript', startRow: 0, endRow: lines.length },
                        { id: 'footer', startRow: lines.length, endRow: lines.length }
                    ]
                })
            },
            root,
            width: 80,
            height: 20,
            nativeScrollback: false,
            scrollViewport: true,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            output: { write() {} },
            onViewportTop: () => { topRequests += 1; }
        });
        surface.render();
        expect(surface.scrollViewport(5)).toEqual(true);
        surface.render();
        const anchor = surface.lastRenderedLines[0];
        expect(anchor).toEqual('line 76');

        lines = [
            ...Array.from({ length: 10 }, (_value, index) => `older ${index + 1}`),
            ...lines
        ];
        surface.notifyViewportPrepend();
        surface.render();
        expect(surface.lastRenderedLines[0]).toEqual(anchor);

        surface.scrollViewport(1000);
        expect(topRequests).toBeGreaterThan(0);
        surface.destroy();
    }

    @Test('paints a cached session frame immediately')
    paintCachedFrameShowsTabBeforeRelayout() {
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const lines = Array.from({ length: 30 }, (_value, index) => `live ${index + 1}`);
        const surface = new TuiTerminalSurface({
            renderer: {
                renderToTuiLayout: () => ({
                    lines,
                    regions: [
                        { id: 'transcript', startRow: 0, endRow: lines.length },
                        { id: 'footer', startRow: lines.length, endRow: lines.length }
                    ]
                })
            },
            root,
            width: 80,
            height: 30,
            nativeScrollback: false,
            scrollViewport: true,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            output: { write() {} }
        });
        surface.render();
        const revision = surface.renderedFrameRevision;
        const cached = Array.from({ length: 30 }, (_value, index) => `cached ${index + 1}`);
        expect(surface.paintCachedFrame(cached)).toEqual(true);
        expect(surface.renderedFrameRevision).toEqual(revision);
        surface.render();
        expect(surface.renderedFrameRevision).toBeGreaterThan(revision);
        expect(surface.paintCachedFrame(cached)).toEqual(true);
        expect(surface.lastRenderedLines[0]).toEqual('cached 1');
        expect(surface.lastRenderedLines[29]).toEqual('cached 30');
        surface.destroy();
    }

    @Test('floating jump-to-bottom affordance resumes following on click')
    viewportNoticeResumesFollowing() {
        const lines = Array.from({ length: 100 }, (_value, index) => `line ${index + 1}`);
        let resumed = 0;
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const surface = new TuiTerminalSurface({
            renderer: {
                renderToTuiLayout: () => ({
                    lines,
                    regions: [
                        { id: 'transcript', startRow: 0, endRow: lines.length },
                        { id: 'footer', startRow: lines.length, endRow: lines.length }
                    ]
                })
            },
            root,
            width: 80,
            height: 20,
            nativeScrollback: false,
            scrollViewport: true,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            output: { write() {} },
            viewportNotice: () => '↓ 3 new · Jump to bottom',
            onViewportResume: () => { resumed += 1; }
        });
        surface.render();
        expect(surface.lastRenderedLines.some(line => line.includes('Jump to bottom'))).toEqual(false);
        expect(surface.scrollViewport(5)).toEqual(true);
        surface.render();
        expect(surface.lastRenderedLines.some(line => line.includes('Jump to bottom'))).toEqual(true);

        const bounds = (surface as any).viewportNoticeBounds as { row: number; start: number; end: number };
        expect(bounds).toBeTruthy();
        // Whole-affordance hover feedback on any-motion pointer events.
        surface.dispatchMouse({ button: 35, x: bounds.start + 2, y: bounds.row + 1 } as any);
        expect((surface as any).viewportNoticeHover).toEqual(true);

        surface.dispatchMouse({ button: 0, x: bounds.start + 2, y: bounds.row + 1, release: false } as any);
        surface.dispatchMouse({ button: 0, x: bounds.start + 2, y: bounds.row + 1, release: true } as any);
        expect(resumed).toEqual(1);
        expect(surface.viewportFollowing).toEqual(true);
        expect(surface.viewportScrollOffset).toEqual(0);
        surface.render();
        expect(surface.lastRenderedLines.some(line => line.includes('Jump to bottom'))).toEqual(false);
        surface.destroy();
    }

    @Test('a chrome row disappearing before an overlay keeps the reading row')
    viewportChromeShrinkBeforeOverlayKeepsReadingDistance() {
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        let transcriptRows = 100;
        let dialogOpen = false;
        const renderLayout = () => {
            const transcript = Array.from({ length: transcriptRows }, (_value, index) => `line ${index + 1}`);
            const dialogLines = dialogOpen ? ['DIALOG-1', 'DIALOG-2', 'DIALOG-3', 'DIALOG-4'] : [];
            const lines = [...transcript, ...dialogLines, 'status', 'input', 'meta'];
            const footerStart = transcript.length + dialogLines.length;
            return {
                lines,
                regions: [
                    { id: 'transcript', startRow: 0, endRow: transcript.length },
                    ...(dialogOpen ? [{ id: 'dialog', startRow: transcript.length, endRow: transcript.length + dialogLines.length }] : []),
                    { id: 'footer', startRow: footerStart, endRow: lines.length }
                ]
            };
        };
        const surface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => renderLayout() },
            root,
            width: 80,
            height: 24,
            nativeScrollback: false,
            scrollViewport: true,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            output: { write() {} }
        });
        surface.render();
        expect(surface.scrollViewport(1)).toEqual(true);
        surface.render();
        expect(surface.viewportScrollOffset).toEqual(1);

        // The overlay command first hides a chrome row; the next frame adds the
        // dialog. Neither frame may snap the transcript to the bottom.
        transcriptRows = 99;
        surface.render();
        expect(surface.viewportScrollOffset).toEqual(1);
        expect(surface.viewportFollowing).toEqual(false);

        dialogOpen = true;
        transcriptRows = 98;
        surface.render();
        expect(surface.viewportScrollOffset).toEqual(1);
        expect(surface.viewportFollowing).toEqual(false);
        surface.destroy();
    }

    @Test('viewport scrolls to an absolute rendered row so the target stays visible')
    viewportScrollsToAbsoluteRow() {
        const lines = Array.from({ length: 200 }, (_value, index) => `line ${index + 1}`);
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const surface = new TuiTerminalSurface({
            renderer: {
                renderToTuiLayout: () => ({
                    lines,
                    regions: [
                        { id: 'transcript', startRow: 0, endRow: lines.length },
                        { id: 'footer', startRow: lines.length, endRow: lines.length }
                    ]
                })
            },
            root,
            width: 80,
            height: 32,
            nativeScrollback: false,
            scrollViewport: true,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            output: { write() {} }
        });
        surface.render();

        // Row 10 is far above the pinned bottom; scrolling to it must reveal it at the top.
        expect(surface.scrollViewportToRow(10)).toEqual(true);
        surface.render();
        expect(surface.lastRenderedLines[0]).toEqual('line 11');
        expect(surface.viewportScrollOffset).toEqual(158);
        expect(surface.viewportFollowing).toEqual(false);

        // Rows past the end clamp to the first screenful, and row 0 reaches the oldest row.
        expect(surface.scrollViewportToRow(999)).toEqual(true);
        surface.render();
        expect(surface.lastRenderedLines[0]).toEqual('line 169');
        expect(surface.viewportScrollOffset).toEqual(0);
        expect(surface.scrollViewportToRow(0)).toEqual(true);
        surface.render();
        expect(surface.lastRenderedLines[0]).toEqual('line 1');
        expect(surface.viewportScrollOffset).toEqual(168);
        surface.destroy();
    }

    @Test('output resize re-measures the available viewport rows without interaction')
    async outputResizeRemeasuresViewport() {
        const lines = [...Array.from({ length: 30 }, (_value, index) => `line ${index + 1}`), 'footer line'];
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        let rows = 8;
        let resizeListener: (() => void) | undefined;
        const output = {
            write() {},
            on(event: string, listener: () => void) { if (event === 'resize') { resizeListener = listener; } },
            off(event: string, listener: () => void) { if (event === 'resize' && resizeListener === listener) { resizeListener = undefined; } }
        };
        const surface = new TuiTerminalSurface({
            renderer: {
                renderToTuiLayout: () => ({
                    lines,
                    regions: [
                        { id: 'transcript', startRow: 0, endRow: 30 },
                        { id: 'footer', startRow: 30, endRow: 31 }
                    ]
                })
            },
            root,
            width: 80,
            height: () => rows,
            nativeScrollback: false,
            scrollViewport: true,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            output
        });
        surface.render();
        expect(surface.viewportAvailableRows).toEqual(7);
        expect(surface.lastRenderedLines[7]).toEqual('footer line');

        rows = 14;
        resizeListener!();
        await Promise.resolve();
        await Promise.resolve();
        expect(surface.viewportAvailableRows).toEqual(13);
        expect(surface.lastRenderedLines).toHaveLength(14);
        expect(surface.lastRenderedLines[13]).toEqual('footer line');
        surface.destroy();
    }

    @Test('footer bottom margin keeps one blank row under the composer footer')
    footerBottomMarginKeepsBlankRow() {
        const lines = [
            ...Array.from({ length: 30 }, (_value, index) => `line ${index + 1}`),
            'input shell',
            'meta line'
        ];
        const root = { addEventListener() {}, removeEventListener() {} } as any;
        const makeSurface = (footerBottomMargin?: number) => new TuiTerminalSurface({
            renderer: {
                renderToTuiLayout: () => ({
                    lines,
                    regions: [
                        { id: 'transcript', startRow: 0, endRow: 30 },
                        { id: 'footer', startRow: 30, endRow: 32 }
                    ]
                })
            },
            root,
            width: 80,
            height: 10,
            nativeScrollback: false,
            scrollViewport: true,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            footerBottomMargin,
            output: { write() {} }
        });

        // Generic surfaces keep the old arithmetic: the footer ends on the last row.
        const plain = makeSurface();
        plain.render();
        expect(plain.lastRenderedLines).toHaveLength(10);
        expect(plain.lastRenderedLines[9]).toEqual('meta line');
        plain.destroy();

        // The agent console declares one row so the meta line is not glued to
        // the terminal's bottom edge, matching the web console page margin.
        const spaced = makeSurface(1);
        spaced.render();
        expect(spaced.lastRenderedLines).toHaveLength(10);
        expect(spaced.lastRenderedLines[8]).toEqual('meta line');
        expect(spaced.lastRenderedLines[9]).toEqual('');
        spaced.destroy();
    }

    @Test('windows terminal rendered blocks locally')
    windowsTerminalRenderedBlocksLocally() {
        expect(compactRenderedLines(['', 'old', 'new', ''], 2)).toEqual(['old', 'new']);
        expect(compactRenderedBlocks([
            ['old-1'],
            ['selected-1', 'selected-2'],
            ['new-1']
        ], 3, 1)).toEqual(['selected-1', 'selected-2', 'new-1']);

        expect(compactRenderedBlocksWindow([
            ['old'],
            ['new-1', 'new-2']
        ], 2, 1).lines).toEqual(['new-1', 'new-2']);

        expect(windowRenderedLinesFromBottom(['l1', 'l2', 'l3'], 2, 1)).toEqual({
            lines: ['l1', 'l2'],
            startRow: 0,
            totalRows: 3
        });

        expect(windowRenderedBlocksFromBottomWithContext([
            ['old-1', 'old-2'],
            ['new-1', 'new-2', 'new-3']
        ], 4, 2)).toEqual({
            lines: ['old-1', 'old-2', '…', 'new-3'],
            startRow: 0,
            totalRows: 5
        });
    }

    @Test('parses terminal prompt and cursor helpers locally')
    parsesTerminalPromptAndCursorHelpersLocally() {
        expect(shouldUseAlternateScreen({})).toBe(true);
        expect(shouldUseAlternateScreen({}, false)).toBe(false);
        expect(shouldUseAlternateScreen({ TSDI_AGENT_ALT_SCREEN: '0' })).toBe(false);
        expect(shouldUseAlternateScreen({ TSDI_AGENT_ALT_SCREEN: 'false' })).toBe(false);
        expect(shouldUseAlternateScreen({ TSDI_AGENT_ALT_SCREEN: '1' })).toBe(true);
        expect(parseTerminalInputControlKey('\u001b[A')).toBe('up');
        expect(parseTerminalInputControlKey('\r')).toBe('return');
        expect(parseTerminalInputControlKey('x')).toBe(undefined);
        expect(parseTerminalTextPromptChunk(Buffer.from('sk-test\nextra'))).toEqual({
            text: 'sk-test',
            submitted: true
        });
        expect(parseTerminalTextPromptChunk(new TextEncoder().encode('token\nextra') as any)).toEqual({
            text: 'token',
            submitted: true
        });
        expect(shouldPlaceConsoleCursor({
            isTTY: true,
            isSelecting: false,
            hasBlockingSelectMenu: false,
            inputLocked: true,
            modalPromptActive: true,
            hasActiveTextPrompt: true,
            hasSessionFocus: false,
            hasMessageFocus: false,
            hasMessageDetailFocus: false
        })).toBe(true);
        expect(shouldSuppressConsoleDuplicatedKeypress({
            lastRawKey: 'x',
            lastRawAt: 100,
            now: 120,
            text: 'x'
        })).toBe(true);
        expect(shouldSuppressConsoleDuplicatedKeypress({
            lastRawKey: 'text',
            lastRawAt: 100,
            now: 120,
            text: 'x'
        })).toBe(true);
    }
}
