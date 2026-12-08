/**
 * Browser transcript history: the DOM scroll position must feed the shared
 * follow state. Without it the console stays tail-windowed while the reader
 * scrolls up, so older messages are never mounted (the page can even load
 * them without making them visible).
 */
import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { JSDOM } from 'jsdom';
import { AgentConsoleSessionState } from '../src';
import { mountAgentWebConsole } from '../web-console';
import { FakeAgentGateway } from '../harness/FakeAgentGateway';

async function waitUntil(predicate: () => boolean, timeoutMs = 8000, intervalMs = 25): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        if (predicate()) {
            return;
        }
        if (Date.now() >= deadline) {
            throw new Error(`waitUntil timed out after ${timeoutMs}ms`);
        }
        await new Promise(resolve => setTimeout(resolve, intervalMs));
    }
}

function messages(count: number): any[] {
    return Array.from({ length: count }, (_value, index) => ({
        id: `m${index}`,
        role: index % 2 === 0 ? 'user' : 'assistant',
        content: `history message ${index} tail-marker`,
        createdAt: index + 1
    }));
}

function stubScrollMetrics(element: HTMLElement, scrollHeight: number, clientHeight: number): void {
    Object.defineProperty(element, 'scrollHeight', { value: scrollHeight, configurable: true });
    Object.defineProperty(element, 'clientHeight', { value: clientHeight, configurable: true });
}

@Suite('web console transcript history')
export class WebTranscriptHistoryTest {
    dom!: JSDOM;

    @Before()
    setUpDom() {
        this.dom = new JSDOM('<!DOCTYPE html><html><body><div id="agent-console"></div></body></html>', {
            runScripts: 'dangerously',
            resources: 'usable',
            url: 'http://localhost:3100/'
        });
        (this.dom.window as unknown as { process: unknown }).process = {
            env: {},
            cwd: () => '/',
            platform: 'browser',
            version: '',
            versions: {},
            nextTick: (fn: () => void) => setTimeout(fn, 0),
            on: () => undefined,
            argv: []
        };
        (globalThis as unknown as { document: Document }).document = this.dom.window.document;
    }

    @After()
    tearDownDom() {
        delete (globalThis as unknown as { document?: Document }).document;
        this.dom.window.document.body.innerHTML = '';
        this.dom.window.close();
        if (global.gc) global.gc();
    }

    @Test('scrolling up leaves the tail window and mounts the older transcript')
    async scrollUpExpandsHistory() {
        const gateway = new FakeAgentGateway({ sessionId: 'session-history' });
        const state = new AgentConsoleSessionState();
        const mounted = await mountAgentWebConsole({
            baseUrl: gateway.clientBaseUrl,
            sessionId: 'session-history',
            fetchImpl: gateway.createFetchImpl(),
            mount: this.dom.window.document.getElementById('agent-console') as HTMLElement,
            state,
            pwa: false,
            workspace: ''
        });
        try {
            // Mutate the reactive proxy, not the raw instance: raw writes bypass
            // the set trap and would never re-render the bindings.
            mounted.state.setMessages(messages(45));
            const panel = () => this.dom.window.document.querySelector('#agent-console .console-messages-panel') as HTMLElement | null;
            await waitUntil(() => (panel()?.querySelectorAll('.message-row').length || 0) === 40);
            const transcript = panel()!;
            stubScrollMetrics(transcript, 3000, 300);

            // Scroll to the top of the mounted tail. JSDOM has no layout, so the
            // metrics are stubbed; everything below uses the real scroll wiring.
            transcript.scrollTop = 0;
            transcript.dispatchEvent(new this.dom.window.Event('scroll'));

            await waitUntil(() => (panel()?.querySelectorAll('.message-row').length || 0) === 45);
            expect(mounted.state.transcriptFollowing).toEqual(false);
            // Older rows are mounted, not just counted: the tail-40 window would
            // start at message 5.
            await waitUntil(() => (panel()?.textContent || '').includes('history message 1 tail-marker'));

            // Back at the bottom the console resumes following and re-windows.
            transcript.scrollTop = 2700;
            transcript.dispatchEvent(new this.dom.window.Event('scroll'));
            await waitUntil(() => (panel()?.querySelectorAll('.message-row').length || 0) === 40);
            expect(mounted.state.transcriptFollowing).toEqual(true);
            expect(panel()!.textContent || '').not.toContain('history message 1 tail-marker');
        } finally {
            await mounted.dispose();
            gateway.dispose();
        }
    }

    @Test('a long transcript mounts a bounded window and reaches the oldest message')
    async longWindowReachesOldest() {
        const gateway = new FakeAgentGateway({ sessionId: 'session-window' });
        const state = new AgentConsoleSessionState();
        const mounted = await mountAgentWebConsole({
            baseUrl: gateway.clientBaseUrl,
            sessionId: 'session-window',
            fetchImpl: gateway.createFetchImpl(),
            mount: this.dom.window.document.getElementById('agent-console') as HTMLElement,
            state,
            pwa: false,
            workspace: ''
        });
        const panel = () => this.dom.window.document.querySelector('#agent-console .console-messages-panel') as HTMLElement | null;
        const rows = () => panel()?.querySelectorAll('.message-row').length || 0;
        const hasOldest = () => (panel()?.textContent || '').includes('history message 0 tail-marker');
        try {
            mounted.state.setMessages(messages(200));
            await waitUntil(() => rows() === 40);
            const transcript = panel()!;
            stubScrollMetrics(transcript, 4000, 400);

            // Leaving follow mounts the web window (80 messages), not the whole
            // 200-message transcript.
            transcript.scrollTop = 100;
            transcript.dispatchEvent(new this.dom.window.Event('scroll'));
            await waitUntil(() => rows() === 80);
            expect(mounted.state.transcriptFollowing).toEqual(false);

            // Every wheel at the window top shifts the window up; the mounted
            // row count stays bounded while older messages become reachable.
            for (let attempt = 0; attempt < 20 && !hasOldest(); attempt += 1) {
                transcript.dispatchEvent(new this.dom.window.WheelEvent('wheel', {
                    deltaY: -2400, bubbles: true, cancelable: true
                }));
                await new Promise(resolve => setTimeout(resolve, 40));
            }
            expect(hasOldest()).toEqual(true);
            expect(rows()).toBeLessThanOrEqual(100);

            // Scrolling back down extends the window until it includes the tail.
            for (let attempt = 0; attempt < 40 && mounted.state.transcriptFollowing !== true; attempt += 1) {
                transcript.dispatchEvent(new this.dom.window.WheelEvent('wheel', {
                    deltaY: 2400, bubbles: true, cancelable: true
                }));
                await new Promise(resolve => setTimeout(resolve, 40));
            }
            expect(mounted.state.transcriptFollowing).toEqual(true);
            await waitUntil(() => rows() === 40);
            expect(panel()!.textContent || '').toContain('history message 199 tail-marker');
        } finally {
            await mounted.dispose();
            gateway.dispose();
        }
    }
}
