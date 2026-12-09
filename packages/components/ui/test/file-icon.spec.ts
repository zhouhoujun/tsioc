import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { FileIconComponent, FileIconModule, resolveFileIcon } from '../file-icon';

@Component({
    selector: 'file-icon-host',
    imports: [FileIconComponent],
    template: `
    <ui-file-icon name="src/app.ts"></ui-file-icon>
    <ui-file-icon name="src" directory></ui-file-icon>
    <ui-file-icon name="logo.svg" size="lg" ariaLabel="Logo image"></ui-file-icon>`
})
class FileIconHostComponent {}

@Suite('common file icon')
export class FileIconTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(FileIconHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, FileIconModule],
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

    @Test('maps extensions and special names to stable kinds')
    maps() {
        expect(resolveFileIcon('src/app.ts')).toEqual({ kind: 'typescript', glyph: 'TS' });
        expect(resolveFileIcon('App.tsx')).toEqual({ kind: 'typescript', glyph: 'TS' });
        expect(resolveFileIcon('package.json')).toEqual({ kind: 'json', glyph: '{}' });
        expect(resolveFileIcon('Cargo.toml')).toEqual({ kind: 'rust', glyph: 'RS' });
        expect(resolveFileIcon('styles.scss')).toEqual({ kind: 'style', glyph: '#' });
        expect(resolveFileIcon('photo.PNG')).toEqual({ kind: 'image', glyph: 'IM' });
        expect(resolveFileIcon('.gitignore')).toEqual({ kind: 'file', glyph: '·' });
        expect(resolveFileIcon('LICENSE')).toEqual({ kind: 'file', glyph: '·' });
        expect(resolveFileIcon('src', true)).toEqual({ kind: 'directory', glyph: '▣' });
    }

    @Test('renders the glyph, tone class and accessible file name')
    async renders() {
        const ref = this.ctx.get(ComponentFactory).create(FileIconHostComponent, { injector: this.ctx }) as ComponentRef<FileIconHostComponent>;
        await ref.render();
        await Promise.resolve();
        const icons = ref.hostView.rootNodes
            .filter(node => (node as HTMLElement).nodeType === 1)
            .map(node => (node as HTMLElement).classList.contains('ui-file-icon')
                ? node as HTMLElement
                : (node as HTMLElement).querySelector('.ui-file-icon') as HTMLElement)
            .filter(Boolean);
        expect(icons.map(icon => icon.textContent)).toEqual(['TS', '▣', 'IM']);
        expect(icons.map(icon => icon.dataset.kind)).toEqual(['typescript', 'directory', 'image']);
        expect(icons[0].classList.contains('is-typescript')).toEqual(true);
        expect(icons[0].getAttribute('role')).toEqual('img');
        expect(icons[0].getAttribute('aria-label')).toEqual('src/app.ts');
        expect(icons[1].classList.contains('is-directory')).toEqual(true);
        expect(icons[2].classList.contains('is-lg')).toEqual(true);
        expect(icons[2].getAttribute('aria-label')).toEqual('Logo image');
    }
}
