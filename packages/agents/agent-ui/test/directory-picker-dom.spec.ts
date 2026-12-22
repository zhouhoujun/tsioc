import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { AgentDirectoryPickerComponent } from '../src/AgentDirectoryPickerComponent';
import { AGENT_DIRECTORY_BROWSER } from '../src/AgentDirectoryBrowser';
import { DialogComponent } from '@tsdi/components/ui/dialog';
import { AgentWebWorkspaceService } from '../web-console/workspace-service';
import { AGENT_WEB_CONFIG } from '../web-console/web-config';

@Component({
    selector: 'directory-picker-host',
    imports: [AgentDirectoryPickerComponent, DialogComponent],
    template: `<dialog-panel overlayOpen="true" className="agent-web-picker agent-web-dialog" title="Probe">
        <agent-directory-picker :labels="demoLabels" @selectAction="select" @closeAction="close"></agent-directory-picker>
    </dialog-panel>`
})
class DirectoryPickerHostComponent {
    demoLabels: Record<string, string> = { noSubfolders: 'No subfolders.' };
    selected: string[] = [];
    closes = 0;
    select = (path: string) => { this.selected.push(path); };
    close = () => { this.closes += 1; };
}

@Suite('directory picker DOM')
export class DirectoryPickerDomTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(DirectoryPickerHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale: 'en' } } },
                {
                    provide: AgentWebWorkspaceService,
                    useValue: {
                        roots: async () => ['/a', '/b'],
                        browse: async (root: string, path: string) => path === 'src'
                            ? { root, path, entries: [{ name: 'nested', path: 'src/nested' }] }
                            : { root, path: path || '', entries: [{ name: 'src', path: 'src' }] },
                        addRoot: async () => ['/a', '/b'],
                        removeRoot: async () => ['/a']
                    }
                },
                { provide: AGENT_DIRECTORY_BROWSER, useExisting: AgentWebWorkspaceService },
                {
                    provide: DOCUMENT,
                    useFactory: () => {
                        const { JSDOM } = require('jsdom');
                        return new JSDOM('<!DOCTYPE html><html><body></body></html>').window.document;
                    }
                }
            ]
        });
    }

    @After()
    async clean() {
        await this.ctx.close();
    }

    protected async mount(): Promise<{ host: DirectoryPickerHostComponent; root: HTMLElement; picker: AgentDirectoryPickerComponent }> {
        const ref = this.ctx.get(ComponentFactory).create(DirectoryPickerHostComponent, { injector: this.ctx }) as ComponentRef<DirectoryPickerHostComponent>;
        await ref.render();
        const settle = async () => { for (let index = 0; index < 8; index++) await Promise.resolve(); };
        await settle();
        const root = ref.hostView.rootNodes.find(node => (node as HTMLElement).nodeType === 1) as HTMLElement;
        const pickerRef = ref.hostView.query(AgentDirectoryPickerComponent) as ComponentRef<AgentDirectoryPickerComponent>;
        return { host: ref.instance as DirectoryPickerHostComponent, root, picker: pickerRef.instance };
    }

    @Test('opens the shared dialog overlay and filters folders from real input events')
    async filters() {
        const { host, root, picker } = await this.mount();
        const settle = async () => { for (let index = 0; index < 8; index++) await Promise.resolve(); };
        const panel = root.querySelector('.agent-web-picker') as HTMLElement;
        expect(!!panel).toEqual(true);
        expect(root.querySelectorAll('.agent-web-picker').length).toEqual(1);
        expect(panel.getAttribute('data-overlay-open')).toEqual('true');

        const search = root.querySelector('.agent-web-picker-input') as HTMLInputElement;
        search.value = 'missing';
        search.dispatchEvent(new (search.ownerDocument.defaultView as any).Event('input', { bubbles: true }));
        await settle();
        expect(picker.query).toEqual('missing');
        expect(picker.filteredEntries).toEqual([]);
        const note = root.querySelector('.agent-web-picker-note') as HTMLElement;
        expect(note?.textContent).toContain('No subfolders.');

        search.value = '';
        search.dispatchEvent(new (search.ownerDocument.defaultView as any).Event('input', { bubbles: true }));
        await settle();
        const row = root.querySelector('.agent-web-picker-row') as HTMLButtonElement;
        row.click();
        await settle();
        expect(picker.path).toEqual('src');
        (root.querySelector('.agent-web-picker-footer .is-primary') as HTMLButtonElement).click();
        expect(host.selected).toEqual(['/a/src']);
    }
}
