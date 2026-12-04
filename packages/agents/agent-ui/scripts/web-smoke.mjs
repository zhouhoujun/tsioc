#!/usr/bin/env node
/**
 * Real-browser smoke check for the web workbench.
 *
 * Expects a gateway already running (for example `tsdi-agent serve`):
 *   TSDI_WEB_URL=http://127.0.0.1:3999 npm run smoke:web
 *
 * It intentionally uses the compiled `web/dist` served by the gateway, so run
 * `npm run build:web` first. No gateway or data is started by this script.
 *
 * Optional visual checks:
 *   SMOKE_OUT_DIR=/tmp/smoke                  # keep actual screenshots
 *   SMOKE_BASELINE_DIR=test/visual-baselines # compare named screenshots
 *   SMOKE_UPDATE_BASELINES=1                  # explicitly refresh baselines
 */
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const baseUrl = String(process.env.TSDI_WEB_URL || 'http://127.0.0.1:3999').replace(/\/+$/, '');
const chromePath = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const headless = process.env.HEADLESS !== 'false';
const failures = [];
const shotsDir = process.env.SMOKE_OUT_DIR || '';
const baselineDir = process.env.SMOKE_BASELINE_DIR || '';
const updateBaselines = process.env.SMOKE_UPDATE_BASELINES === '1';
const visualDiffs = [];
const pendingBaselines = new Map();
if (updateBaselines && !baselineDir) throw new Error('SMOKE_UPDATE_BASELINES requires SMOKE_BASELINE_DIR');
if (shotsDir) mkdirSync(shotsDir, { recursive: true });
if (updateBaselines) mkdirSync(baselineDir, { recursive: true });

async function capture(target, name) {
    if (!shotsDir && !baselineDir) return;
    let actual;
    try {
        actual = await target.screenshot({
            path: shotsDir ? join(shotsDir, `${name}.png`) : undefined,
            fullPage: false,
            animations: 'disabled',
            caret: 'hide',
            mask: [target.locator('.home-session-age')]
        });
    } catch (error) {
        failures.push(`${name}: screenshot could not be captured: ${error.message}`);
        return;
    }
    if (!baselineDir) return;
    const expected = join(baselineDir, `${name}.png`);
    if (updateBaselines) {
        pendingBaselines.set(expected, actual);
        return;
    }
    if (!existsSync(expected)) {
        visualDiffs.push(`${name}: baseline missing (run SMOKE_UPDATE_BASELINES=1)`);
        return;
    }
    const baseline = readFileSync(expected);
    const result = await target.evaluate(async ([before, after]) => {
        async function pixels(data) {
            const image = new Image();
            image.src = `data:image/png;base64,${data}`;
            await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;
            const context = canvas.getContext('2d');
            context.drawImage(image, 0, 0);
            return context.getImageData(0, 0, image.width, image.height);
        }
        const left = await pixels(before);
        const right = await pixels(after);
        if (left.width !== right.width || left.height !== right.height) return { dimensions: true, count: 0 };
        let count = 0;
        for (let i = 0; i < left.data.length; i += 4) {
            if (left.data[i] !== right.data[i] || left.data[i + 1] !== right.data[i + 1]
                || left.data[i + 2] !== right.data[i + 2] || left.data[i + 3] !== right.data[i + 3]) count++;
        }
        return { dimensions: false, count };
    }, [baseline.toString('base64'), actual.toString('base64')]);
    // A tiny allowance avoids subpixel paint noise; dimensions are always exact.
    if (result.dimensions || result.count > 20) {
        visualDiffs.push(`${name}: ${result.dimensions ? 'dimensions differ' : `${result.count} pixels differ (budget 20)`}`);
    }
}

function check(condition, message) {
    if (!condition) {
        failures.push(message);
    }
}

