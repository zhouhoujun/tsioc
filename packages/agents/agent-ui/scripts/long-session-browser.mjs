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
        window.longSessionSample = { frames: [], scrollEvents: 0 };
        const sample = window.longSessionSample;
        const onScroll = () => sample.scrollEvents++;
        transcript.addEventListener('scroll', onScroll);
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
            return { frames: sample.frames, scrollEvents: sample.scrollEvents, top: transcript.scrollTop };
        };
    });
    for (let index = 0; index < 24; index++) {
        await page.mouse.wheel(0, -480);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    }
    const sample = await page.evaluate(() => window.longSessionSample.stop());
    if (!sample.scrollEvents || !sample.frames.length || sample.top === initial.top) throw new Error('Browser transcript did not scroll');
    const finalHeap = (await cdp.send('Runtime.getHeapUsage')).usedSize;

    // History probe: keep wheeling up until the oldest seeded message is
    // mounted or the transcript stops growing. A console that only ever mounts
    // the tail hits a flat row count and never reaches `Long session answer 1`.
    const firstAnswerMounted = () => transcript.evaluate(node =>
        Array.from(node.querySelectorAll('.message-row *')).some(row => (row.textContent || '').trim() === 'Long session answer 1'));
    let historyWheels = 0;
    let reachedOldest = await firstAnswerMounted();
    while (!reachedOldest && historyWheels < 120) {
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

    console.log(JSON.stringify({ platform: 'web', viewport: '1440x900', messages: messageCount, openMs, initialRows: initial.rows,
        scrollEvents: sample.scrollEvents, animationFrameIntervals: summarize(sample.frames),
        history: { wheels: historyWheels, reachedOldest, rows: history.rows, scrollHeight: history.scrollHeight, scrollTop: history.scrollTop },
        jsHeapMiB: { afterOpen: +(initialHeap / 1048576).toFixed(1), afterScroll: +(finalHeap / 1048576).toFixed(1) } }));
} finally {
    await browser.close();
}
