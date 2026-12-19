import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { JSDOM } from 'jsdom';
import { DomTranscriptFollower } from '../src/scroll-follow';

function stubMetrics(element: HTMLElement, scrollHeight: number, clientHeight: number): void {
    Object.defineProperty(element, 'scrollHeight', { value: scrollHeight, configurable: true });
    Object.defineProperty(element, 'clientHeight', { value: clientHeight, configurable: true });
}

@Suite('dom transcript follower')
export class DomTranscriptFollowerTest {
    @Test('counts new content while scrolled away and clears on jump to bottom')
    indicator() {
        const dom = new JSDOM('<!DOCTYPE html><body><div id="t"></div><button id="i"></button></body>');
        const transcript = dom.window.document.getElementById('t') as HTMLElement;
        const indicator = dom.window.document.getElementById('i') as HTMLElement;
        stubMetrics(transcript, 1000, 100);

        const follower = new DomTranscriptFollower(transcript, indicator);
        follower.attach();
        expect(follower.following).toEqual(true);
        expect(indicator.style.display).toEqual('none');

        follower.wheel(-200);
        expect(follower.following).toEqual(false);
        // A manual scroll-up alone must expose a way back to the bottom.
        expect(indicator.style.display).not.toEqual('none');
        expect(indicator.querySelector('.tsdi-icon')?.getAttribute('data-icon')).toEqual('arrow-down');
        expect(indicator.getAttribute('data-label')).toEqual('jump to bottom');

        // Content grows while scrolled away: count rises and the indicator shows.
        stubMetrics(transcript, 1200, 100);
        follower.onContentGrew();
        expect(follower.newItemCount).toEqual(1);
        expect(indicator.style.display).not.toEqual('none');
        expect(indicator.getAttribute('data-label')).toContain('1 new messages');

        follower.onContentGrew();
        expect(follower.newItemCount).toEqual(2);
        expect(indicator.getAttribute('data-label')).toContain('2 new messages');

        follower.resumeFollow();
        expect(follower.following).toEqual(true);
        expect(follower.newItemCount).toEqual(0);
        expect(indicator.style.display).toEqual('none');
    }

    @Test('page keys scroll about one viewport of history')
    pageScrollsViewport() {
        const dom = new JSDOM('<!DOCTYPE html><body><div id="t"></div><button id="i"></button></body>');
        const transcript = dom.window.document.getElementById('t') as HTMLElement;
        stubMetrics(transcript, 1000, 100);
        const follower = new DomTranscriptFollower(transcript, dom.window.document.getElementById('i') as HTMLElement);
        follower.attach();
        expect(follower.following).toEqual(true);
        expect(follower.page(-1)).toEqual(true);
        expect(transcript.scrollTop).toEqual(810);
        expect(follower.following).toEqual(false);
        expect(follower.page(1)).toEqual(true);
        expect(transcript.scrollTop).toEqual(900);
        expect(follower.following).toEqual(true);
    }

    @Test('requests an older page at the top and preserves the scroll row on prepend')
    paginationTopAndPrepend() {
        const dom = new JSDOM('<!DOCTYPE html><body><div id="t"></div><button id="i"></button></body>');
        const transcript = dom.window.document.getElementById('t') as HTMLElement;
        const indicator = dom.window.document.getElementById('i') as HTMLElement;
        stubMetrics(transcript, 1000, 100);
        let topRequests = 0;
        const follower = new DomTranscriptFollower(transcript, indicator, {
            onReachTop: () => { topRequests += 1; }
        });
        follower.attach();
        expect(topRequests).toEqual(0);

        // Scroll to the top: one request for the previous page.
        transcript.scrollTop = 0;
        transcript.dispatchEvent(new dom.window.Event('scroll'));
        expect(topRequests).toEqual(1);

        // Reading lower: a prepend must keep the same row under the viewport.
        transcript.scrollTop = 700;
        follower.sync();
        const before = transcript.scrollTop;
        stubMetrics(transcript, 1200, 100);
        follower.notifyPrepend();
        follower.onContentGrew();
        expect(transcript.scrollTop).toEqual(before + 200);
        follower.detach();
    }