const browser = await chromium.launch({
    headless,
    executablePath: existsSync(chromePath) ? chromePath : undefined,
    args: ['--no-sandbox']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(error.message));

try {
    await page.goto(`${baseUrl}/home`, { waitUntil: 'networkidle', timeout: 30_000 });
    await page.waitForSelector('.agent-web-home', { timeout: 10_000 });
    check(await page.locator('.agent-web-topbar').count() === 1, 'topbar is missing');
    const shellWidth = await page.locator('.agent-web-shell').evaluate(element => element.getBoundingClientRect().width);
    check(shellWidth >= 1438, `desktop shell wastes horizontal space (${shellWidth}px of 1440px)`);
    await capture(page, 'home-1440');

    const sessions = page.locator('.home-session');
    const hasSession = await sessions.count() > 0;
    if (baselineDir && !hasSession) failures.push('visual: a session fixture is required for desktop and mobile screenshots');
    if (hasSession) {
        await sessions.first().click();
        await page.waitForSelector('.agent-console', { timeout: 20_000 });
        await page.waitForTimeout(1500);
        check(await page.locator('.console-composer-meta').count() === 1, 'composer meta is missing');
        const bounds = await page.evaluate(() => {
            const panel = document.querySelector('.agent-web-surface').getBoundingClientRect();
            const breadcrumb = document.querySelector('.agent-web-breadcrumb').getBoundingClientRect();
            const content = document.querySelector('.agent-web-console-host .agent-console').getBoundingClientRect();
            return { left: panel.left, right: innerWidth - panel.right, center: Math.abs((content.left + content.right - panel.left - panel.right) / 2), width: content.width, breadcrumbInside: breadcrumb.top >= panel.top && breadcrumb.bottom <= panel.bottom };
        });
        check(bounds.breadcrumbInside, 'breadcrumb is outside the workbench panel');
        check(bounds.left <= 12 && bounds.right <= 12, `session panel has excess outer margins: ${bounds.left}/${bounds.right}px`);
        check(bounds.center <= 2 && bounds.width <= 1041, `session content is not centered/bounded: ${JSON.stringify(bounds)}`);
        check(await page.locator('agent-console-status-panel').count() === 0
            || await page.locator('agent-console-status-panel.is-hidden').count() > 0, 'terminal status rail is visible');

        await page.keyboard.press('Control+k');
        await page.waitForSelector('.agent-web-palette', { timeout: 5000 });
        await page.locator('.agent-web-palette-input').fill('/rev');
        await page.waitForTimeout(300);
        check(await page.locator('.agent-web-palette-item').count() > 0, 'palette command search returned no rows');
        await page.keyboard.press('Escape');
        await page.waitForSelector('.agent-web-palette', { state: 'detached', timeout: 3000 }).catch(() => undefined);

        await page.locator('.agent-web-more').click();
        await page.locator('.agent-web-session-menu button').filter({ hasText: /Workspace files|工作区文件/ }).first().click();
        await page.waitForSelector('.agent-web-workspace', { timeout: 5000 });
        check(await page.locator('.agent-web-workspace-tabs button').count() >= 2, 'files/changes tabs are missing');
        await page.locator('.agent-web-workspace-tools button').last().click();
        const domNodes = await page.evaluate(() => document.querySelectorAll('*').length);
        check(domNodes < 20000, `session DOM has ${domNodes} nodes (budget 20000)`);
        await capture(page, 'session-1440');
    }

    // Settings routes reuse the same console surface; a missing mount means the
    // routed shell regressed independently of the session view.
    await page.goto(`${baseUrl}/settings`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForSelector('.agent-console', { timeout: 20_000 }).catch(() => undefined);
    check(await page.locator('.agent-console').count() === 1, 'settings console did not mount');
    await capture(page, 'settings-1440');

    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
    mobile.on('pageerror', error => pageErrors.push(`mobile: ${error.message}`));
    await mobile.goto(`${baseUrl}/home`, { waitUntil: 'networkidle', timeout: 30_000 });
    await mobile.waitForSelector('.agent-web-home', { timeout: 10_000 });
    let overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 1, `mobile home overflows horizontally by ${overflow}px`);
    await capture(mobile, 'home-390');
    const hasMobileSession = await mobile.locator('.home-session').count() > 0;
    if (baselineDir && !hasMobileSession) failures.push('visual: mobile session fixture is missing');
    if (hasMobileSession) {
        await mobile.locator('.home-session').first().click();
        await mobile.waitForSelector('.agent-console', { timeout: 20_000 });
        await mobile.waitForTimeout(1000);
        overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        check(overflow <= 1, `mobile session overflows horizontally by ${overflow}px`);
        const mobileNodes = await mobile.evaluate(() => document.querySelectorAll('*').length);
        check(mobileNodes < 20000, `mobile session DOM has ${mobileNodes} nodes (budget 20000)`);
        await capture(mobile, 'session-390');
    }
    await mobile.close();

    check(pageErrors.length === 0, `page errors: ${pageErrors.join('; ')}`);
    for (const visualDiff of visualDiffs) failures.push(`visual: ${visualDiff}`);
} catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
    const screenshot = join(tmpdir(), `tsdi-web-smoke-${Date.now()}.png`);
    await page.screenshot({ path: screenshot }).catch(() => undefined);
    console.error(`screenshot: ${screenshot}`);
} finally {
    await browser.close();
}

if (failures.length) {
    console.error(`web smoke failed (${baseUrl})`);
    for (const failure of failures) {
        console.error(` - ${failure}`);
    }
    process.exit(1);
}

if (updateBaselines) {
    for (const [path, image] of pendingBaselines) writeFileSync(path, image);
    console.log(`updated ${pendingBaselines.size} visual baselines in ${baselineDir}`);
}
console.log(`web smoke ok (${baseUrl})`);
