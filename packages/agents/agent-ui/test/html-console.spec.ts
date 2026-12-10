import expect = require('expect');
import { BeforeEach, Suite, Test, AfterEach } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { PanelComponent } from '@tsdi/components/ui/panel';
import { AgentModule } from '@tsdi/agent';
import {
    AgentConsoleActivityPanelComponent,
    AgentConsoleComponent,
    AgentConsoleInputPanelComponent,
    AgentConsoleMessagesPanelComponent,
    AgentConsoleSessionsPanelComponent,
    AgentConsoleSelectPanelComponent,
    AgentConsoleSettingsCenterPanelComponent,
    AgentConsoleStatusPanelComponent,
    AgentConsoleToolRunsPanelComponent,
    AgentConsoleToolsPanelComponent,
    AgentConsoleWorkingPanelComponent,
    AgentUiModule
} from '../src';

@Component({
    selector: 'html-panel-test',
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
class HtmlPanelTestComponent {
    summary = 'Preview';
    summaryLines = ['line 1', 'line 2', '… 2 more lines'];
    detailLines = ['line 1', 'line 2', 'line 3', 'line 4'];
    showFooter = true;
    footer = 'Footer';
}

async function settleDynamicMessages(): Promise<void> {
    for (let index = 0; index < 128; index++) await Promise.resolve();
}

@Suite('Agent HTML console')
export class HtmlConsoleTest {
    ctx!: ApplicationContext;

    @BeforeEach()
    async init() {
        this.ctx = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [{
                provide: DOCUMENT,
                useFactory: () => {
                    const { JSDOM } = require('jsdom');
                    const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
                    return dom.window.document;
                }
            }]
        });
    }

    @Test('attachment chip labels localize and fall back without a name')
    localizedAttachmentLabel() {
        const panel = new AgentConsoleInputPanelComponent(undefined, {
            translate: (key: string) => key === 'agent.message.removeAttachment' ? '移除附件' : ''
        } as any);
        expect(panel.removeAttachmentLabelFor('notes.md')).toEqual('移除附件: notes.md');
        expect(panel.removeAttachmentLabelFor('')).toEqual('移除附件');
    }

    @Test('composer toolbar exposes attach, agent, model and send below the input')
    async composerToolbarControls() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const state = ref.instance.sessionState;
        let attachCalls = 0;
        let agentCalls = 0;
        let modelCalls = 0;
        let submitCalls = 0;
        state.attachAction = () => { attachCalls += 1; };
        state.openAgentMenuAction = () => { agentCalls += 1; };
        state.openModelMenuAction = () => { modelCalls += 1; };
        state.submitAction = async () => { submitCalls += 1; };
        state.setProvider('deepseek');
        state.setModel('deepseek-v4-flash');
        state.setActiveArchetype('build');
        await settleDynamicMessages();

        const inputPanel = ref.hostView.query(AgentConsoleInputPanelComponent) as ComponentRef<AgentConsoleInputPanelComponent>;
        const statusPanel = ref.hostView.query(AgentConsoleStatusPanelComponent) as ComponentRef<AgentConsoleStatusPanelComponent>;
        const inputRoot = inputPanel.hostView.rootNodes[0] as any;
        const statusRoot = statusPanel.hostView.rootNodes[0] as any;
        const toolbar = inputRoot.querySelector('.input-toolbar') as HTMLElement;
        expect(toolbar).toBeTruthy();
        expect(toolbar.textContent).toContain('Build');
        expect(toolbar.textContent).toContain('DeepSeek / deepseek-v4-flash');

        const attach = toolbar.querySelector('.input-tool-attach') as HTMLElement;
        const agent = toolbar.querySelector('.input-tool-agent') as HTMLElement;
        const model = toolbar.querySelector('.input-tool-model') as HTMLElement;
        const send = toolbar.querySelector('.input-tool-send') as HTMLButtonElement;
        attach.click();
        agent.click();
        model.click();
        expect(attachCalls).toEqual(1);
        expect(agentCalls).toEqual(1);
        expect(modelCalls).toEqual(1);
        expect(send.disabled).toEqual(true);

        state.setInput('hello', 5);
        await settleDynamicMessages();
        expect(send.disabled).toEqual(false);
        send.click();
        await settleDynamicMessages();
        expect(submitCalls).toEqual(1);

        // The status rail moved below the composer, not above it.
        expect((inputRoot.compareDocumentPosition(statusRoot) & 4)).toEqual(4);
    }

    @Test('pending attachments render as removable composer chips in DOM hosts')
    async pendingAttachmentChips() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        let attachCalls = 0;
        let interruptCalls = 0;
        ref.instance.sessionState.attachAction = () => { attachCalls += 1; };
        ref.instance.sessionState.interruptAction = () => { interruptCalls += 1; };
        ref.instance.sessionState.setStatus('running');
        ref.instance.sessionState.setPendingAttachments([
            { id: 'a1', kind: 'file', path: 'notes.md', name: 'notes.md', mediaType: 'text/markdown' } as any,
            { id: 'a2', kind: 'image', path: 'shot.png', name: 'shot.png', mediaType: 'image/png', dataUrl: 'data:image/png;base64,AAAA' } as any
        ]);
        await settleDynamicMessages();
        const inputPanel = ref.hostView.query(AgentConsoleInputPanelComponent) as ComponentRef<AgentConsoleInputPanelComponent>;
        const inputRoot = inputPanel.hostView.rootNodes[0] as any;
        const chips = Array.from(inputRoot.querySelectorAll('.input-attachment')) as HTMLElement[];
        expect(chips.length).toEqual(2);
        expect(chips[0].textContent).toContain('notes.md');
        expect(chips[1].textContent).toContain('shot.png');
        expect(chips[0].querySelector('.input-attachment-thumb')).toBeFalsy();
        const thumb = chips[1].querySelector('.input-attachment-thumb') as HTMLImageElement | null;
        expect(thumb).toBeTruthy();
        expect(thumb!.getAttribute('src')).toEqual('data:image/png;base64,AAAA');
        expect(thumb!.getAttribute('alt')).toEqual('shot.png');
        expect(chips[0].getAttribute('aria-label')).toEqual('Remove attachment: notes.md');
        expect(chips[1].getAttribute('aria-label')).toEqual('Remove attachment: shot.png');

        ref.instance.sessionState.pendingAttachments[0].name = 'renamed.md';
        await settleDynamicMessages();
        expect(chips[0].getAttribute('aria-label')).toEqual('Remove attachment: renamed.md');

        const attach = inputRoot.querySelector('.input-attach') as HTMLElement;
        expect(attach.textContent).toEqual('Attach');
        attach.click();
        expect(attachCalls).toEqual(1);
        const stop = inputRoot.querySelector('.input-stop') as HTMLElement;
        expect(stop.textContent).toEqual('Stop');
        stop.click();
        expect(interruptCalls).toEqual(1);

        chips[0].click();
        await settleDynamicMessages();
        expect(ref.instance.sessionState.pendingAttachments.map(item => item.name)).toEqual(['shot.png']);
        expect(inputRoot.querySelectorAll('.input-attachment').length).toEqual(1);
    }

    @Test('renders console component')
    async render() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const longMessage = 'averylongconversationtoken'.repeat(8);
        const markdownMessage = `**assistant**\n\`\`\`ts\n${longMessage}\n\`\`\``;
        ref.instance.sessionState.setConsoleOptions({ summaryMaxLength: longMessage.length + 16 });
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: 'hello', createdAt: 1 } as any,
            { id: 'a1', role: 'assistant', content: markdownMessage, createdAt: 2 } as any
        ]);
        ref.instance.sessionState.setSessions([
            { id: 'default', current: true, messageCount: 2, updatedAt: 2 } as any,
            { id: 'chat-2', current: false, messageCount: 1, updatedAt: 1 } as any
        ]);
        ref.instance.sessionState.setTasksCount(1);
        ref.instance.sessionState.setTokenUsage({
            promptTokens: 120,
            completionTokens: 1080,
            totalTokens: 1200
        });
        await settleDynamicMessages();
        const root = ref.hostView.rootNodes[0] as any;
        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const inputPanel = ref.hostView.query(AgentConsoleInputPanelComponent) as ComponentRef<AgentConsoleInputPanelComponent>;
        const messagesRoot = messagesPanel.hostView.rootNodes[0] as any;
        const inputRoot = inputPanel.hostView.rootNodes[0] as any;
        const selectPanel = ref.hostView.query(AgentConsoleSelectPanelComponent) as ComponentRef<AgentConsoleSelectPanelComponent> | null;
        expect(inputRoot.querySelector('.input-shell')).toBeTruthy();
        expect(inputRoot.querySelector('.input-shell')?.getAttribute('class')).toContain('input-shell');
        expect(inputRoot.querySelector('.input-entry')?.getAttribute('class')).toContain('input-entry');
        expect(root.getAttribute('style')).toBeFalsy();
        expect(root.getAttribute('data-theme')).toEqual('dark');
        expect(inputRoot.querySelector('.agent-input')?.getAttribute('placeholder')).toContain('Ask code or files');
        expect(inputRoot.querySelector('.agent-input')?.getAttribute('class')).toContain('agent-input');
        // Model/token context lives on the compact status rail, not the composer.
        const statusPanel = ref.hostView.query(AgentConsoleStatusPanelComponent) as ComponentRef<AgentConsoleStatusPanelComponent>;
        const statusRoot = statusPanel.hostView.rootNodes[0] as any;
        expect(statusRoot.textContent).toContain('deepseek-v4-flash');
        expect(statusRoot.textContent).toContain('1.2K');
        expect(inputRoot.querySelector('.input-meta')?.textContent || '').not.toContain('1.2K');
        expect(messagesRoot.textContent).toContain('›');
        expect(messagesRoot.textContent).toContain('hello');
        // DOM hosts reveal /activity targets by source message id.
        expect(messagesRoot.querySelector('[data-message-id="u1"]')).toBeTruthy();
        expect(messagesRoot.querySelector('[data-message-id="a1"]')).toBeTruthy();
        expect(messagesRoot.textContent).toContain('assistant');
        expect(messagesRoot.textContent).toContain(longMessage);
        expect(messagesRoot.textContent).not.toContain('**assistant**');
        expect(messagesRoot.textContent).not.toContain('```');
        expect(messagesRoot.textContent).not.toContain('agent>');
        const messageItems = Array.from(messagesRoot.querySelectorAll('.message-line')) as HTMLElement[];
        // heading + syntax-highlighted code body; code blocks have no fence/rail rows.
        expect(messageItems.length).toEqual(3);
        expect(messagesRoot.textContent).not.toContain('╭─');
        expect(messagesRoot.textContent).not.toContain('│ ');
        expect(messageItems[0]?.getAttribute('class')).toContain('message-line');
        expect(messageItems[0]?.closest('.message-item-block')?.getAttribute('data-template-kind')).toBeTruthy();
        expect(messageItems[1]?.getAttribute('class')).toContain('message-line');
        expect(messagesRoot.querySelector('.message-markdown')?.getAttribute('class')).toContain('message-markdown');
        expect(root.querySelector('h1')).toBeFalsy();
        expect(ref.hostView.query(AgentConsoleStatusPanelComponent)).toBeTruthy();
        expect(ref.hostView.query(AgentConsoleWorkingPanelComponent)).toBeTruthy();
        expect(ref.hostView.query(AgentConsoleInputPanelComponent)).toBeTruthy();
        expect(ref.hostView.query(AgentConsoleSessionsPanelComponent)).toBeTruthy();
        expect(ref.hostView.query(AgentConsoleToolsPanelComponent)).toBeTruthy();
        expect(ref.hostView.query(AgentConsoleToolRunsPanelComponent)).toBeTruthy();
        expect(ref.hostView.query(AgentConsoleMessagesPanelComponent)).toBeTruthy();
        expect(ref.hostView.query(AgentConsoleActivityPanelComponent)).toBeTruthy();
        const childTags = Array.from(root.children).map((item: any) => item.tagName?.toLowerCase());
        const messagesIndex = childTags.indexOf('agent-console-messages-panel');
        expect(messagesIndex).toBeGreaterThan(-1);
        expect(root.querySelector('agent-console-input-panel')).toBeTruthy();
        expect(root.querySelector('agent-console-brand-panel')?.getAttribute('renderRegion')).toEqual('transcript');
        expect(root.querySelector('agent-console-messages-panel')?.getAttribute('renderRegion')).toEqual('transcript');
        if (selectPanel) {
            expect(root.querySelector('agent-console-select-panel')).toBeTruthy();
        }

        ref.instance.sessionState.setInput('hello|');
        await ref.render();
        const inputField = inputRoot.querySelector('.agent-input') as HTMLTextAreaElement | null;
        expect(inputField?.value || inputField?.getAttribute('value')).toBe('hello|');
    }

    @Test('meta chips keep badge separators out of the chip text')
    async metaChipsDoNotStartWithSeparator() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const inputPanel = ref.hostView.query(AgentConsoleInputPanelComponent) as ComponentRef<AgentConsoleInputPanelComponent>;
        const inputRoot = inputPanel.hostView.rootNodes[0] as any;

        ref.instance.sessionState.setPlanMode(true);
        ref.instance.sessionState.setVimMode(true);
        ref.instance.sessionState.setInputMode('normal');
        await settleDynamicMessages();

        const chipText = Array.from(inputRoot.querySelectorAll('.input-meta-item'))
            .map((item: any) => String(item.textContent || '').trim())
            .filter(Boolean);
        expect(chipText.some((text: string) => text.includes('plan') && text.includes('vim normal'))).toEqual(true);
        expect(chipText.some((text: string) => text.startsWith('·'))).toEqual(false);
        // Mode badges belong to the meta rail, never the terminal prompt
        // (`> · auto-approve` reads as if it were part of the typed line).
        expect(String(inputPanel.instance.inputPromptBase || '')).not.toContain('plan');

        ref.instance.sessionState.setPlanMode(false);
        ref.instance.sessionState.setVimMode(false);
    }

    @Test('clicking a loaded tool event opens the inspector with its raw payload')
    async toolEventInspector() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const state = ref.instance.sessionState;
        state.toolPayloadLoader = async (toolCallId: string) => `RAW ${toolCallId}`;
        state.setMessages([
            { id: 'u1', role: 'user', content: 'read a file', createdAt: 1 } as any,
            {
                id: 'e1', role: 'assistant', content: 'Read file · a.txt', createdAt: 2,
                metadata: {
                    uiKind: 'event', uiEventType: 'tool_completed', uiEventLabel: 'read_file',
                    status: 'success', timeline: { toolCallId: 'call-1' }
                }
            } as any,
            { id: 'a1', role: 'assistant', content: 'done', createdAt: 3 } as any
        ]);
        await settleDynamicMessages();

        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const messagesRoot = messagesPanel.hostView.rootNodes[0] as any;
        const row = messagesRoot.querySelector('.message-item-block[data-semantic-kind="tool"] .message-line') as HTMLElement;
        expect(row).toBeTruthy();
        row.click();
        await settleDynamicMessages();
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(state.timelineEventInspectorOpen).toEqual(true);
        const inspector = ref.hostView.rootNodes[0].querySelector('agent-console-timeline-event-detail-panel') as HTMLElement;
        expect(inspector?.textContent).toContain('RAW call-1');
    }

    @Test('typing does not leak into the composer while an approval owns the keys')
    async approvalBlocksComposerTyping() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const inputPanel = ref.hostView.query(AgentConsoleInputPanelComponent) as ComponentRef<AgentConsoleInputPanelComponent>;
        const state = ref.instance.sessionState;
        state.upsertPendingApproval({
            id: 'a1', toolName: 'write_file', sessionId: state.sessionId, reason: 'trust', summary: '',
            hasInput: true, inputSummary: '{}', createdAt: 1, timeoutMs: 30_000, expiresAt: Date.now() + 60_000
        } as any);
        state.setApprovalsFocused(true);
        await settleDynamicMessages();

        let prevented = false;
        await inputPanel.instance.onKeydown({
            key: 'w',
            preventDefault() { prevented = true; }
        } as any);
        expect(prevented).toEqual(true);
        expect(state.input).toEqual('');

        state.setPendingApprovals([]);
        state.setApprovalsFocused(false);
    }

    @Test('renders the approval diff preview in the browser DOM')
    async approvalDiffPreview() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const state = ref.instance.sessionState;
        state.upsertPendingApproval({
            id: 'approval-diff', toolName: 'edit_file', sessionId: state.sessionId,
            reason: 'Editing files requires approval.', summary: 'Editing files requires approval.',
            hasInput: true, inputSummary: '{"path":"notes.txt"}',
            diffPreview: ['--- a/notes.txt', '+++ b/notes.txt', '-before', '+after'].join('\n'),
            createdAt: 1, timeoutMs: 30_000, expiresAt: Date.now() + 60_000
        } as any);
        state.setApprovalsFocused(true);
        await settleDynamicMessages();

        const panel = ref.hostView.rootNodes[0].querySelector('agent-console-approvals-panel') as HTMLElement;
        const diffRows = panel?.querySelectorAll('.approval-diff-line');
        expect(diffRows?.length).toBeGreaterThan(0);
        expect(panel.textContent).toContain('notes.txt +1 −1');
        expect(panel.textContent).toContain('-before');
        expect(panel.textContent).toContain('+after');
        expect(panel.querySelector('.approval-diff-line .tone-diff-add')?.textContent).toContain('+after');

        state.setPendingApprovals([]);
        state.setApprovalsFocused(false);
    }

    @Test('does not duplicate message items after repeated message updates')
    async doesNotDuplicateMessageItems() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const messages = [
            { id: 'u1', role: 'user', content: 'hello', createdAt: 1 } as any,
            { id: 'a1', role: 'assistant', content: 'world', createdAt: 2 } as any
        ];

        ref.instance.sessionState.setMessages(messages);
        await settleDynamicMessages();

        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const messagesRoot = messagesPanel.hostView.rootNodes[0] as any;
        const renderedLines = Array.from(messagesRoot.querySelectorAll('.message-line'));
        expect(renderedLines.length).toEqual(2);

        ref.instance.sessionState.setMessages(messages.slice());
        await settleDynamicMessages();

        expect(messagesRoot.querySelectorAll('.message-line').length).toEqual(2);
        expect(messagesRoot.textContent).toContain('›');
        expect(messagesRoot.textContent).toContain('world');
        expect(messagesRoot.textContent).toContain('world');
    }

    @Test('input panel syncs textarea cursor after history navigation')
    async inputPanelSyncsTextareaCursorAfterHistoryNavigation() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const inputPanel = ref.hostView.query(AgentConsoleInputPanelComponent) as ComponentRef<AgentConsoleInputPanelComponent>;
        const inputRoot = inputPanel.hostView.rootNodes[0] as any;
        const inputField = inputRoot.querySelector('.agent-input') as HTMLTextAreaElement | null;

        ref.instance.sessionState.inputHistoryController.push('first command');
        ref.instance.sessionState.inputHistoryController.push('second command');
        ref.instance.sessionState.setInput('draft', 0);
        await settleDynamicMessages();

        let prevented = false;
        await inputPanel.instance.onKeydown({
            key: 'ArrowUp',
            target: inputField,
            preventDefault() {
                prevented = true;
            }
        } as any);

        expect(prevented).toEqual(true);
        expect(ref.instance.sessionState.input).toEqual('second command');
        expect(inputField?.value).toEqual('second command');
        expect(inputField?.selectionStart).toEqual('second command'.length);
        expect(inputField?.selectionEnd).toEqual('second command'.length);
    }

    @Test('input panel gives arrows to an open non-suggestion menu ahead of history')
    async inputPanelMenuWinsOverHistory() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const inputPanel = ref.hostView.query(AgentConsoleInputPanelComponent) as ComponentRef<AgentConsoleInputPanelComponent>;
        const inputField = inputPanel.hostView.rootNodes[0].querySelector('.agent-input') as HTMLTextAreaElement | null;
        ref.instance.sessionState.inputHistoryController.push('previous command');
        ref.instance.sessionState.setInput('draft', 0);
        ref.instance.sessionState.selectMenu = {
            title: 'Sessions',
            options: [
                { label: 'first', value: 'first' },
                { label: 'second', value: 'second' }
            ],
            selectedIndex: 1
        } as any;
        let prevented = false;
        await inputPanel.instance.onKeydown({ key: 'ArrowUp', code: 'ArrowUp', target: inputField, preventDefault() { prevented = true; } } as any);
        expect(prevented).toEqual(true);
        // The open menu owns the arrows: no history recall, selection moves.
        expect(ref.instance.sessionState.input).toEqual('draft');
        expect(ref.instance.sessionState.selectMenu?.selectedIndex).toEqual(0);
        // The composer keeps DOM focus while the menu is open, otherwise the
        // browser drops arrow keys on <body>.
        expect(inputPanel.instance.inputFocused).toEqual(true);
        // Printable keys do not leak into the draft behind a blocking menu.
        let typed = false;
        await inputPanel.instance.onKeydown({ key: 'x', code: 'KeyX', target: inputField, preventDefault() { typed = true; } } as any);
        expect(typed).toEqual(true);
        expect(ref.instance.sessionState.input).toEqual('draft');
    }

    @Test('a text dialog keeps composer focus, closes on Escape and swallows typing')
    async textDialogEscapeCloses() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const inputPanel = ref.hostView.query(AgentConsoleInputPanelComponent) as ComponentRef<AgentConsoleInputPanelComponent>;
        const inputField = inputPanel.hostView.rootNodes[0].querySelector('.agent-input') as HTMLTextAreaElement | null;
        ref.instance.sessionState.openTextOverlay('pairing', ['https://example.test/?pair=abc']);
        await settleDynamicMessages();
        expect(ref.instance.sessionState.textOverlay).toBeTruthy();
        // Without DOM focus the browser drops Escape on <body>.
        expect(inputPanel.instance.inputFocused).toEqual(true);
        let prevented = false;
        await inputPanel.instance.onKeydown({ key: 'Escape', code: 'Escape', target: inputField, preventDefault() { prevented = true; } } as any);
        expect(prevented).toEqual(true);
        expect(ref.instance.sessionState.textOverlay).toEqual(null);
        // Reopen: printable keys are modal-blocked, the draft stays untouched.
        ref.instance.sessionState.setInput('draft', 5);
        ref.instance.sessionState.openTextOverlay('pairing', ['line']);
        await settleDynamicMessages();
        let typed = false;
        await inputPanel.instance.onKeydown({ key: 'x', code: 'KeyX', target: inputField, preventDefault() { typed = true; } } as any);
        expect(typed).toEqual(true);
        expect(ref.instance.sessionState.input).toEqual('draft');
        // The visible close affordance is wired to the overlay action.
        const close = (ref.hostView.rootNodes[0] as any)
            .querySelector('agent-console-text-overlay-panel .dialog-close') as HTMLElement | null;
        expect(!!close).toEqual(true);
        close!.dispatchEvent(new (close!.ownerDocument.defaultView as any).MouseEvent('click', { bubbles: true }));
        await settleDynamicMessages();
        expect(ref.instance.sessionState.textOverlay).toEqual(null);
    }

    @Test('input panel leaves arrow keys to an open suggestion menu')
    async inputPanelLeavesArrowsToSuggestionMenu() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        const inputPanel = ref.hostView.query(AgentConsoleInputPanelComponent) as ComponentRef<AgentConsoleInputPanelComponent>;
        const inputField = inputPanel.hostView.rootNodes[0].querySelector('.agent-input') as HTMLTextAreaElement | null;
        ref.instance.sessionState.inputHistoryController.replace(['recent prompt', 'older prompt']);
        ref.instance.sessionState.setInput('draft', 5);

        await inputPanel.instance.onKeydown({ key: 'ArrowUp', target: inputField, preventDefault() {} } as any);
        expect(ref.instance.sessionState.input).toEqual('recent prompt');
        ref.instance.sessionState.selectMenu = {
            title: 'Suggestions',
            options: [
                { value: '@src/index.ts', label: 'src/index.ts' },
                { value: '@src/app.ts', label: 'src/app.ts' }
            ],
            selectedIndex: 0
        } as any;
        expect(ref.instance.sessionState.selectMenu?.title).toEqual('Suggestions');

        expect(ref.instance.sessionState.input).toEqual('recent prompt');
        let prevented = false;
        await inputPanel.instance.onKeydown({
            key: 'ArrowDown',
            target: inputField,
            preventDefault() { prevented = true; }
        } as any);
        expect(prevented).toEqual(true);
        expect(ref.instance.sessionState.input).toEqual('recent prompt');
        expect(ref.instance.sessionState.selectMenu?.selectedIndex).toEqual(1);
    }

    @Test('toggles panel summary and detail through html renderer')
    async togglesPanelSummaryAndDetailThroughHtmlRenderer() {
        const ctx = await Application.run(HtmlPanelTestComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [{
                provide: DOCUMENT,
                useFactory: () => {
                    const { JSDOM } = require('jsdom');
                    const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
                    return dom.window.document;
                }
            }]
        });
        try {
            const ref = ctx.runners.getRef(HtmlPanelTestComponent) as ComponentRef<HtmlPanelTestComponent>;
            await ref.render();
            await settleDynamicMessages();
            const root = ref.hostView.rootNodes[0] as any;
            const panel = ref.hostView.query(PanelComponent) as ComponentRef<PanelComponent>;

            const hidden = (selector: string): boolean[] => Array.from(root.querySelectorAll(selector) as unknown as HTMLElement[])
                .map(node => node.classList.contains('is-hidden'));
            expect(root.textContent).toContain('Preview');
            expect(root.textContent).toContain('line 1');
            expect(root.textContent).toContain('… 2 more lines');
            // `v-show` keeps text in the DOM and hides the body; assert visibility.
            expect(hidden('.panel-body').every(Boolean)).toBe(true);
            expect(hidden('.panel-summary').some(Boolean)).toBe(false);
            expect(root.textContent).toContain('点击展开');

            (root.querySelector('.panel-toggle') as HTMLElement | null)?.click();
            await settleDynamicMessages();

            expect(root.textContent).toContain('line 4');
            expect(hidden('.panel-body').every(Boolean)).toBe(false);
            expect(hidden('.panel-summary').every(Boolean)).toBe(true);
            expect(root.textContent).toContain('点击折叠');

            panel.instance.expandText = 'Show details';
            panel.instance.collapseText = 'Hide details';
            (root.querySelector('.panel-toggle') as HTMLElement | null)?.click();
            await settleDynamicMessages();

            expect(hidden('.panel-body').every(Boolean)).toBe(true);
            expect(hidden('.panel-summary').some(Boolean)).toBe(false);
            expect(panel.instance.toggleLabel).toBe('Show details');
        } finally {
            await ctx.close();
        }
    }

    @Test('updates projected panel v-for and v-if content through html renderer')
    async updatesProjectedPanelContentThroughHtmlRenderer() {
        const ctx = await Application.run(HtmlPanelTestComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [{
                provide: DOCUMENT,
                useFactory: () => {
                    const { JSDOM } = require('jsdom');
                    return new JSDOM('<!DOCTYPE html><html><body></body></html>').window.document;
                }
            }]
        });
        try {
            const ref = ctx.runners.getRef(HtmlPanelTestComponent) as ComponentRef<HtmlPanelTestComponent>;
            let root = ref.hostView.rootNodes[0] as HTMLElement;
            const bodyHidden = (): boolean[] => Array.from(root.querySelectorAll('.panel-body') as unknown as HTMLElement[])
                .map(node => node.classList.contains('is-hidden'));
            expect(root.textContent).toContain('line 1');
            expect(bodyHidden().every(Boolean)).toBe(true);

            ref.instance.summaryLines = ['Updated summary'];
            ref.instance.detailLines = ['Updated body', 'Second body line'];
            ref.instance.showFooter = false;
            await ref.render();
            await settleDynamicMessages();
            root = ref.hostView.rootNodes[0] as HTMLElement;

            expect(root.textContent).toContain('Updated summary');
            expect(root.textContent).not.toContain('line 1');
            expect(root.textContent).not.toContain('Footer');

            (root.querySelector('.panel-toggle') as HTMLElement | null)?.click();
            await settleDynamicMessages();

            expect(root.textContent).toContain('Updated body');
            expect(root.textContent).toContain('Second body line');
            expect(root.textContent).not.toContain('Updated summary');
            expect(root.textContent).not.toContain('Footer');
        } finally {
            await ctx.close();
        }
    }

    @Test('filters tool transcript rows from the main messages panel')
    async filtersToolTranscriptRowsFromMainMessagesPanel() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: '查看成都天气', createdAt: 1 } as any,
            { id: 'a1', role: 'assistant', content: '', createdAt: 2, metadata: { toolCalls: [{ id: 'tc1', name: 'weather' }] } } as any,
            { id: 't1', role: 'tool', content: '{"location":"Chengdu"}', createdAt: 3 } as any,
            { id: 'a2', role: 'assistant', content: '成都当前天气：晴', createdAt: 4 } as any
        ]);
        await settleDynamicMessages();

        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const messagesRoot = messagesPanel.hostView.rootNodes[0] as any;
        const renderedLines = Array.from(messagesRoot.querySelectorAll('.message-line'));

        expect(renderedLines.length).toEqual(2);
        expect(messagesRoot.textContent).toContain('查看成都天气');
        expect(messagesRoot.textContent).toContain('成都当前天气：晴');
        expect(messagesRoot.textContent).not.toContain('{"location":"Chengdu"}');
    }

    @Test('clicking a collapsed reasoning row expands it inline')
    async clickingCollapsedMessagePreviewTogglesMessageDetail() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setMessages([{
            id: 'a1',
            role: 'assistant',
            content: Array.from({ length: 12 }, (_, index) => `line ${index + 1}`).join('\n'),
            createdAt: 1,
            metadata: { uiKind: 'event', uiEventType: 'reasoning', status: 'running' }
        } as any]);
        await ref.render();
        await settleDynamicMessages();
        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        const messagesRoot = messagesPanel.hostView.rootNodes[0] as HTMLElement;

        const collapsedLine = messagesRoot.querySelector('.message-line') as HTMLElement;
        expect(messagesRoot.textContent).not.toContain('line 12');
        collapsedLine.click();
        await settleDynamicMessages();
        expect(ref.instance.sessionState.isMessageExpanded('a1')).toEqual(true);
        const expandedRoot = messagesPanel.hostView.rootNodes[0] as HTMLElement;
        expect(expandedRoot.textContent).toContain('line 12');
        expect(ref.instance.sessionState.inputFocused).toEqual(true);

        const expandedLine = expandedRoot.querySelector('.message-line') as HTMLElement;
        expandedLine.click();
        await settleDynamicMessages();
        expect(ref.instance.sessionState.isMessageExpanded('a1')).toEqual(false);
        const collapsedRoot = messagesPanel.hostView.rootNodes[0] as HTMLElement;
        expect(collapsedRoot.textContent).not.toContain('line 12');
        expect(ref.instance.sessionState.inputFocused).toEqual(true);
    }

    @Test('default message types stay expanded in the full viewport transcript')
    async defaultMessageTypesStayExpandedInDynamicWindow() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        ref.instance.sessionState.setConsoleOptions({ messagesVisibleItems: 4, messageLayout: 'viewport' });
        ref.instance.sessionState.setMessages([
            { id: 'u1', role: 'user', content: '设计一个在线考试系统', createdAt: 1 },
            { id: 'a1', role: 'assistant', content: 'middle marker', createdAt: 2 },
            ...Array.from({ length: 8 }, (_, index) => ({
                id: `tail-${index}`,
                role: 'assistant',
                content: `tail ${index}`,
                createdAt: index + 3
            })),
            { id: 's1', role: 'system', content: Array.from({ length: 40 }, (_, index) => `line ${index + 1}`).join('\n'), createdAt: 20 }
        ] as any);
        await ref.render();
        await settleDynamicMessages();
        const messagesPanel = ref.hostView.query(AgentConsoleMessagesPanelComponent) as ComponentRef<AgentConsoleMessagesPanelComponent>;
        expect(messagesPanel.instance.visibleMessages.some(line => line.content === 'middle marker')).toEqual(true);
        expect(messagesPanel.instance.renderedLines.some(line => line.messageId === 's1' && line.content === 'line 40')).toEqual(true);
        expect(messagesPanel.instance.renderedLines.some(line => line.messageId === 's1' && line.previewCollapsed)).toEqual(false);
    }

    @AfterEach()
    async clean() {
        await this.ctx?.close();
        if (global.gc) global.gc();
    }

    @Test('settings center renders through the HTML console renderer')
    async rendersSettingsCenter() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        await (ref.instance as any).handleCommand('/settings');
        await settleDynamicMessages();
        const panel = ref.hostView.query(AgentConsoleSettingsCenterPanelComponent) as ComponentRef<AgentConsoleSettingsCenterPanelComponent>;
        const text = String(panel.hostView.rootNodes[0]?.textContent || '');
        expect(text).toContain('Settings');
        expect(text).toContain('Steer mode');
        expect(text).toContain('workspace');
        expect(text).toContain('General');
    }
}
