import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule, ViewChild } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { JSDOM } from 'jsdom';
import { ConsoleRenderer, ConsoleTemplateModule } from '@tsdi/components/console';
import { AgentModule } from '@tsdi/agent';
import { AgentConsoleComponent, AgentConsoleMessagesPanelComponent, AgentUiModule } from '../src';
import { renderAgentConsoleMessageItems } from '../src/AgentConsoleMessageItemRenderer';
import { AgentWebImageViewerComponent } from '../web-console/image-viewer';

async function settle(): Promise<void> {
    for (let index = 0; index < 120; index++) await Promise.resolve();
}

function imageMessage() {
    return {
        id: 'u-image',
        role: 'user',
        content: 'describe this',
        createdAt: 1,
        parts: [
            { type: 'text', text: 'describe this' },
            { type: 'image', imageUrl: 'data:image/png;base64,AAA', name: 'shot.png', mediaType: 'image/png' }
        ]
    } as any;
}


@Component({
    selector: 'image-viewer-test-host',
    imports: [AgentWebImageViewerComponent],
    template: `<agent-image-viewer :label="label" @closeAction="onClosed"></agent-image-viewer>`
})
class ImageViewerTestHost {
    label = 'Close image';
    closed = 0;
    onClosed(): void { this.closed += 1; }
    @ViewChild(AgentWebImageViewerComponent) viewer?: AgentWebImageViewerComponent;
}

@Suite('message image attachments')
export class MessageImageAttachmentTest {
    @Test('the rendered item keeps the textual summary and exposes the image URL')
    itemsCarryImages() {
        const [item] = renderAgentConsoleMessageItems([imageMessage()]);
        expect(item.images?.map(image => image.url)).toEqual(['data:image/png;base64,AAA']);
        expect(item.images?.[0]?.name).toEqual('shot.png');
        // The terminal transcript keeps the textual summary it already shipped.
        expect(item.lines.map(line => line.content).join('\n')).toContain('[Image: shot.png]');
        const [plain] = renderAgentConsoleMessageItems([
            { id: 'u-text', role: 'user', content: 'no image', createdAt: 2 } as any
        ]);
        expect(plain.images).toBeUndefined();
    }

    @Test('the DOM transcript paints thumbnails and routes clicks to the host hook')
    async domTranscript() {
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        const ctx: ApplicationContext = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [{ provide: DOCUMENT, useValue: dom.window.document }]
        });
        try {
            const ref = ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
            ref.instance.sessionState.setMessages([imageMessage()]);
            await ref.render();
            await settle();
            const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
            const root = panel.hostView.rootNodes[0] as any;
            const image = root.querySelector('.message-image') as HTMLImageElement;
            expect(image).toBeTruthy();
            expect(image.getAttribute('src')).toEqual('data:image/png;base64,AAA');
            expect(image.getAttribute('alt')).toEqual('shot.png');
            expect(root.textContent).toContain('[Image: shot.png]');

            const opened: any[] = [];
            ref.instance.sessionState.openImageAction = value => opened.push(value);
            image.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
            expect(opened).toHaveLength(1);
            expect(opened[0].url).toEqual('data:image/png;base64,AAA');
            expect(opened[0].name).toEqual('shot.png');
        } finally {
            await ctx.close();
        }
    }

    @Test('the terminal transcript is unchanged by the image markup')
    async terminalTranscript() {
        const ctx: ApplicationContext = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, ConsoleTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
            const state = ref.instance.sessionState;
            state.setMessages([imageMessage()]);
            await ref.render();
            await settle();
            const renderer = ctx.get(ConsoleRenderer) as ConsoleRenderer;
            const panel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
            const withImages = renderer.renderToLines(panel.hostView.rootNodes[0]).map(line => String(line));

            // Same content and summary, but no image parts: the terminal must
            // paint exactly the same rows (the <img> markup contributes none).
            state.setMessages([{
                ...imageMessage(),
                parts: undefined,
                content: 'describe this\n[Image: shot.png]'
            } as any]);
            await ref.render();
            await settle();
            const summaryOnly = renderer.renderToLines(panel.hostView.rootNodes[0]).map(line => String(line));
            expect(withImages.filter(line => line.trim())).toEqual(summaryOnly.filter(line => line.trim()));
            expect(withImages.join('\n')).toContain('[Image: shot.png]');
        } finally {
            await ctx.close();
        }
    }

    @Test('the browser viewer opens full size, closes on Escape/backdrop, and disposes')
    async viewerLifecycle() {
        const dom = new JSDOM('<!DOCTYPE html><html><body><div id="root"></div></body></html>');
        const document = dom.window.document;
        const container = document.getElementById('root') as HTMLElement;
        const ctx = await Application.run(ComponentsModule, {
            deps: [HtmlTemplateModule],
            providers: [{ provide: DOCUMENT, useValue: document }]
        });
        const ref = ctx.get(ComponentFactory).create(ImageViewerTestHost, { injector: ctx }) as ComponentRef<ImageViewerTestHost>;
        await ref.render();
        const hostRoot = ref.hostView.rootNodes.find(node => (node as any).nodeType === 1) as HTMLElement;
        container.appendChild(hostRoot);
        const host = ref.instance as any;
        const viewer = host.viewer?.instance ?? host.viewer;
        viewer.openImage({ url: 'data:image/png;base64,BBB', name: 'photo.png' });
        await Promise.resolve();
        const element = container.querySelector('.agent-image-viewer') as HTMLElement;
        expect(element).toBeTruthy();
        expect(element.hidden).toBe(false);
        expect(element.querySelector('.agent-image-viewer-image')?.getAttribute('src'))
            .toEqual('data:image/png;base64,BBB');
        expect(element.querySelector('.agent-image-viewer-caption')?.textContent).toEqual('photo.png');
        expect(element.querySelector('.agent-image-viewer-close')?.getAttribute('aria-label')).toEqual('Close image');

        // A click on the bitmap keeps the viewer open.
        element.querySelector('.agent-image-viewer-image')?.dispatchEvent(
            new dom.window.MouseEvent('click', { bubbles: true }));
        expect(element.hidden).toBe(false);

        document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await Promise.resolve();
        expect(element.hidden).toBe(true);
        expect(element.querySelector('.agent-image-viewer-image')?.getAttribute('src')).toBeFalsy();

        viewer.openImage({ url: 'data:image/png;base64,CCC', name: 'second.png' });
        await Promise.resolve();
        expect(element.hidden).toBe(false);
        // The backdrop (the overlay itself) closes.
        element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
        await Promise.resolve();
        expect(element.hidden).toBe(true);

        (ref as any).destroy?.();
        await ctx.close();
        hostRoot.remove();
        expect(container.querySelector('.agent-image-viewer')).toBeFalsy();
    }
}
