import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { SearchListComponent, SearchListItem, SearchListModule } from '../search-list';

async function settle(): Promise<void> {
    for (let index = 0; index < 40; index++) await Promise.resolve();
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

@Component({
    selector: 'search-list-host',
    imports: [SearchListComponent],
    template: `<ui-search-list :items="items" :recentIds="recentIds"
        @selectAction="onSelect" @closeAction="onClose" @changeAction="onChange"
        :footer="footer" :popover="popover" :topFade="topFade"
        :keyDownAction="onKeyDown"
        @dragStartAction="onDragStart"></ui-search-list>`
})
class SearchListHostComponent {
    items: SearchListItem[] = [
        { id: 'deploy', label: 'Deploy', group: 'Run', shortcut: 'Ctrl+D', description: 'Run command' },
        { id: 'delete', label: 'Delete session', group: 'Session' },
        { id: 'settings', label: 'Settings', group: 'App', disabled: true }
    ];
    recentIds = ['deploy'];
    selected = '';
    closed = 0;
    changed = '';
    dragged = '';
    footer = '';
    popover = false;
    topFade = true;
    claimed = 0;
    source?: (query: string, signal: AbortSignal) => Promise<any>;
    onSelect = (item: SearchListItem) => { this.selected = item.id; };
    onClose = () => { this.closed += 1; };
    onChange = (query: string) => { this.changed = query; };
    onKeyDown = (event: any) => {
        if (event?.key !== 'x') {
            return false;
        }
        this.claimed += 1;
        return true;
    };
    onDragStart = ([event, item]: [any, SearchListItem]) => {
        this.dragged = item.id;
        event.dataTransfer = { setData() { } };
    };
}

@Suite('common search-list')
export class SearchListTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(SearchListHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, SearchListModule],
            providers: [{
                provide: DOCUMENT,
                useFactory: () => {
                    const { JSDOM } = require('jsdom');
                    return new JSDOM('<!DOCTYPE html><html><body></body></html>').window.document;
                }
            }]
        });
    }

    @After()
    async clean() {
        await this.ctx.close();
    }

    private async mount(): Promise<{ host: SearchListHostComponent; list: SearchListComponent; root: HTMLElement; rootNow: () => HTMLElement }> {
        const ref = this.ctx.get(ComponentFactory).create(SearchListHostComponent, { injector: this.ctx }) as ComponentRef<SearchListHostComponent>;
        await ref.render();
        await settle();
        const list = (ref.hostView.queryAll(SearchListComponent) as ComponentRef<SearchListComponent>[])[0].instance;
        const rootNow = () => ref.hostView.rootNodes.find((node: any) => typeof node.querySelector === 'function') as HTMLElement;
        return { host: ref.instance, list, root: rootNow(), rootNow };
    }

    @Test('filters locally, keeps recent items first and moves the active row')
    async filtersAndNavigates() {
        const { host, list, root } = await this.mount();
        expect(list.rows[0].label).toEqual('Recent');
        expect(list.optionRows.map(item => item.id)).toEqual(['deploy', 'delete', 'settings']);

        list.setQuery('de');
        expect(host.changed).toEqual('de');
        expect(list.optionRows.map(item => item.id)).toEqual(['deploy', 'delete']);
        list.onKeydown({ key: 'ArrowDown', preventDefault() { } });
        expect(list.activeItem?.id).toEqual('delete');
        list.onKeydown({ key: 'Enter', preventDefault() { } });
        expect(host.selected).toEqual('delete');
        expect(root.querySelector('.ui-search-list-input')).toBeTruthy();
        expect(root.querySelector('[data-item-id="deploy"]')).toBeTruthy();
        expect(root.textContent).toContain('Ctrl+D');
    }

    @Test('marks rows draggable and routes dragstart to the host')
    async draggableRows() {
        const { host, root } = await this.mount();
        const row = root.querySelector('[data-item-id="deploy"]') as any;
        expect(row.getAttribute('draggable')).toBe('true');
        row.dispatchEvent(new (root.ownerDocument.defaultView as any).Event('dragstart', { bubbles: true }));
        expect(host.dragged).toEqual('deploy');
    }

    @Test('Home and End land on enabled rows')
    async homeAndEnd() {
        const { list } = await this.mount();
        list.onKeydown({ key: 'End', preventDefault() { } });
        expect(list.activeItem?.id).toEqual('delete');
        list.onKeydown({ key: 'Home', preventDefault() { } });
        expect(list.activeItem?.id).toEqual('deploy');
        list.setQuery('sett');
        expect(list.optionRows.map(item => item.id)).toEqual(['settings']);
        list.onKeydown({ key: 'Enter', preventDefault() { } });
        expect(list.activeId).toEqual('');
    }

    @Test('inline rows keep the description beside the label and sections jump')
    async inlineRowsAndSections() {
        const { list, rootNow } = await this.mount();
        list.rowLayout = 'inline';
        await settle();
        expect(rootNow().textContent).toContain('Deploy  Run command');
        expect(rootNow().querySelector('.ui-search-list-description')).toBeFalsy();

        list.moveSection(1);
        expect(list.activeItem?.id).toEqual('delete');
        list.moveSection(-1);
        expect(list.activeItem?.id).toEqual('deploy');

        list.open = false;
        await settle();
        expect(rootNow().querySelector('.ui-search-list-body')).toBeFalsy();
        expect(rootNow().querySelector('.ui-search-list-input')).toBeTruthy();
        list.open = true;
    }

    @Test('restores scrollTop and derives fade strengths from the scroll edge')
    async scrollAndFade() {
        const { list, rootNow } = await this.mount();
        list.scrollTop = 42;
        await settle();
        const body = rootNow().querySelector('.ui-search-list-body') as HTMLElement;
        expect(body.scrollTop).toEqual(42);

        list.onScroll({ currentTarget: { scrollTop: 30, scrollHeight: 100, clientHeight: 40 } });
        expect(list.fadeStyle['--ui-search-list-fade-top']).toEqual('0');
        expect(list.fadeStyle['--ui-search-list-fade-bottom']).toEqual('0');
        expect(list.scrollTop).toEqual(30);

        list.onScroll({ currentTarget: { scrollTop: 0, scrollHeight: 100, clientHeight: 40 } });
        expect(list.fadeStyle['--ui-search-list-fade-top']).toEqual('1');
        list.fade = false;
        expect(list.fadeStyle).toEqual({});
        list.fade = true;
    }

    @Test('renders a footer, opts into popover placement and lets hosts claim keys')
    async footerPopoverAndKeyHook() {
        const { host, list, rootNow } = await this.mount();
        list.footer = '3 more results';
        list.popover = true;
        list.topFade = false;
        await settle();
        const root = rootNow();
        expect(list.popover).toEqual(true);
        const surface = root.querySelector('.ui-search-list') as HTMLElement;
        expect(surface.getAttribute('data-popover')).toEqual('true');
        expect(surface.className).toContain('is-popover');
        expect(surface.querySelector('.ui-search-list-footer')?.textContent).toEqual('3 more results');

        list.onScroll({ currentTarget: { scrollTop: 20, scrollHeight: 100, clientHeight: 40 } });
        expect(list.fadeStyle['--ui-search-list-fade-top']).toEqual('0');

        const before = list.activeItem?.id;
        list.onKeydown({ key: 'x', preventDefault() { } });
        expect(host.claimed).toEqual(1);
        expect(list.activeItem?.id).toEqual(before);
        list.onKeydown({ key: 'ArrowDown', preventDefault() { } });
        expect(list.activeItem?.id).toEqual('delete');
    }

    @Test('controlled mode hides the input and follows the host selection')
    async controlledMode() {
        const { list, rootNow } = await this.mount();
        list.showInput = false;
        list.selectedId = 'delete';
        await settle();
        expect(rootNow().querySelector('.ui-search-list-input')).toBeFalsy();
        expect(list.activeId).toEqual('delete');
        expect(list.rows.find(row => row.kind === 'option' && row.item?.id === 'delete')?.active).toEqual(true);
        list.selectedId = 'missing';
        expect(list.activeId).toEqual('deploy');
        list.showInput = true;
        await settle();
        expect(rootNow().querySelector('.ui-search-list-input')).toBeTruthy();
    }

    @Test('outside dismissal is opt-in through SelectionPanelPolicy')
    async outsidePolicy() {
        const { host, list, root } = await this.mount();
        const doc = this.ctx.get(DOCUMENT) as Document;
        root && doc.body.appendChild(root);
        try {
            expect(list.selectionPolicy.outside).toEqual(false);
            list.policy = { outside: true };
            await settle();
            doc.body.dispatchEvent(new (doc.defaultView as any).MouseEvent('pointerdown', { bubbles: true }));
            expect(list.open).toEqual(false);
            expect(host.closed).toEqual(1);
        } finally {
            root?.remove();
        }
    }

    @Test('Escape closes and disabled rows are skipped')
    async closesAndSkipsDisabled() {
        const { host, list } = await this.mount();
        list.move(1);
        expect(list.activeItem?.id).toEqual('delete');
        list.onKeydown({ key: 'Escape', preventDefault() { } });
        expect(host.closed).toEqual(1);
    }

    @Test('async sources debounce, cache and time out')
    async asyncPolicy() {
        const { list } = await this.mount();
        let calls = 0;
        list.debounce = 10;
        list.source = async (query: string) => {
            calls += 1;
            return { items: [{ id: query, label: query }] };
        };
        list.setQuery('a');
        expect(calls).toEqual(0);
        await sleep(25);
        expect(calls).toEqual(1);
        expect(list.optionRows.map(item => item.id)).toEqual(['a']);

        list.setQuery('b');
        await sleep(25);
        expect(calls).toEqual(2);
        list.setQuery('a');
        expect(calls).toEqual(2);
        expect(list.optionRows.map(item => item.id)).toEqual(['a']);

        list.clearCache();
        list.debounce = 0;
        list.requestTimeout = 10;
        list.source = () => new Promise(() => { /* never settles */ });
        list.setQuery('slow');
        await sleep(25);
        expect(list.loadingState).toEqual(false);
        expect(list.error).toContain('timed out');
    }

    @Test('async sources abort stale requests, surface errors and retry')
    async asyncSource() {
        const { host, list } = await this.mount();
        const pending: Array<{ query: string; signal: AbortSignal; resolve: (result: any) => void }> = [];
        host.source = ((query: string, signal: AbortSignal) => new Promise(resolve => {
            pending.push({ query, signal, resolve });
        })) as any;
        list.source = host.source;
        list.setQuery('ab');
        list.setQuery('abc');
        expect(pending.map(entry => entry.query)).toEqual(['ab', 'abc']);
        expect(pending[0].signal.aborted).toEqual(true);
        pending[1].resolve({ items: [{ id: 'abc', label: 'abc' }] });
        await settle();
        expect(list.loadingState).toEqual(false);
        expect(list.optionRows.map(item => item.id)).toEqual(['abc']);

        host.source = (async () => { throw new Error('backend down'); }) as any;
        list.source = host.source;
        list.setQuery('fail');
        await settle();
        expect(list.error).toContain('backend down');

        host.source = (async () => ({ items: [{ id: 'fail', label: 'fail recovered' }] })) as any;
        list.source = host.source;
        list.retry();
        await settle();
        expect(list.error).toEqual('');
        expect(list.optionRows.map(item => item.id)).toEqual(['fail']);
    }
}
