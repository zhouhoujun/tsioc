import { chromium } from 'playwright';
import { performance } from 'node:perf_hooks';

const baseUrl = process.env.TSDI_WEB_URL;
const workspace = process.env.LONG_SESSION_WORKSPACE;
if (!baseUrl || !workspace) throw new Error('Run through smoke:long-session');

function summarize(samples) {
    const sorted = [...samples].sort((left, right) => left - right);
    const percentile = fraction => Math.round(sorted[Math.ceil(sorted.length * fraction) - 1] * 10) / 10;
    return { samples: sorted.length, p50Ms: percentile(0.5), p95Ms: percentile(0.95), maxMs: percentile(1) };
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const messageCount = Number(process.env.LONG_SESSION_MESSAGES) || 240;
const lastTurn = Math.ceil(messageCount / 2);
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const cdp = await page.context().newCDPSession(page);
    const project = Buffer.from(`workspace:${workspace}`).toString('base64url');
    const start = performance.now();
    await page.goto(`${baseUrl}/server/${project}/session/long-session-bench`, { waitUntil: 'domcontentloaded' });
    const transcript = page.locator('.console-messages-panel');
    await transcript.getByText(`Long session answer ${lastTurn}`, { exact: true }).first().waitFor({ timeout: 60_000 });
    const openMs = Math.round(performance.now() - start);
    const initial = await transcript.evaluate(node => ({ rows: node.querySelectorAll('.message-row').length, top: node.scrollTop }));
    const initialHeap = (await cdp.send('Runtime.getHeapUsage')).usedSize;
    await transcript.hover();
    await page.evaluate(() => {
        const transcript = document.querySelector('.console-messages-panel');
        window.longSessionSample = { frames: [], scrollEvents: 0, longTasks: [], started: performance.now() };
        const sample = window.longSessionSample;
        const onScroll = () => sample.scrollEvents++;
        transcript.addEventListener('scroll', onScroll);
        let longTaskObserver = null;
        try {
            longTaskObserver = new PerformanceObserver(list => {
                for (const entry of list.getEntries()) {
                    sample.longTasks.push({ atMs: Math.round(entry.startTime - sample.started), durationMs: Math.round(entry.duration) });
                }
            });
            longTaskObserver.observe({ type: 'longtask', buffered: false });
        } catch (error) {
            longTaskObserver = null;
        }
        let previous;
        let frame;
        const record = now => {
            if (previous !== undefined) sample.frames.push(now - previous);
            previous = now;
            frame = requestAnimationFrame(record);
        };
        frame = requestAnimationFrame(record);
        sample.stop = () => {
            cancelAnimationFrame(frame);
            transcript.removeEventListener('scroll', onScroll);
            longTaskObserver?.disconnect();
            return { frames: sample.frames, scrollEvents: sample.scrollEvents, longTasks: sample.longTasks, top: transcript.scrollTop };
        };
    });
    for (let index = 0; index < 24; index++) {
        await page.mouse.wheel(0, -480);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    }
    const sample = await page.evaluate(() => window.longSessionSample.stop());
    if (!sample.scrollEvents || !sample.frames.length || sample.top === initial.top) throw new Error('Browser transcript did not scroll');
    const afterScroll = await transcript.evaluate(node => ({ rows: node.querySelectorAll('.message-row').length, top: node.scrollTop }));
    const finalHeap = (await cdp.send('Runtime.getHeapUsage')).usedSize;

    // Scroll continuity (measured before the oldest row is reached, where the
    // transcript cannot move anymore): a mounted-window shift inserts rows above
    // the reader and must keep the reading row fixed; plain scrolling must move
    // it by exactly one wheel step. A missing anchor compensation shows up as a
    // jump of a whole window.
    const readAnchor = () => transcript.evaluate(node => {
        const root = node.getBoundingClientRect();
        const rows = Array.from(node.querySelectorAll('[data-message-id]'));
        let firstId = null;
        for (const row of rows) {
            const rect = row.getBoundingClientRect();
            if (firstId === null) firstId = row.getAttribute('data-message-id');
            if (rect.bottom > root.top + 1) {
                return { id: row.getAttribute('data-message-id'), top: rect.top - root.top, firstId };
            }
        }
        return null;
    });
    const readAnchorById = (id, expectedTop) => transcript.evaluate((node, args) => {
        const root = node.getBoundingClientRect();
        let best = null;
        for (const row of Array.from(node.querySelectorAll(`[data-message-id="${args.id}"]`))) {
            const top = row.getBoundingClientRect().top - root.top;
            if (best === null || Math.abs(top - args.expectedTop) < Math.abs(best - args.expectedTop)) {
                best = top;
            }
        }
        return best;
    }, { id, expectedTop });
    const STEP_PX = 480;
    let continuitySteps = 0;
    let maxDriftPx = 0;
    let continuityStart = await readAnchor();
    let current = continuityStart;
    for (let step = 0; step < 10 && current; step += 1) {
        await page.mouse.wheel(0, -STEP_PX);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        // A page prepend/markdown repaint can land after the first frames.
        await page.waitForTimeout(200);
        const top = await readAnchorById(current.id, current.top);
        const next = await readAnchor();
        if (top == null || !next) {
            // The anchored row was unmounted by a window step; resynchronize.
            current = next;
            continue;
        }
        // A mounted-window shift inserts rows above the reader, so the anchor
        // must stay fixed (drift ~0). Plain scrolling moves it by one step.
        const shifted = next.firstId !== current.firstId;
        const expected = shifted ? 0 : STEP_PX;
        const drifted = Math.abs(top - current.top);
        if (!shifted && drifted < 1) {
            // The absolute oldest row cannot move or shift any further.
            break;
        }
        const drift = Math.abs(drifted - expected);
        maxDriftPx = Math.max(maxDriftPx, Math.round(drift));
        continuitySteps += 1;
        current = { id: current.id, top, firstId: next.firstId };
    }
    // A window-sized jump loses the reading row entirely (thousands of px).
    // Sub-step reflow from late markdown paints is tolerated.
    if (continuitySteps > 0 && maxDriftPx > 600) {
        throw new Error(`Browser transcript jumped ${maxDriftPx}px during history scrolling (window anchor lost)`);
    }

    // History probe: keep wheeling up until the oldest seeded message is
    // mounted or the transcript stops growing. A console that only ever mounts
    // the tail hits a flat row count and never reaches `Long session answer 1`.
    const firstAnswerMounted = () => transcript.evaluate(node =>
        Array.from(node.querySelectorAll('.message-row *')).some(row => (row.textContent || '').trim() === 'Long session answer 1'));
    let historyWheels = 0;
    let reachedOldest = await firstAnswerMounted();
    while (!reachedOldest && historyWheels < 160) {
        await page.mouse.wheel(0, -2400);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        historyWheels += 1;
        reachedOldest = await firstAnswerMounted();
    }
    const history = await transcript.evaluate(node => ({
        rows: node.querySelectorAll('.message-row').length,
        scrollHeight: node.scrollHeight,
        scrollTop: node.scrollTop
    }));
    if (!reachedOldest) {
        throw new Error(`Browser transcript could not reach the oldest message after ${historyWheels} wheel events (${history.rows} rows mounted, step ${messageCount})`);
    }
    // A bounded window keeps the DOM small while reading history; falling back
    // to the full transcript shows up as a row count equal to the session size.
    if (messageCount > 160 && Math.max(afterScroll.rows, history.rows) > 160) {
        throw new Error(`Browser transcript mounted ${Math.max(afterScroll.rows, history.rows)} rows for ${messageCount} messages (window did not stay bounded)`);
    }

    console.log(JSON.stringify({ platform: 'web', viewport: '1440x900', messages: messageCount, openMs, initialRows: initial.rows,
        windowRows: afterScroll.rows,
        scrollEvents: sample.scrollEvents, animationFrameIntervals: summarize(sample.frames),
        longTasks: sample.longTasks,
        continuity: { steps: continuitySteps, maxDriftPx },
        history: { wheels: historyWheels, reachedOldest, rows: history.rows, scrollHeight: history.scrollHeight, scrollTop: history.scrollTop },
        jsHeapMiB: { afterOpen: +(initialHeap / 1048576).toFixed(1), afterScroll: +(finalHeap / 1048576).toFixed(1) } }));
} finally {
    await browser.close();
}
