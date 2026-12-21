import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { Component } from '@tsdi/components';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { AgentConsoleGoalPillComponent } from '../src/AgentConsoleGoalPill';
import { runGoalCommand } from '../src/AgentConsolePolicyCommands';

const DOM_GLOBAL_KEYS = [
    'window', 'document', 'navigator', 'MutationObserver', 'getComputedStyle',
    'HTMLElement', 'Element', 'Node', 'Text', 'Event', 'MouseEvent'
];

function installDomGlobals(dom: any): () => void {
    const saved: Array<[string, PropertyDescriptor | undefined]> = [];
    for (const key of DOM_GLOBAL_KEYS) {
        const value = key === 'window' ? dom.window : dom.window[key];
        if (value === undefined) continue;
        saved.push([key, Object.getOwnPropertyDescriptor(globalThis, key)]);
        try {
            Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
        } catch {
            (globalThis as any)[key] = value;
        }
    }
    return () => {
        for (const [key, descriptor] of saved) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else delete (globalThis as any)[key];
        }
    };
}

function sampleState(calls: string[]): any {
    return {
        webHost: true,
        goalSummary: {
            id: 'goal-1',
            title: 'Release',
            objective: 'Ship version 1',
            successCriteria: ['tests pass'],
            status: 'active'
        },
        goalAction: async (action: string) => { calls.push(action); }
    };
}

@Component({
    selector: 'goal-pill-test-host',
    imports: [AgentConsoleGoalPillComponent],
    template: `<agent-console-goal-pill :state="state"></agent-console-goal-pill>`
})
class GoalPillTestHost {
    calls: string[] = [];
    state = sampleState(this.calls);
}

