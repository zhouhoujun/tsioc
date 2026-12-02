import { InMemoryCommandExecutionControl } from '@tsdi/agent';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { JSDOM } from 'jsdom';
import { AgentConsoleSessionState } from '../src';
import { buildTurnMessageInput } from '../src/AgentConsoleExportHandlers';
import {
    AGENT_WEB_ATTACHMENT_MAX_BYTES,
    createAgentConsoleWebAttachmentIntake
} from '../web-console/attachments';

function createFixture(): {
    dom: JSDOM;
    mount: HTMLElement;
    state: AgentConsoleSessionState;
    notices: string[];
    pick(): void;
    dispose(): void;
} {
    const dom = new JSDOM('<!DOCTYPE html><html><body><div id="agent-console"><textarea></textarea></div></body></html>', {
        url: 'http://localhost:3100/?session=root'
    });
    const mount = dom.window.document.getElementById('agent-console') as HTMLElement;
    const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
    state.configure({ sessionId: 'root', workspace: '' });
    const notices: string[] = [];
    // Production wiring (state merge + notices), not a test-local reimplementation.
    const intake = createAgentConsoleWebAttachmentIntake({
        document: dom.window.document,
        mount,
        state,
        notify: message => { notices.push(message); }
    });
    return { dom, mount, state, notices, pick: () => intake.pick(), dispose: () => intake.dispose() };
}

/** A dropped/pasted payload without constructing a real DataTransfer (JSDOM has none). */
function fileEvent(
    dom: JSDOM,
    type: 'dragenter' | 'dragover' | 'dragleave' | 'drop',
    files: File[] | null,
    types: string[] = files ? ['Files'] : ['text/plain']
): Event {
    const event = new dom.window.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', {
        value: { types, files, dropEffect: 'none' }
    });
    return event;
}

function pasteEvent(dom: JSDOM, files: File[]): Event {
    const event = new dom.window.Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { files, items: [] } });
    return event;
}

