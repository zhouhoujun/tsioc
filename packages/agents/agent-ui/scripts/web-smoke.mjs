#!/usr/bin/env node
/**
 * Real-browser smoke check for the web workbench.
 *
 * Expects a gateway already running (for example `tsdi-agent serve`):
 *   TSDI_WEB_URL=http://127.0.0.1:3999 npm run smoke:web
 *
 * It intentionally uses the compiled `web/dist` served by the gateway, so run
 * `npm run build:web` first. No gateway or data is started by this script.
 */
import { chromium } from 'playwright';
import { existsSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const baseUrl = String(process.env.TSDI_WEB_URL || 'http://127.0.0.1:3999').replace(/\/+$/, '');
const chromePath = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const headless = process.env.HEADLESS !== 'false';
const failures = [];
const shotsDir = process.env.SMOKE_OUT_DIR || '';
if (shotsDir) {
    mkdirSync(shotsDir, { recursive: true });
}

async function capture(target, name) {
    if (!shotsDir) return;
    await target.screenshot({ path: join(shotsDir, `${name}.png`), fullPage: false }).catch(() => undefined);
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
    await capture(page, 'home-1440');

    const sessions = page.locator('.home-session');
    if (await sessions.count() > 0) {
        await sessions.first().click();
        await page.waitForSelector('.agent-console', { timeout: 20_000 });
        await page.waitForTimeout(1500);
        check(await page.locator('.console-composer-meta').count() === 1, 'composer meta is missing');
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
    await page.goto(`${baseUrl}/settings`, { waitUntil: 'networkidle', timeout: 30_000 });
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
    if (await mobile.locator('.home-session').count() > 0) {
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

console.log(`web smoke ok (${baseUrl})`);