@Suite('web goal pill')
export class WebGoalPillTest {
    @Test('renders active, paused and completed goal states and dispatches web actions')
    async rendersPillAndPopover() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
        const restore = installDomGlobals(dom);
        const ctx = await Application.run(GoalPillTestHost, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [{ provide: DOCUMENT, useValue: dom.window.document }]
        });
        try {
            const ref = ctx.runners.getRef(GoalPillTestHost) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            dom.window.document.body.appendChild(root);
            const settle = async (): Promise<void> => {
                for (let index = 0; index < 60; index += 1) await Promise.resolve();
                await new Promise(resolve => setTimeout(resolve, 0));
                for (let index = 0; index < 30; index += 1) await Promise.resolve();
            };
            await settle();
            const host = ref.instance as GoalPillTestHost;
            const pillRoot = () => root.querySelector('.input-goal') as HTMLElement | null;
            const pillButton = () => root.querySelector('.input-goal-pill') as HTMLElement | null;
            expect(!!pillRoot()).toEqual(true);
            expect(pillRoot()?.getAttribute('data-goal-status')).toEqual('active');
            expect(pillButton()?.textContent).toContain('Following goal');
            expect(root.querySelector('.input-goal-popover')).toEqual(null);

            pillButton()!.click();
            await settle();
            const popover = root.querySelector('.input-goal-popover') as HTMLElement;
            expect(!!popover).toEqual(true);
            expect(popover.textContent).toContain('Ship version 1');
            expect(popover.textContent).toContain('Active');
            const activeActions = Array.from(popover.querySelectorAll('.input-goal-action')) as HTMLElement[];
            expect(activeActions.length).toEqual(2);
            expect(activeActions[0].textContent).toEqual('Pause');
            expect(activeActions[1].textContent).toEqual('Clear');
            activeActions[0].click();
            await settle();
            expect(host.calls).toEqual(['pause']);
            expect(root.querySelector('.input-goal-popover')).toEqual(null);

            host.state.goalSummary = { ...host.state.goalSummary, status: 'paused' };
            await settle();
            expect(pillRoot()?.getAttribute('data-goal-status')).toEqual('paused');
            expect(pillButton()?.textContent).toContain('Goal paused');
            pillButton()!.click();
            await settle();
            const pausedActions = Array.from(root.querySelectorAll('.input-goal-popover .input-goal-action')) as HTMLElement[];
            expect(pausedActions.map(item => item.textContent)).toEqual(['Resume', 'Clear']);
            pausedActions[0].click();
            await settle();
            expect(host.calls).toEqual(['pause', 'resume']);

            host.state.goalSummary = { ...host.state.goalSummary, status: 'completed' };
            await settle();
            expect(pillButton()?.textContent).toContain('Goal reached');
            pillButton()!.click();
            await settle();
            const completedActions = Array.from(root.querySelectorAll('.input-goal-popover .input-goal-action')) as HTMLElement[];
            expect(completedActions.map(item => item.textContent)).toEqual(['Dismiss']);
            expect(root.querySelector('.input-goal-popover')?.textContent).toContain('Finished');
            completedActions[0].click();
            await settle();
            expect(host.calls).toEqual(['pause', 'resume', 'clear']);

            host.state.webHost = false;
            await settle();
            expect(pillRoot()).toEqual(null);
        } finally {
            await ctx.close();
            restore();
            dom.window.close();
        }
    }

    @Test('goal commands pause, resume and clear the session goal summary through app RPC')
    async goalCommandSyncsSummary() {
        let current: any = { id: 'g1', title: 'Release', objective: 'Ship it', successCriteria: ['tests pass'], status: 'active' };
        const calls: Array<{ method: string; params: any }> = [];
        const notices: string[] = [];
        const appRpc = {
            request: async (method: string, params: any) => {
                calls.push({ method, params });
                if (method === 'goal.pause') { current = { ...current, status: 'paused' }; return current; }
                if (method === 'goal.resume') { current = { ...current, status: 'active' }; return current; }
                if (method === 'goal.clear') { const goalId = current?.id; current = null; return { cleared: !!goalId, goalId }; }
                if (method === 'goal.get') { return current; }
                return current;
            }
        };
        const state: any = {
            sessionId: 's1',
            goalSummary: null,
            setGoalSummary(goal: any) { this.goalSummary = goal; }
        };
        const host: any = {
            state,
            appRpc,
            runtime: {},
            translator: null,
            notify(message: string) { notices.push(message); },
            rpcRequestContext: () => ({})
        };
        await runGoalCommand(host, 'pause');
        expect(calls.some(call => call.method === 'goal.pause')).toEqual(true);
        expect(state.goalSummary?.status).toEqual('paused');
        await runGoalCommand(host, 'resume');
        expect(calls.some(call => call.method === 'goal.resume')).toEqual(true);
        expect(state.goalSummary?.status).toEqual('active');
        await runGoalCommand(host, 'clear');
        expect(calls.some(call => call.method === 'goal.clear')).toEqual(true);
        expect(state.goalSummary).toEqual(null);
        expect(notices.some(message => message.includes('g1'))).toEqual(true);
    }

    @Test('goal commands pause, resume and clear through the local runtime')
    async goalCommandLocalRuntime() {
        let current: any = { id: 'g1', title: 'Release', objective: 'Ship it', successCriteria: ['tests pass'], status: 'active' };
        const calls: string[] = [];
        const runtime = {
            getSessionGoal: async () => current,
            getGoal: async () => current,
            updateGoal: async (id: string, patch: any) => {
                calls.push('update:' + id + ':' + patch.status);
                current = { ...current, ...patch };
                return current;
            },
            linkSessionGoal: async (_sessionId: string, goalId?: string) => {
                calls.push('link:' + String(goalId));
                if (!goalId) current = undefined;
            }
        };
        const state: any = {
            sessionId: 's-local',
            goalSummary: null,
            setGoalSummary(goal: any) { this.goalSummary = goal; }
        };
        const host: any = { state, runtime, translator: null, notify() {}, rpcRequestContext: () => ({}) };
        await runGoalCommand(host, 'pause');
        expect(state.goalSummary?.status).toEqual('paused');
        await runGoalCommand(host, 'resume');
        expect(state.goalSummary?.status).toEqual('active');
        await runGoalCommand(host, 'clear');
        expect(state.goalSummary).toEqual(null);
        expect(calls).toEqual(['update:g1:paused', 'update:g1:active', 'link:undefined']);
    }
}