async function settle(condition: () => boolean, attempts = 50): Promise<void> {
    for (let index = 0; index < attempts; index += 1) {
        if (condition()) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
}

@Suite('web console attachments: drop and paste')
export class WebConsoleAttachmentsTest {
    @Test('dropping an image adds a pending image attachment with its data URL')
    async dropImage() {
        const fixture = createFixture();
        const file = new fixture.dom.window.File([new Uint8Array([1, 2, 3])], 'shot.png', { type: 'image/png' });

        const enter = fileEvent(fixture.dom, 'dragenter', [file]);
        fixture.mount.dispatchEvent(enter);
        expect(enter.defaultPrevented).toEqual(true);
        expect(fixture.mount.classList.contains('agent-web-drop-target')).toEqual(true);

        const drop = fileEvent(fixture.dom, 'drop', [file]);
        fixture.mount.dispatchEvent(drop);
        expect(drop.defaultPrevented).toEqual(true);
        expect(fixture.mount.classList.contains('agent-web-drop-target')).toEqual(false);

        await settle(() => fixture.state.pendingAttachments.length > 0);
        const [attachment] = fixture.state.pendingAttachments;
        expect(attachment.kind).toEqual('image');
        expect(attachment.name).toEqual('shot.png');
        expect(attachment.mediaType).toEqual('image/png');
        expect(attachment.imageUrl?.startsWith('data:image/png;base64,')).toEqual(true);
        // The footer counts it and the turn payload carries the same parts the
        // terminal `/attach` path produces.
        expect(fixture.state.inputHintLabel).toContain('1 attachment');
        const turn = buildTurnMessageInput('look', fixture.state.pendingAttachments);
        expect(turn?.parts).toEqual([
            { type: 'text', text: 'look' },
            { type: 'image', imageUrl: attachment.imageUrl, mediaType: 'image/png', name: 'shot.png' }
        ]);

        fixture.dispose();
    }

    @Test('pasting a clipboard file attaches it and suppresses the pasted filename')
    async pasteFile() {
        const fixture = createFixture();
        const textarea = fixture.mount.querySelector('textarea') as HTMLTextAreaElement;
        const file = new fixture.dom.window.File(['hello'], 'notes.md', { type: '' });

        const paste = pasteEvent(fixture.dom, [file]);
        textarea.dispatchEvent(paste);
        expect(paste.defaultPrevented).toEqual(true);

        await settle(() => fixture.state.pendingAttachments.length > 0);
        const [attachment] = fixture.state.pendingAttachments;
        expect(attachment.kind).toEqual('file');
        expect(attachment.name).toEqual('notes.md');
        // Extension wins over the (often empty) browser MIME.
        expect(attachment.mediaType).toEqual('text/markdown');
        expect(attachment.dataUrl?.startsWith('data:text/markdown;base64,')).toEqual(true);

        fixture.dispose();
    }

    @Test('the attach action opens a file picker and selected files use the same intake')
    async pickerAttachesFile() {
        const fixture = createFixture();
        const picker = fixture.mount.querySelector('input[type="file"]') as HTMLInputElement;
        expect(picker).toBeTruthy();
        expect(picker.multiple).toEqual(true);
        expect(picker.accept).toContain('.png');
        let opened = 0;
        picker.addEventListener('click', event => { opened += 1; event.preventDefault(); });

        fixture.pick();
        expect(opened).toEqual(1);

        const file = new fixture.dom.window.File(['hello'], 'notes.md', { type: '' });
        Object.defineProperty(picker, 'files', { configurable: true, value: [file] });
        picker.dispatchEvent(new fixture.dom.window.Event('change'));
        await settle(() => fixture.state.pendingAttachments.length > 0);
        expect(fixture.state.pendingAttachments[0].name).toEqual('notes.md');
        expect(fixture.state.pendingAttachments[0].dataUrl?.startsWith('data:text/markdown;base64,')).toEqual(true);
        expect(picker.value).toEqual('');

        fixture.dispose();
        expect(fixture.mount.querySelector('input[type="file"]')).toBeFalsy();
    }

    @Test('text drags are not claimed, so normal text selection still drops')
    async textDragUntouched() {
        const fixture = createFixture();
        const over = fileEvent(fixture.dom, 'dragover', null, ['text/plain']);
        fixture.mount.dispatchEvent(over);
        expect(over.defaultPrevented).toEqual(false);
        expect(fixture.mount.classList.contains('agent-web-drop-target')).toEqual(false);
        fixture.dispose();
    }

    @Test('an unsupported extension is rejected with the supported list')
    async unsupported() {
        const fixture = createFixture();
        const file = new fixture.dom.window.File(['zip'], 'archive.zip', { type: 'application/zip' });
        fixture.mount.dispatchEvent(fileEvent(fixture.dom, 'drop', [file]));
        await settle(() => fixture.notices.length > 0);
        expect(fixture.state.pendingAttachments.length).toEqual(0);
        expect(fixture.notices[0]).toContain('archive.zip');
        expect(fixture.notices[0]).toContain('png');
        fixture.dispose();
    }

    @Test('files above the size ceiling are skipped with the limit named')
    async tooLarge() {
        const fixture = createFixture();
        const file = new fixture.dom.window.File(['x'], 'huge.png', { type: 'image/png' });
        Object.defineProperty(file, 'size', { value: AGENT_WEB_ATTACHMENT_MAX_BYTES + 1 });
        fixture.mount.dispatchEvent(fileEvent(fixture.dom, 'drop', [file]));
        await settle(() => fixture.notices.length > 0);
        expect(fixture.state.pendingAttachments.length).toEqual(0);
        expect(fixture.notices[0]).toContain('huge.png');
        expect(fixture.notices[0]).toContain('10 MB');
        fixture.dispose();
    }

    @Test('dropping the same name replaces the pending attachment instead of duplicating it')
    async replacesByName() {
        const fixture = createFixture();
        const first = new fixture.dom.window.File(['a'], 'diagram.png', { type: 'image/png' });
        const second = new fixture.dom.window.File(['bb'], 'diagram.png', { type: 'image/png' });

        fixture.mount.dispatchEvent(fileEvent(fixture.dom, 'drop', [first]));
        await settle(() => fixture.state.pendingAttachments.length === 1);
        const firstId = fixture.state.pendingAttachments[0].id;
        fixture.mount.dispatchEvent(fileEvent(fixture.dom, 'drop', [second]));
        await settle(() => fixture.state.pendingAttachments.length === 1
            && fixture.state.pendingAttachments[0]?.id !== firstId);
        expect(fixture.state.pendingAttachments.length).toEqual(1);
        expect(fixture.state.pendingAttachments[0].id).not.toEqual(firstId);
        expect(fixture.state.pendingAttachments[0].name).toEqual('diagram.png');
        fixture.dispose();
    }

    @Test('dispose drops the listeners and the drop-target ring')
    async dispose() {
        const fixture = createFixture();
        const file = new fixture.dom.window.File(['a'], 'shot.png', { type: 'image/png' });
        fixture.mount.dispatchEvent(fileEvent(fixture.dom, 'dragenter', [file]));
        expect(fixture.mount.classList.contains('agent-web-drop-target')).toEqual(true);

        fixture.dispose();
        expect(fixture.mount.classList.contains('agent-web-drop-target')).toEqual(false);

        const drop = fileEvent(fixture.dom, 'drop', [file]);
        fixture.mount.dispatchEvent(drop);
        expect(drop.defaultPrevented).toEqual(false);
        await settle(() => fixture.state.pendingAttachments.length > 0, 5);
        expect(fixture.state.pendingAttachments.length).toEqual(0);
    }
}