    @Test('reports external scroll follow-state changes to the host')
    followStateChange() {
        const dom = new JSDOM('<!DOCTYPE html><body><div id="t"></div><button id="i"></button></body>');
        const transcript = dom.window.document.getElementById('t') as HTMLElement;
        stubMetrics(transcript, 1000, 100);
        const states: boolean[] = [];
        const follower = new DomTranscriptFollower(transcript, dom.window.document.getElementById('i') as HTMLElement, {
            onScrollStateChange: following => states.push(following)
        });
        follower.attach();

        // A native scroll (scrollbar drag / touch / wheel) must reach the host.
        transcript.scrollTop = 0;
        transcript.dispatchEvent(new dom.window.Event('scroll'));
        expect(states).toEqual([false]);

        transcript.scrollTop = 900;
        transcript.dispatchEvent(new dom.window.Event('scroll'));
        expect(states).toEqual([false, true]);

        // Repeated scrolls at the same follow state do not spam the host.
        transcript.dispatchEvent(new dom.window.Event('scroll'));
        expect(states).toEqual([false, true]);
        follower.detach();
    }

    @Test('keeps the reading row steady when a window shift changes rows above it')
    windowShiftAnchor() {
        const dom = new JSDOM('<!DOCTYPE html><body><div id="t"></div><button id="i"></button></body>');
        const doc = dom.window.document;
        const transcript = doc.getElementById('t') as HTMLElement;
        const first = doc.createElement('div');
        first.setAttribute('data-message-id', 'a');
        const second = doc.createElement('div');
        second.setAttribute('data-message-id', 'b');
        transcript.append(first, second);
        stubMetrics(transcript, 1000, 100);

        let firstTop = -10;
        let secondTop = 90;
        const rect = (top: number, height: number) => ({
            top, bottom: top + height, height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON() { return this; }
        }) as DOMRect;
        (transcript as any).getBoundingClientRect = () => rect(0, 100);
        (first as any).getBoundingClientRect = () => rect(firstTop, 100);
        (second as any).getBoundingClientRect = () => rect(secondTop, 100);

        const follower = new DomTranscriptFollower(transcript, doc.getElementById('i') as HTMLElement);
        follower.attach();
        transcript.scrollTop = 300;
        follower.sync();

        // The host repaints the window: two rows are inserted above the row the
        // reader is looking at, so the reading offset must survive unchanged.
        follower.anchorReadingPosition();
        expect(follower.anchorPending).toEqual(true);
        firstTop += 220;
        secondTop += 220;
        stubMetrics(transcript, 1220, 100);
        follower.onContentGrew();

        expect(follower.anchorPending).toEqual(false);
        expect(transcript.scrollTop).toEqual(520);
        follower.detach();
    }

    @Test('keeps the anchor through the shrink phase of a window repaint')
    windowShiftShrinkThenGrow() {
        const dom = new JSDOM('<!DOCTYPE html><body><div id="t"></div><button id="i"></button></body>');
        const doc = dom.window.document;
        const transcript = doc.getElementById('t') as HTMLElement;
        const row = doc.createElement('div');
        row.setAttribute('data-message-id', 'a');
        transcript.append(row);
        stubMetrics(transcript, 1000, 100);

        let top = 40;
        const rect = (value: number, height: number) => ({
            top: value, bottom: value + height, height, left: 0, right: 0, width: 0, x: 0, y: value, toJSON() { return this; }
        }) as DOMRect;
        (transcript as any).getBoundingClientRect = () => rect(0, 100);
        (row as any).getBoundingClientRect = () => rect(top, 60);

        const follower = new DomTranscriptFollower(transcript, doc.getElementById('i') as HTMLElement);
        follower.attach();
        transcript.scrollTop = 200;
        follower.sync();

        follower.anchorReadingPosition();
        // The repaint first drops the rows below the window (height shrinks):
        // the anchor must survive this intermediate mutation.
        stubMetrics(transcript, 400, 100);
        follower.onContentGrew();
        expect(follower.anchorPending).toEqual(true);

        top = 260;
        stubMetrics(transcript, 1400, 100);
        follower.onContentGrew();
        expect(follower.anchorPending).toEqual(false);
        expect(transcript.scrollTop).toEqual(420);
        follower.detach();
    }

    @Test('scrolling back to the bottom resumes following')
    scrollToBottomResumes() {
        const dom = new JSDOM('<!DOCTYPE html><body><div id="t"></div><button id="i"></button></body>');
        const transcript = dom.window.document.getElementById('t') as HTMLElement;
        const indicator = dom.window.document.getElementById('i') as HTMLElement;
        stubMetrics(transcript, 1000, 100);

        const follower = new DomTranscriptFollower(transcript, indicator);
        follower.attach();
        follower.wheel(-300);
        expect(follower.following).toEqual(false);

        // User scrolls to the bottom (simulated): sync sees the bottom and resumes.
        transcript.scrollTop = 900;
        follower.sync();
        expect(follower.following).toEqual(true);
        follower.detach();
    }
}
