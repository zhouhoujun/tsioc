import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { JSDOM } from 'jsdom';
import { Application } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { InMemoryCommandExecutionControl } from '@tsdi/agent';
import { AgentConsoleSessionState } from '../src';
import { AgentWebConsoleChromeComponent } from '../web-console/chrome';

interface ShownNotification {
    title: string;
    body?: string;
    tag?: string;
}

function fakeNotification(permission: string, shown: ShownNotification[]) {
    return class FakeNotification {
        static permission = permission;
        static requestPermission = async () => permission;
        constructor(title: string, options?: { body?: string; tag?: string }) {
            shown.push({ title, body: options?.body, tag: options?.tag });
        }
        close(): void {
            // no-op
        }
    };
}

function documentWithVisibility(visibility: 'visible' | 'hidden'): Document {
    const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost:3100/' });
    const doc = dom.window.document;
    Object.defineProperty(doc, 'visibilityState', { value: visibility, configurable: true });
    return doc;
}

async function flush(): Promise<void> {
    for (let index = 0; index < 8; index++) {
        await Promise.resolve();
    }
}

@Component({
    selector: 'web-attention-test-host',
    imports: [AgentWebConsoleChromeComponent],
    template: `<agent-web-console-chrome :document="document" :state="state" :notification="notification"></agent-web-console-chrome>`
})
class AttentionHost {
    document!: Document;
    state!: AgentConsoleSessionState;
    notification: any;
    get attentionSnapshot(): string {
        const state = this.state as any;
        return JSON.stringify([
            Number(state?.pendingApprovals?.length || 0),
            Number(state?.pendingQuestionQueue?.length || 0),
            String(state?.status || '')
        ]);
    }
}

async function mountAttention(doc: Document, notification: any) {
    const raw = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
    raw.configure({ sessionId: 'session-a' });
    raw.title = 'Alpha';
    const ctx = await Application.run(ComponentsModule, {
        deps: [HtmlTemplateModule],
        providers: [{ provide: DOCUMENT, useValue: doc }]
    });
    const ref = ctx.get(ComponentFactory).create(AttentionHost, { injector: ctx }) as ComponentRef<AttentionHost>;
    const host = ref.instance as any;
    host.document = doc;
    host.state = raw;
    host.notification = notification;
    await ref.render();
    return {
        ctx,
        host,
        proxy: host.state,
        async dispose() {
            (ref as any).destroy?.();
            await ctx.close();
        }
    };
}

@Suite('web attention notifications')
export class WebAttentionNotificationsTest {
    @Test('notifies approvals, questions and turn completion while the page is hidden')
    async notifiesHiddenEvents() {
        const doc = documentWithVisibility('hidden');
        const shown: ShownNotification[] = [];
        const fixture = await mountAttention(doc, fakeNotification('granted', shown));
        try {
            const proxy = fixture.proxy;
            proxy.setStatus('running');
            await flush();
            proxy.setPendingApprovals([{ id: 'approval-1', toolName: 'terminal' } as any]);
            await flush();
            expect(shown.length).toEqual(1);
            expect(shown[0].body).toContain('terminal');
            expect(shown[0].tag).toEqual('tsdi-approval');

            proxy.setPendingQuestion({ questionId: 'q1', question: 'Proceed?' } as any);
            await flush();
            expect(shown.length).toEqual(2);
            expect(shown[1].body).toContain('Proceed?');

            proxy.setStatus('idle');
            await flush();
            expect(shown.length).toEqual(3);
            expect(shown[2].body).toContain('Alpha');
            expect(shown[2].tag).toEqual('tsdi-turn');
        } finally {
            await fixture.dispose();
        }
    }

    @Test('stays silent while the page is visible')
    async silentWhenVisible() {
        const doc = documentWithVisibility('visible');
        const shown: ShownNotification[] = [];
        const fixture = await mountAttention(doc, fakeNotification('granted', shown));
        try {
            fixture.proxy.setPendingApprovals([{ id: 'a', toolName: 'bash' } as any]);
            await flush();
            expect(shown).toEqual([]);
        } finally {
            await fixture.dispose();
        }
    }

    @Test('does nothing without notification permission')
    async silentWithoutPermission() {
        const doc = documentWithVisibility('hidden');
        const shown: ShownNotification[] = [];
        const fixture = await mountAttention(doc, fakeNotification('denied', shown));
        try {
            fixture.proxy.setPendingApprovals([{ id: 'a', toolName: 'bash' } as any]);
            await flush();
            expect(shown).toEqual([]);
        } finally {
            await fixture.dispose();
        }
    }
}
