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
 *   SMOKE_PROJECT_SAVE=1                      # also verify project settings save/reload
 *                                             # (writes metadata into the fixture workspace)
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
const perf = process.env.SMOKE_PERF === '1';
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
            // Relative session ages depend on the wall clock. Mask them so the
            // baseline is stable, but use the default dark surface instead of
            // Playwright's magenta default; a pink box in a committed baseline
            // reads as a rendering defect.
            mask: [target.locator('.home-session-age')],
            maskColor: '#0b0f14'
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
        // Ignore ±2 per-channel antialiasing noise (fonts/Skia differ slightly
        // between otherwise identical frames); structural changes still count.
        let count = 0;
        for (let i = 0; i < left.data.length; i += 4) {
            if (Math.abs(left.data[i] - right.data[i]) > 2
                || Math.abs(left.data[i + 1] - right.data[i + 1]) > 2
                || Math.abs(left.data[i + 2] - right.data[i + 2]) > 2
                || Math.abs(left.data[i + 3] - right.data[i + 3]) > 2) count++;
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

async function openWorkspaceFilesViaMenu(page) {
    await page.locator('.agent-web-more').click();
    await page.locator('.agent-web-session-menu button')
        .filter({ hasText: /Workspace files|工作区文件/ }).first().click();
}

async function openWorkspaceTreeMenu(page) {
    const rows = page.locator('.agent-web-workspace-rows').first();
    const target = await rows.count() ? rows : page.locator('.agent-web-workspace-tree').first();
    await target.dispatchEvent('contextmenu', {
        bubbles: true, cancelable: true, clientX: 24, clientY: 42, button: 2
    });
    const menu = page.locator('.agent-web-workspace .ui-context-menu:visible');
    await menu.waitFor({ state: 'visible', timeout: 5000 });
    return menu;
}

async function selectWorkspaceMenuAction(menu, label) {
    await menu.locator('.ui-context-menu-item').filter({
        has: menu.page().locator('.ui-context-menu-item-label').filter({ hasText: label })
    }).first().click();
}

/**
 * Home/session/settings at a named viewport: no horizontal overflow, the
 * composer stays reachable and the project menu stays inside the viewport.
 */
async function checkBreakpoint(name, width, height) {
    const view = await browser.newPage({ viewport: { width, height } });
    view.on('pageerror', error => pageErrors.push(`${name}: ${error.message}`));
    await view.goto(`${baseUrl}/home`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await view.waitForSelector('.agent-web-home', { timeout: 10_000 });
    await view.waitForSelector('.home-session', { timeout: 10_000 }).catch(() => undefined);
    let overflow = await view.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 1, `${name} home overflows horizontally by ${overflow}px`);
    await capture(view, `home-${name}`);
    if (await view.locator('.home-session').count() > 0) {
        await view.locator('.home-session').first().click();
        await view.waitForSelector('.agent-console', { timeout: 30_000 });
        await view.waitForTimeout(800);
        overflow = await view.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        check(overflow <= 1, `${name} session overflows horizontally by ${overflow}px`);
        const composer = await view.locator('textarea.agent-input').boundingBox();
        check(!!composer && composer.y + composer.height <= height + 1,
            `${name} composer is pushed out of the viewport: ${JSON.stringify(composer)}`);
        await view.locator('.agent-web-project-trigger').click();
        const menu = await view.locator('.agent-web-project-details').boundingBox();
        check(!!menu && menu.x >= -1 && menu.x + menu.width <= width + 1,
            `${name} project menu overflows the viewport: ${JSON.stringify(menu)}`);
        await view.keyboard.press('Escape');
        await capture(view, `session-${name}`);
    }
    await view.goto(`${baseUrl}/settings`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await view.waitForSelector('.agent-console', { timeout: 30_000 }).catch(() => undefined);
    await view.waitForSelector('.settings-page', { timeout: 20_000 }).catch(() => undefined);
    await view.waitForTimeout(800);
    check(await view.locator('.agent-console').count() === 1, `${name} settings console did not mount`);
    // The browser owns `/settings` as a route page: the shell header stays
    // visible and the page fills the surface below it (never a viewport modal).
    const settingsPosition = await view.locator('.settings-page').evaluate(el => getComputedStyle(el).position);
    check(settingsPosition === 'static', `${name} settings still renders as an overlay (${settingsPosition})`);
    const settingsTopbar = await view.locator('.agent-web-topbar').boundingBox();
    const settingsPage = await view.locator('.settings-page').boundingBox();
    check(!!settingsTopbar && !!settingsPage && settingsPage.y >= settingsTopbar.y + settingsTopbar.height - 1,
        `${name} settings page covers the shell header: ${JSON.stringify({ settingsTopbar, settingsPage })}`);
    check(await view.locator('.settings-page').evaluate(el => !!el.closest('.agent-web-settings-page') && !el.closest('.agent-console')),
        `${name} settings page is not mounted as a standalone route page`);
    check(!(await view.locator('.agent-web-settings-bootstrap').isVisible()), `${name} bootstrap console is visible under settings`);
    overflow = await view.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 1, `${name} settings overflows horizontally by ${overflow}px`);
    const settingsMetrics = await view.evaluate(() => {
        const pageElement = document.querySelector('.settings-page');
        const scrollPane = pageElement?.querySelector('.settings-page-scroll');
        if (!pageElement) return null;
        const overflowTargets = [scrollPane, pageElement].filter(Boolean).filter(el =>
            el.scrollHeight > el.clientHeight + 1
            && ['auto', 'scroll'].includes(getComputedStyle(el).overflowY));
        const target = overflowTargets[0] || scrollPane || pageElement;
        const before = target.scrollTop;
        target.scrollTop = target.scrollHeight;
        const after = target.scrollTop;
        target.scrollTop = 0;
        const rect = pageElement.getBoundingClientRect();
        return {
            pageBottom: rect.bottom,
            scrollable: after > before,
            clientHeight: target.clientHeight,
            scrollHeight: target.scrollHeight
        };
    });
    check(!!settingsMetrics && settingsMetrics.pageBottom <= height + 1,
        `${name} settings page is taller than the viewport: ${JSON.stringify(settingsMetrics)}`);
    check(!!settingsMetrics && settingsMetrics.scrollable && settingsMetrics.scrollHeight > settingsMetrics.clientHeight,
        `${name} settings content cannot scroll: ${JSON.stringify(settingsMetrics)}`);
    await capture(view, `settings-${name}`);
    await view.close();
}

const browser = await chromium.launch({
    headless,
    executablePath: existsSync(chromePath) ? chromePath : undefined,
    args: ['--no-sandbox']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(baseUrl).origin }).catch(() => undefined);
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(`${error.message} :: ${String(error.stack || '').split('\n').slice(1, 4).join(' | ')}`));

try {
    await page.goto(`${baseUrl}/home`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForSelector('.agent-web-home', { timeout: 10_000 });
    await page.waitForSelector('.home-session', { timeout: 10_000 }).catch(() => undefined);
    check(await page.locator('.agent-web-topbar').count() === 1, 'topbar is missing');
    const homeActionIcons = await page.evaluate(() => Array.from(document.querySelectorAll('.home-actions button'))
        .map(button => button.querySelector('.tsdi-icon')?.getAttribute('data-icon') || ''));
    check(homeActionIcons.length >= 4 && homeActionIcons.every(Boolean),
        `home actions are missing icons: ${JSON.stringify(homeActionIcons)}`);
    check(homeActionIcons.includes('context'), 'home actions are missing the Automations entry');
    check(await page.locator('.home-primary .tsdi-icon[data-icon="plus"]').count() === 1,
        'new session action is missing its plus icon');
    const metadataHomeReady = await page.waitForFunction(() => {
        const names = Array.from(document.querySelectorAll('.home-project-label')).map(node => (node.textContent || '').trim());
        return ['Parity Project', 'Second workspace', 'Plain workspace'].every(name => names.includes(name));
    }, undefined, { timeout: 5000 }).then(() => true).catch(() => false);
    check(metadataHomeReady, 'home project list did not show persisted project metadata names');
    const parityProject = page.locator('.home-project').filter({ hasText: 'Parity Project' }).first();
    const parityIcon = parityProject.locator('.home-project-icon');
    check(await parityIcon.evaluate(element => getComputedStyle(element).backgroundColor) === 'rgb(59, 110, 165)',
        'home project icon did not apply the persisted project color');
    check((await parityIcon.innerText()).trim() === 'P',
        `home project icon did not show the persisted glyph: ${JSON.stringify(await parityIcon.innerText())}`);
    const shellWidth = await page.locator('.agent-web-shell').evaluate(element => element.getBoundingClientRect().width);
    check(shellWidth >= 1438, `desktop shell wastes horizontal space (${shellWidth}px of 1440px)`);
    await capture(page, 'home-1440');
    // Project rows expose the same context menu operations as sessions.
    await parityProject.click({ button: 'right' });
    const projectMenu = page.locator('.ui-context-menu:visible');
    await projectMenu.waitFor({ state: 'visible', timeout: 5000 });
    check(await projectMenu.locator('.ui-context-menu-item').filter({ hasText: /Project settings|项目设置/ }).count() === 1,
        'home project context menu is missing Project settings');
    check(await projectMenu.locator('.ui-context-menu-item').filter({ hasText: /New session|新建会话/ }).count() === 1,
        'home project context menu is missing New session');
    await page.keyboard.press('Escape');
    await projectMenu.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => undefined);

    const sessions = page.locator('.home-session');
    const hasSession = await sessions.count() > 0;
    if (baselineDir && !hasSession) failures.push('visual: a session fixture is required for desktop and mobile screenshots');
    if (hasSession) {
        // Session rows project real metadata through the shared hover card and
        // expose the same actions through the context menu. Both are overlays:
        // they must open on the row, stay inside the viewport and close again.
        const firstSession = sessions.first();
        // Playwright's single-step hover can skip the boundary event in
        // headless Chrome; walk the pointer in so mouseenter really fires.
        const firstBox = await firstSession.boundingBox();
        await page.mouse.move(firstBox.x + 8, firstBox.y + firstBox.height / 2);
        await page.mouse.move(firstBox.x + firstBox.width / 2, firstBox.y + firstBox.height / 2, { steps: 4 });
        const hoverOpened = await page.waitForFunction(() => {
            const content = document.querySelector('.home-session .ui-hover-card-content');
            return !!content && getComputedStyle(content).display !== 'none';
        }, undefined, { timeout: 5000 }).then(() => true).catch(() => false);
        if (!hoverOpened) {
            const probe = await page.evaluate(() => {
                const rows = Array.from(document.querySelectorAll('.home-session'));
                const cards = Array.from(document.querySelectorAll('.ui-hover-card-content'));
                return {
                    rows: rows.length,
                    cards: cards.length,
                    contents: cards.map(node => ({
                        display: getComputedStyle(node).display,
                        text: (node.textContent || '').trim().slice(0, 40)
                    })),
                    hovered: rows.findIndex(row => row.matches(':hover'))
                };
            });
            failures.push(`session hover card did not open: ${JSON.stringify(probe)}`);
        }
        const hoverText = hoverOpened
            ? await firstSession.locator('.ui-hover-card-content').evaluate(node => (node.textContent || '').replace(/\s+/g, ' ').trim())
            : '';
        check(hoverText.includes('Plain workspace') && !hoverText.includes('workspace:'), `session hover card should show the persisted project name, not the raw project key: ${JSON.stringify(hoverText)}`);
        await page.mouse.move(2, 2, { steps: 4 });
        const hoverClosed = await page.waitForFunction(() => {
            const content = document.querySelector('.home-session .ui-hover-card-content');
            return !content || getComputedStyle(content).display === 'none';
        }, undefined, { timeout: 5000 }).then(() => true).catch(() => false);
        check(hoverClosed, 'session hover card stayed open after the pointer left the row');

        // Project rows expose scoped workspace/git/activity details in the same
        // shared hover card; nothing from another workspace may leak in.
        const projectBox = await parityProject.boundingBox();
        check(!!projectBox, 'home project row has no layout box for hover');
        if (projectBox) {
            await page.mouse.move(projectBox.x + 8, projectBox.y + projectBox.height / 2);
            await page.mouse.move(projectBox.x + projectBox.width / 2, projectBox.y + projectBox.height / 2, { steps: 4 });
            const projectHoverOpened = await page.waitForFunction(() => {
                const content = document.querySelector('.home-project .ui-hover-card-content');
                return !!content && getComputedStyle(content).display !== 'none';
            }, undefined, { timeout: 5000 }).then(() => true).catch(() => false);
            check(projectHoverOpened, 'project hover card did not open');
            const projectHoverText = await parityProject.locator('.ui-hover-card-content').evaluate(node => (node.textContent || '').replace(/\s+/g, ' ').trim());
            check(
                projectHoverText.includes('Parity Project')
                    && projectHoverText.includes('/ws1')
                    && /feat\/parity/.test(projectHoverText)
                    && /changed files|个文件已修改/.test(projectHoverText)
                    && /Last active|最近活动/.test(projectHoverText)
                    && !/\/ws2|\/ws3/.test(projectHoverText),
                `project hover card is missing scoped workspace/git/activity details: ${JSON.stringify(projectHoverText)}`
            );
            await page.mouse.move(2, 2, { steps: 4 });
            const projectHoverClosed = await page.waitForFunction(() => {
                const content = document.querySelector('.home-project .ui-hover-card-content');
                return !content || getComputedStyle(content).display === 'none';
            }, undefined, { timeout: 5000 }).then(() => true).catch(() => false);
            check(projectHoverClosed, 'project hover card stayed open after the pointer left the project row');
        }

        await firstSession.click({ button: 'right' });
        const sessionMenu = page.locator('.ui-context-menu:visible');
        await sessionMenu.waitFor({ state: 'visible', timeout: 5000 });
        check(await sessionMenu.locator('.ui-context-menu-item').count() >= 3,
            'session context menu is missing pin/rename/archive actions');
        const menuBox = await sessionMenu.evaluate(node => {
            const rect = node.getBoundingClientRect();
            return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: innerWidth, height: innerHeight };
        });
        check(menuBox.left >= 0 && menuBox.top >= 0 && menuBox.right <= menuBox.width && menuBox.bottom <= menuBox.height,
            `session context menu escaped the viewport: ${JSON.stringify(menuBox)}`);
        await page.keyboard.press('Escape');
        await sessionMenu.waitFor({ state: 'hidden', timeout: 5000 });

        // Renaming from the context menu must open the manage dialog with the
        // loaded session list and its rename input, not an empty "No sessions" view.
        await firstSession.click({ button: 'right' });
        const renameMenu = page.locator('.ui-context-menu:visible');
        await renameMenu.waitFor({ state: 'visible', timeout: 5000 });
        await renameMenu.locator('.ui-context-menu-item').filter({ hasText: /Rename|重命名/ }).click();
        const manageDialog = page.locator('.agent-web-manage');
        await manageDialog.waitFor({ state: 'visible', timeout: 5000 });
        await manageDialog.locator('.agent-web-manage-rename').waitFor({ state: 'visible', timeout: 5000 });
        check(await manageDialog.locator('.agent-web-manage-rename').count() === 1,
            'home context-menu rename did not show an active rename input');
        check(!(await manageDialog.innerText()).includes('No sessions'),
            'home context-menu rename opened an empty manage list');
        await manageDialog.locator('.dialog-close').click();
        await manageDialog.waitFor({ state: 'detached', timeout: 5000 });

        // Home refreshes on window focus (event-driven): a session created by
        // another client appears without reloading, then archiving it hides the
        // row again. Existing fixture timestamps stay untouched.
        const homeRowsBefore = await page.locator('.home-session').count();
        await page.evaluate(async () => {
            const response = await fetch('/rpc', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jsonrpc: '2.0', id: 9101, method: 'session.create',
                    params: { sessionId: 'smoke-focus-refresh' } })
            });
            const payload = await response.json();
            if (payload.error) throw new Error(payload.error.message);
        });
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        const sawFocusRefresh = await page.waitForFunction(expected => document.querySelectorAll('.home-session').length > expected,
            homeRowsBefore, { timeout: 5000 }).then(() => true).catch(() => false);
        check(sawFocusRefresh, 'home session list did not refresh when the window regained focus');
        await page.evaluate(async () => {
            const response = await fetch('/rpc', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jsonrpc: '2.0', id: 9102, method: 'session.set_archived',
                    params: { sessionId: 'smoke-focus-refresh', archived: true } })
            });
            const payload = await response.json();
            if (payload.error) throw new Error(payload.error.message);
        });
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await page.waitForFunction(expected => document.querySelectorAll('.home-session').length <= expected,
            homeRowsBefore, { timeout: 5000 }).catch(() => undefined);

        // The workspace diff checks below need the git-backed fixture; the
        // home order follows last activity, so select it by title instead of
        // relying on the first row being ws1.
        await page.locator('.home-session').filter({ hasText: 'Parity workbench review' }).first().click();
        await page.waitForSelector('.agent-console', { timeout: 30_000 });
        await page.waitForTimeout(1500);
        const density = await page.evaluate(() => {
            const consoleEl = document.querySelector('#agent-console .agent-console');
            const input = document.querySelector('textarea.agent-input');
            const composer = document.querySelector('.console-input-panel');
            return {
                width: consoleEl ? Math.round(consoleEl.getBoundingClientRect().width) : 0,
                fontSize: input ? getComputedStyle(input).fontSize : '',
                composerHeight: composer ? Math.round(composer.getBoundingClientRect().height) : 0
            };
        });
        check(density.width >= 730 && density.width <= 760,
            `console column drifted from the OpenCode session measure (${density.width}px)`);
        check(density.fontSize === '13px', `composer font drifted from 13px (${density.fontSize})`);
        check(density.composerHeight <= 96, `composer dock grew past OpenCode density (${density.composerHeight}px)`);

        // OpenCode parity: the prompt is a right-aligned bubble without the
        // terminal glyph, prose fills the reading column, the composer has no
        // shell prompt and markdown tables use hairline row separators.
        const transcript = await page.evaluate(() => {
            const rect = element => element ? element.getBoundingClientRect() : null;
            const users = Array.from(document.querySelectorAll('#agent-console .message-template-user'));
            const assistants = Array.from(document.querySelectorAll('#agent-console .message-template-assistant'));
            const user = users[users.length - 1];
            const prose = assistants[assistants.length - 1];
            const column = document.querySelector('#agent-console .agent-console');
            const entry = document.querySelector('#agent-console .console-input-panel .input-entry');
            const head = document.querySelector('#agent-console .markdown-table .markdown-head .markdown-cell');
            const bodyRow = document.querySelector('#agent-console .markdown-table .markdown-row:not(.markdown-head)');
            const bodyCell = bodyRow ? bodyRow.querySelector('.markdown-cell') : null;
            const role = user ? user.querySelector('.message-role') : null;
            const userBox = rect(user);
            const proseBox = rect(prose);
            const columnBox = rect(column);
            const columnStyle = column ? getComputedStyle(column) : null;
            return {
                userRight: userBox ? Math.round(userBox.right) : 0,
                userWidth: userBox ? Math.round(userBox.width) : 0,
                userRadius: user ? getComputedStyle(user).borderRadius : '',
                roleDisplay: role ? getComputedStyle(role).display : 'missing',
                proseRight: proseBox ? Math.round(proseBox.right) : 0,
                proseWidth: proseBox ? Math.round(proseBox.width) : 0,
                columnContent: columnBox && columnStyle
                    ? Math.round(columnBox.width - parseFloat(columnStyle.paddingLeft) - parseFloat(columnStyle.paddingRight))
                    : 0,
                promptContent: entry ? getComputedStyle(entry, '::before').content : '',
                tableHeadBackground: head ? getComputedStyle(head).backgroundColor : '',
                tableHeadRightBorder: head ? getComputedStyle(head).borderRightWidth : '',
                tableBodyRightBorder: bodyCell ? getComputedStyle(bodyCell).borderRightWidth : '',
                tableRowBottomBorder: bodyRow ? getComputedStyle(bodyRow).borderBottomWidth : ''
            };
        });
        check(transcript.roleDisplay === 'none', `terminal prompt glyph is still rendered on the web user row (${transcript.roleDisplay})`);
        const actionBar = await page.evaluate(() => {
            const actions = Array.from(document.querySelectorAll('.message-actions .message-action'));
            return {
                count: actions.length,
                icons: actions.map(action => action.querySelector('icon[data-icon]')?.getAttribute('data-icon') || ''),
                allHaveIcons: actions.length > 0 && actions.every(action =>
                    !!action.querySelector('icon[data-icon] svg.tsdi-icon-svg')),
                allHaveTooltips: actions.every(action => {
                    const title = action.getAttribute('title') || '';
                    return !!title && title === (action.getAttribute('aria-label') || '');
                }),
                hasDirectText: actions.some(action =>
                    Array.from(action.childNodes).some(node =>
                        node.nodeType === Node.TEXT_NODE && !!String(node.textContent || '').trim()))
            };
        });
        check(actionBar.count > 0 && actionBar.allHaveIcons,
            `message actions are not icon-only: ${JSON.stringify(actionBar)}`);
        check(actionBar.allHaveTooltips,
            `message action icons are missing localized title tooltips: ${JSON.stringify(actionBar)}`);
        check(!actionBar.hasDirectText,
            `message action buttons still render visible text labels: ${JSON.stringify(actionBar)}`);
        check(actionBar.icons.filter(icon => icon === 'undo').length === 1,
            `latest user message is missing the Undo icon action: ${JSON.stringify(actionBar)}`);
        check(transcript.userRadius === '10px', `user bubble lost its OpenCode radius (${transcript.userRadius})`);
        check(Math.abs(transcript.userRight - transcript.proseRight) <= 1,
            `user bubble is not aligned to the reading edge (${transcript.userRight} vs ${transcript.proseRight})`);
        check(transcript.userWidth <= transcript.proseWidth * 0.83,
            `user bubble is wider than the OpenCode 82% measure (${transcript.userWidth} of ${transcript.proseWidth})`);
        check(Math.abs(transcript.proseWidth - transcript.columnContent) <= 1,
            `assistant prose does not fill the reading column (${transcript.proseWidth} vs ${transcript.columnContent})`);
        check(transcript.promptContent === 'none',
            `web composer still renders the terminal prompt glyph (${transcript.promptContent})`);
        check(transcript.tableHeadBackground === 'rgba(0, 0, 0, 0)'
            && transcript.tableHeadRightBorder === '0px'
            && transcript.tableBodyRightBorder === '0px',
            `markdown table kept the terminal grid chrome (${JSON.stringify(transcript)})`);
        check(transcript.tableRowBottomBorder === '1px',
            `markdown table lost its hairline row separator (${transcript.tableRowBottomBorder})`);
        check(await page.locator('.agent-web-header-meta .console-composer-meta').isVisible().catch(() => false), 'header composer meta is missing');
        check(await page.locator('.console-composer-meta').count() >= 1, 'composer meta is missing');
        const headerActionOrder = await page.evaluate(() => Array.from(document.querySelectorAll('.agent-web-surface-actions > *'))
            .map(el => el.classList.contains('agent-web-more') ? 'more' : el.classList.contains('agent-web-header-split') ? 'review' : 'other'));
        check(headerActionOrder.indexOf('more') >= 0
            && headerActionOrder.indexOf('review') > headerActionOrder.indexOf('more'),
            `session menu button is not before the review toggle: ${JSON.stringify(headerActionOrder)}`);
        await page.locator('.agent-web-more').click();
        const sessionExtensions = page.locator('.agent-web-session-menu .agent-web-session-menu-section');
        await sessionExtensions.waitFor({ state: 'visible', timeout: 5000 });
        const extensionMenu = await sessionExtensions.evaluate(section => ({
            title: (section.querySelector('.agent-web-session-menu-title')?.textContent || '').trim(),
            rows: Array.from(section.querySelectorAll('button')).map(button => ({
                label: (button.querySelector('.agent-web-session-menu-label')?.textContent || '').trim(),
                count: (button.querySelector('.agent-web-session-menu-count')?.textContent || '').trim(),
                chevron: !!button.querySelector('.agent-web-session-menu-chevron')
            }))
        }));
        check(/Extensions|扩展/.test(extensionMenu.title),
            `session menu is missing the Extensions heading: ${JSON.stringify(extensionMenu)}`);
        check(extensionMenu.rows.length === 3
            && /MCP/.test(extensionMenu.rows[0].label)
            && /Plugins|插件/.test(extensionMenu.rows[1].label)
            && /Skills|技能/.test(extensionMenu.rows[2].label)
            && extensionMenu.rows.every(row => /^\d+$/.test(row.count) && row.chevron),
            `session menu Extensions entries are incomplete: ${JSON.stringify(extensionMenu)}`);
        const copyMenuLabels = (await page.locator('.agent-web-session-menu > button[role="menuitem"]').allInnerTexts())
            .map(label => label.trim());
        check(copyMenuLabels.some(label => /Copy link|复制链接/.test(label))
            && copyMenuLabels.some(label => /Session ID|会话 ID/.test(label))
            && copyMenuLabels.some(label => /Session title|会话标题/.test(label))
            && copyMenuLabels.some(label => /Project ID|项目 ID/.test(label)),
            `session menu copy actions are incomplete: ${JSON.stringify(copyMenuLabels)}`);
        const encodedProject = new URL(page.url()).pathname.split('/')[2] || '';
        const expectedProjectId = Buffer.from(encodedProject.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
        const copyCases = [
            [/Session ID|会话 ID/, 'smoke-ws1', /Session ID copied|会话 ID 已复制/],
            [/Session title|会话标题/, 'Parity workbench review', /Session title copied|会话标题已复制/],
            [/Project ID|项目 ID/, expectedProjectId, /Project ID copied|项目 ID 已复制/]
        ];
        for (const [label, expected, toast] of copyCases) {
            if (!await page.locator('.agent-web-session-menu').count()) {
                await page.locator('.agent-web-more').click();
                await page.waitForSelector('.agent-web-session-menu', { timeout: 5000 });
            }
            await page.locator('.agent-web-session-menu > button[role="menuitem"]')
                .filter({ hasText: label }).first().click();
            await page.locator('.agent-web-toast').waitFor({ state: 'visible', timeout: 5000 });
            const toastText = (await page.locator('.agent-web-toast').innerText()).trim();
            check(toast.test(toastText), `session copy toast mismatch for ${label}: ${JSON.stringify(toastText)}`);
            const clipboardText = await page.evaluate(() => navigator.clipboard?.readText?.()).catch(() => '');
            check(clipboardText === expected, `session copy clipboard mismatch for ${label}: ${JSON.stringify(clipboardText)}`);
            await page.locator('.agent-web-toast button').click();
            await page.locator('.agent-web-toast').waitFor({ state: 'detached', timeout: 3000 }).catch(() => undefined);
        }
        if (await page.locator('.agent-web-session-menu').count()) {
            await page.locator('.agent-web-more').click();
        }
        await page.locator('.agent-web-header-meta .composer-meta-tokens').first().waitFor({ state: 'visible', timeout: 20_000 });
        await page.locator('.agent-web-header-meta .ui-progress-circle').first().waitFor({ state: 'visible', timeout: 15_000 });
        check(await page.locator('.agent-web-header-meta .ui-progress-circle').count() === 1,
            'context window ring is missing with real usage and a live catalog window');
        const ringTitle = await page.locator('.agent-web-header-meta .composer-meta-window').first().getAttribute('title');
        check(!!ringTitle && /tokens/.test(ringTitle), 'context window ring has no token tooltip');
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

        // Project details menu: real workspace path + Git state, no borrowed numbers.
        await page.locator('.agent-web-project-trigger').click();
        const projectDetails = page.locator('.agent-web-project-details');
        await projectDetails.waitFor({ state: 'visible', timeout: 5000 });
        await page.waitForTimeout(400);
        const detailsText = await projectDetails.innerText();
        check(detailsText.includes('/'), 'project details does not show a workspace path');
        const switchLabels = await projectDetails.locator('.agent-web-project-switch strong').allInnerTexts();
        check(['Parity Project', 'Second workspace', 'Plain workspace'].every(name => switchLabels.includes(name)),
            `project switcher did not use persisted project names: ${JSON.stringify(switchLabels)}`);
        check(/Project settings|项目设置/.test(detailsText), 'project details is missing the settings entry');
        check(await projectDetails.locator('small').count() >= 1, 'project details has no workspace/git rows');
        const cardDesign = await projectDetails.evaluate(el => {
            const card = getComputedStyle(el);
            const row = el.querySelector('.agent-web-project-row');
            return {
                radius: parseFloat(card.borderTopLeftRadius),
                width: el.getBoundingClientRect().width,
                rowHeight: row ? row.getBoundingClientRect().height : 0,
                icons: el.querySelectorAll('.agent-web-project-row svg.tsdi-icon-svg').length,
                currentAvatar: el.querySelectorAll('.agent-web-project-current .agent-web-project-avatar').length,
                settingsIcon: el.querySelectorAll('.agent-web-project-settings svg').length,
                switchRows: el.querySelectorAll('.agent-web-project-switch button').length,
                switchAvatars: el.querySelectorAll('.agent-web-project-switch .agent-web-project-avatar').length
            };
        });
        check(cardDesign.radius >= 6, `project details card is not rounded: ${JSON.stringify(cardDesign)}`);
        check(cardDesign.width <= 320.5, `project details card is wider than opencode's 320px card: ${JSON.stringify(cardDesign)}`);
        check(cardDesign.rowHeight >= 27 && cardDesign.rowHeight <= 31,
            `project details row height is not compact: ${JSON.stringify(cardDesign)}`);
        check(cardDesign.icons >= 5 && cardDesign.currentAvatar === 1 && cardDesign.settingsIcon === 1,
            `project details is missing row icons or project avatar: ${JSON.stringify(cardDesign)}`);
        check(cardDesign.switchRows >= 3 && cardDesign.switchAvatars === cardDesign.switchRows,
            `project details switch rows are missing project avatars: ${JSON.stringify(cardDesign)}`);
        await capture(page, 'project-menu-1440');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
        check(await page.locator('.agent-web-project-details').count() === 0, 'Escape did not close project details');

        // Project settings route renders the shared schema/form and persists through the gateway.
        const sessionUrl = page.url();
        await page.locator('.agent-web-project-trigger').click();
        await page.locator('.agent-web-project-details button').filter({ hasText: /Project settings|项目设置/ }).first().click({ force: true });
        await page.waitForFunction(() => location.pathname.endsWith('/settings/project'), { timeout: 10_000 });
        await page.waitForSelector('[data-project-settings="true"]', { timeout: 15_000 });
        check(await page.locator('[data-project-settings="true"] input, [data-project-settings="true"] textarea').count() === 4,
            'project settings form does not render the shared four fields');
        check(await page.locator('[data-project-settings="true"] .ui-field-label').count() === 4,
            'project settings form is missing field labels');
        await page.waitForTimeout(400);
        await capture(page, 'project-settings-1440');
        if (process.env.SMOKE_PROJECT_SAVE) {
            const value = `Smoke ${Date.now()}`;
            await page.locator('[data-project-settings="true"] input').first().fill(value);
            await page.locator('[data-project-settings="true"] button').first().click();
            await page.waitForSelector('.console-project-settings-success', { timeout: 15_000 });
            await page.reload({ waitUntil: 'domcontentloaded' });
            await page.waitForSelector('[data-project-settings="true"]', { timeout: 15_000 });
            check(await page.locator('[data-project-settings="true"] input').first().inputValue() === value,
                'project settings did not persist after reload');
        }
        await page.goto(sessionUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
        await page.waitForSelector('textarea.agent-input', { timeout: 45_000 });

        // Theme command applies to the document/meta tag and survives a reload.
        const themeBefore = await page.evaluate(() => document.documentElement.getAttribute('data-agent-theme') || 'dark');
        const themeInput = page.locator('textarea.agent-input');
        await themeInput.click();
        await themeInput.fill('/theme graphite');
        await themeInput.press('Enter');
        check(await page.waitForFunction(
            () => document.documentElement.getAttribute('data-agent-theme') === 'graphite',
            { timeout: 10_000 }
        ).then(() => true).catch(() => false), 'graphite theme was not applied');
        check(await page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute('content')) === '#101010',
            'graphite theme-color was not applied');
        await page.reload({ waitUntil: 'domcontentloaded' });
        check(await page.waitForFunction(
            () => document.documentElement.getAttribute('data-agent-theme') === 'graphite',
            { timeout: 10_000 }
        ).then(() => true).catch(() => false), 'graphite theme did not persist after reload');
        if (themeBefore !== 'graphite') {
            const restoreInput = page.locator('textarea.agent-input');
            await restoreInput.click();
            await restoreInput.fill(`/theme ${themeBefore}`);
            await restoreInput.press('Enter');
            await page.waitForFunction(
                name => document.documentElement.getAttribute('data-agent-theme') === name,
                themeBefore,
                { timeout: 10_000 }
            ).catch(() => undefined);
            await page.locator('.agent-web-toast').waitFor({ state: 'detached', timeout: 8000 }).catch(() => undefined);
            await page.waitForTimeout(4200);
        }

        // Slash commands reuse the console dialog on the Web: `/project settings`
        // must mount the same shared schema panel as the TUI, not a route-only
        // feature. Escape closes it without leaving the composer.
        // (Checked after the session screenshot so transient notices from the
        // theme restore keep the same timing as the baseline.)

        await page.keyboard.press('Control+k');
        await page.waitForSelector('.agent-web-palette', { timeout: 5000 });
        await page.locator('.agent-web-palette-input').fill('/rev');
        await page.waitForTimeout(300);
        check(await page.locator('.agent-web-palette-item').count() > 0, 'palette command search returned no rows');
        await page.locator('.agent-web-palette-input').fill('/got');
        await page.waitForTimeout(300);
        check(await page.locator('.agent-web-palette-item')
            .filter({ hasText: /Jump to message|跳转到消息/ }).count() > 0,
            'palette command search is missing Jump to message');
        await page.locator('.agent-web-palette-input').fill('/prev');
        await page.waitForTimeout(300);
        check(await page.locator('.agent-web-palette-item')
            .filter({ hasText: /Previous message|上一条消息/ }).count() > 0,
            'palette command search is missing Previous message');
        await page.locator('.agent-web-palette-input').fill('/next');
        await page.waitForTimeout(300);
        check(await page.locator('.agent-web-palette-item')
            .filter({ hasText: /Next message|下一条消息/ }).count() > 0,
            'palette command search is missing Next message');
        await page.locator('.agent-web-palette-input').fill('/copy');
        await page.waitForTimeout(300);
        check(await page.locator('.agent-web-palette-item')
            .filter({ hasText: /Copy Session ID|复制会话 ID/ }).count() > 0,
            'palette command search is missing Copy Session ID');
        check(await page.locator('.agent-web-palette-item')
            .filter({ hasText: /Copy Project ID|复制项目 ID/ }).count() > 0,
            'palette command search is missing Copy Project ID');
        await page.waitForSelector('.agent-web-palette', { state: 'detached', timeout: 3000 }).catch(async () => {
            await page.locator('.agent-web-palette-close').click();
            await page.waitForSelector('.agent-web-palette', { state: 'detached', timeout: 3000 });
        });

        await page.locator('.agent-web-more').click();
        await page.locator('.agent-web-session-menu button').filter({ hasText: /Workspace files|工作区文件/ }).first().click();
        await page.waitForSelector('.agent-web-workspace', { timeout: 5000 });
        check(await page.locator('.agent-web-workspace-head, .agent-web-workspace-title, .agent-web-workspace-tabs, .agent-web-workspace-tools').count() === 0,
            'workspace header bar is still rendered above the files tree');
        const firstTreeMenu = await openWorkspaceTreeMenu(page);
        const firstTreeMenuLabels = (await firstTreeMenu.locator('.ui-context-menu-item-label').allInnerTexts()).map(label => label.trim());
        const hasTreeMenuLabel = pattern => firstTreeMenuLabels.some(label => pattern.test(label));
        check(hasTreeMenuLabel(/^(Files|文件)$/) && hasTreeMenuLabel(/^(Changes|变更)$/)
            && hasTreeMenuLabel(/^(Trash|回收站)$/) && hasTreeMenuLabel(/^(Refresh|刷新)$/)
            && hasTreeMenuLabel(/^(Close tab|关闭标签页)$/),
            `workspace tree context menu is missing drawer actions: ${JSON.stringify(firstTreeMenuLabels)}`);
        await page.keyboard.press('Escape');
        await firstTreeMenu.waitFor({ state: 'hidden', timeout: 3000 });
        // In-tree filter searches through workspace.search and opening a hit
        // clears the filter and reveals the file in the lazy tree.
        const treeFilter = page.locator('.agent-web-workspace-filter input').first();
        check(await treeFilter.count() === 1, 'workspace tree filter input is missing');
        await treeFilter.fill('app');
        const filterHit = page.locator('.agent-web-workspace-results .agent-web-workspace-row')
            .filter({ hasText: 'src/app.ts' }).first();
        await filterHit.waitFor({ state: 'visible', timeout: 5000 });
        check(await page.locator('.agent-web-workspace-results').getAttribute('role') === 'group',
            'workspace filter results container is missing role=group');
        check(await filterHit.getAttribute('role') === 'treeitem' && await filterHit.getAttribute('aria-level') === '1',
            'workspace filter hits are missing treeitem/aria-level semantics');
        check(await page.locator('.agent-web-workspace-results .agent-web-workspace-row[tabindex="0"]').count() === 1,
            'workspace filter results did not keep a single roving tab stop');
        await treeFilter.focus();
        await page.keyboard.press('ArrowDown');
        await page.waitForFunction(() =>
            document.activeElement?.getAttribute?.('data-workspace-filter-path')?.endsWith('src/app.ts'),
            undefined, { timeout: 3000 });
        await page.keyboard.press('Escape');
        await page.waitForFunction(() =>
            document.activeElement?.matches?.('.agent-web-workspace-filter input') === true,
            undefined, { timeout: 3000 });
        check(await treeFilter.inputValue() === '', 'Escape on a filter hit did not clear the tree filter');
        await treeFilter.fill('app');
        await filterHit.waitFor({ state: 'visible', timeout: 5000 });
        await treeFilter.focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() =>
            !document.querySelector('.agent-web-workspace-results')
                ? true
                : document.querySelector('.agent-web-workspace-results')?.children.length === 0,
            undefined, { timeout: 5000 });
        check(await treeFilter.inputValue() === '', 'opening a filter hit did not clear the tree filter');
        const revealedAppRow = page.locator('.agent-web-workspace-row[data-workspace-path$="/src/app.ts"]').first();
        await revealedAppRow.waitFor({ state: 'visible', timeout: 5000 });
        check(await page.locator('.agent-web-workspace-row[data-workspace-path$="/src"]').first().getAttribute('aria-expanded') === 'true',
            'revealing a file opened from the filter did not expand its ancestor directory');
        await page.waitForFunction(() =>
            (document.querySelector('.agent-web-workspace-preview')?.textContent || '').includes('export const x = 2;'),
            undefined, { timeout: 10_000 });
        // Workspace file editing uses the lazy CodeMirror 6 editor.
        const readmeRow = page.locator('.agent-web-workspace-row').filter({ hasText: 'README.md' }).first();
        await readmeRow.waitFor({ state: 'visible', timeout: 5000 });
        await readmeRow.click();
        const previewSurface = page.locator('.agent-web-workspace-preview').first();
        await previewSurface.waitFor({ state: 'visible', timeout: 5000 });
        check(await page.locator('.agent-web-workspace-preview-head').count() === 0,
            'workspace file preview is still rendering a header toolbar');
        await page.waitForSelector('agent-web-code-preview .cm-editor', { timeout: 15_000 });
        const editorTabs = page.locator('.agent-web-workspace-editor-tabs .agent-web-workspace-editor-tab');
        await page.waitForFunction(() => document.querySelectorAll('.agent-web-workspace-editor-tab').length === 2,
            undefined, { timeout: 5000 });
        check(await editorTabs.count() === 2
            && (await editorTabs.nth(0).innerText()).includes('app.ts')
            && (await editorTabs.nth(1).innerText()).includes('README.md')
            && await editorTabs.nth(1).locator('[role="tab"]').getAttribute('aria-selected') === 'true',
            'workspace editor tabs did not keep the opened files with the active preview');
        await editorTabs.nth(0).locator('[role="tab"]').click();
        await page.waitForFunction(() =>
            (document.querySelector('.agent-web-workspace-editor-tab.is-active')?.textContent || '').includes('app.ts'),
            undefined, { timeout: 5000 });
        await page.waitForFunction(() =>
            (document.querySelector('.agent-web-workspace-preview')?.textContent || '').includes('export const x = 2;'),
            undefined, { timeout: 10_000 });
        await editorTabs.nth(1).locator('[role="tab"]').click();
        await page.waitForFunction(() =>
            (document.querySelector('.agent-web-workspace-editor-tab.is-active')?.textContent || '').includes('README.md'),
            undefined, { timeout: 5000 });
        await page.waitForFunction(() =>
            (document.querySelector('.agent-web-workspace-preview')?.textContent || '').includes('alpha changed'),
            undefined, { timeout: 10_000 });
        await editorTabs.nth(0).locator('.agent-web-workspace-editor-tab-close').click({ force: true });
        await page.waitForFunction(() => document.querySelectorAll('.agent-web-workspace-editor-tab').length === 1,
            undefined, { timeout: 5000 });
        check((await page.locator('.agent-web-workspace-editor-tab.is-active').innerText()).includes('README.md'),
            'closing an inactive workspace editor tab changed the active preview');
        check(await page.locator('agent-web-code-preview .cm-content').getAttribute('contenteditable') === 'false',
            'workspace file preview is not a read-only CodeMirror view');
        check(await page.locator('agent-web-code-preview .cm-lineNumbers .cm-gutterElement').count() >= 2,
            'workspace file preview is missing line-number gutters');
        const openPreviewMenu = async () => {
            await previewSurface.click({ button: 'right' });
            const menu = page.locator('.ui-context-menu:visible').first();
            await menu.waitFor({ state: 'visible', timeout: 5000 });
            return menu;
        };
        const selectPreviewAction = async (pattern) => {
            const menu = await openPreviewMenu();
            await menu.locator('.ui-context-menu-item').filter({ hasText: pattern }).first().click();
        };
        const previewActions = await openPreviewMenu();
        const previewActionLabels = (await previewActions.locator('.ui-context-menu-item-label').allInnerTexts())
            .map(label => label.trim());
        const hasPreviewAction = pattern => previewActionLabels.some(label => pattern.test(label));
        check(hasPreviewAction(/^(Edit|编辑)$/)
            && hasPreviewAction(/^(Rename|重命名)$/)
            && hasPreviewAction(/^(Move|移动)$/)
            && hasPreviewAction(/^(Delete|删除)$/)
            && hasPreviewAction(/^(View diff|查看 diff)$/),
            `workspace preview context menu is missing file actions: ${JSON.stringify(previewActionLabels)}`);
        await previewActions.locator('.ui-context-menu-item').filter({ hasText: /^(Edit|编辑)$/ }).click();
        await page.waitForSelector('agent-web-code-editor .cm-editor', { timeout: 15_000 });
        check(await page.locator('agent-web-code-editor .agent-web-code-editor-status-action').count() === 2,
            'workspace editor status bar is missing Save/Cancel actions');
        check(await page.locator('agent-web-code-editor .cm-lineNumbers .cm-gutterElement').count() >= 2,
            'CodeMirror editor is missing line-number gutter elements');
        check(await page.locator('.agent-web-code-editor-status').count() === 1,
            'CodeMirror editor status bar is missing');
        const editorStatus = await page.locator('.agent-web-code-editor-status').innerText();
        check(/Markdown/.test(editorStatus),
            `CodeMirror editor status for README.md is not Markdown: ${JSON.stringify(editorStatus)}`);
        const editorContent = await page.locator('agent-web-code-editor .cm-content').innerText();
        check(editorContent.includes('alpha changed'), `CodeMirror editor did not load file content: ${JSON.stringify(editorContent)}`);
        const editingActions = await openPreviewMenu();
        const editingActionLabels = (await editingActions.locator('.ui-context-menu-item-label').allInnerTexts())
            .map(label => label.trim());
        check(editingActionLabels.some(label => /^(Save|保存)$/.test(label))
            && editingActionLabels.some(label => /^(Cancel|取消)$/.test(label)),
            `workspace editing context menu is missing Save/Cancel: ${JSON.stringify(editingActionLabels)}`);
        await page.keyboard.press('Escape');
        await editingActions.waitFor({ state: 'hidden', timeout: 3000 });
        await page.locator('agent-web-code-editor .cm-content').click();
        await page.keyboard.press('End');
        await page.keyboard.type('x');
        await page.waitForFunction(() => (document.querySelector('agent-web-code-editor .cm-content')?.textContent || '').includes('x'),
            undefined, { timeout: 3000 });
        await page.keyboard.press('Escape');
        await page.waitForSelector('agent-web-code-editor', { state: 'detached', timeout: 5000 });
        await page.waitForSelector('agent-web-code-preview .cm-editor', { timeout: 15_000 });
        check(await page.locator('agent-web-code-preview .cm-content').getAttribute('contenteditable') === 'false',
            'workspace preview did not return to the read-only CodeMirror view after cancel');
        const previewAfterCancel = await page.locator('.agent-web-workspace-preview').innerText();
        check(previewAfterCancel.includes('alpha changed') && !previewAfterCancel.includes('alpha changedx'),
            'cancelling the CodeMirror edit did not restore the file preview');
        // Closing a dirty workspace editor tab asks before discarding the draft.
        await selectPreviewAction(/^(Edit|编辑)$/);
        await page.waitForSelector('agent-web-code-editor .cm-editor', { timeout: 15_000 });
        await page.locator('agent-web-code-editor .cm-content').click();
        await page.keyboard.press('End');
        await page.keyboard.type('z');
        await page.waitForFunction(() => (document.querySelector('agent-web-code-editor .cm-content')?.textContent || '').includes('z'),
            undefined, { timeout: 3000 });
        await page.locator('.agent-web-workspace-editor-tab.is-active .agent-web-workspace-editor-tab-close').click({ force: true });
        const closeConfirm = page.locator('.agent-web-workspace-close-confirm');
        await closeConfirm.waitFor({ state: 'visible', timeout: 3000 });
        const closeConfirmText = await closeConfirm.innerText();
        check(closeConfirmText.includes('README.md')
            && await closeConfirm.locator('button').count() === 3
            && await page.locator('.agent-web-workspace-editor-tabs .agent-web-workspace-editor-tab').count() === 1,
            `dirty workspace tab close did not ask before discarding: ${JSON.stringify(closeConfirmText)}`);
        await closeConfirm.locator('button').filter({ hasText: /^(Cancel|取消)$/ }).click();
        await closeConfirm.waitFor({ state: 'hidden', timeout: 3000 });
        check(await page.locator('agent-web-code-editor .cm-editor').count() === 1,
            'cancelling dirty tab close did not keep the CodeMirror editor open');
        await page.locator('agent-web-code-editor .cm-content').click();
        await page.keyboard.press('Escape');
        await page.waitForSelector('agent-web-code-editor', { state: 'detached', timeout: 5000 });
        await page.waitForSelector('agent-web-code-preview .cm-editor', { timeout: 15_000 });
        // Tree rows expose Rename/Move/Delete through the shared context menu;
        // directory actions target the row itself while files also offer Open.
        const treeSrcRow = page.locator('.agent-web-workspace-row[data-workspace-path$="/src"]').first();
        await treeSrcRow.click({ button: 'right' });
        const treeMenu = page.locator('.ui-context-menu:visible');
        await treeMenu.waitFor({ state: 'visible', timeout: 5000 });
        const treeMenuLabels = (await treeMenu.locator('.ui-context-menu-item').allInnerTexts()).map(label => label.trim());
        check(treeMenuLabels.filter(label => /^(Rename|重命名)$/.test(label)).length === 1
            && treeMenuLabels.filter(label => /^(Move|移动)$/.test(label)).length === 1
            && treeMenuLabels.filter(label => /^(Delete|删除)$/.test(label)).length === 1
            && treeMenuLabels.filter(label => /^(Open|打开)$/.test(label)).length === 0,
            `workspace directory context menu actions are incomplete: ${JSON.stringify(treeMenuLabels)}`);
        await treeMenu.locator('.ui-context-menu-item').filter({ hasText: /^(Rename|重命名)$/ }).click();
        const treeRenameStrip = page.locator('.agent-web-workspace-inline:visible');
        await treeRenameStrip.waitFor({ state: 'visible', timeout: 5000 });
        const treeRenameValue = await treeRenameStrip.locator('input').inputValue();
        check(treeRenameValue.endsWith('/src'),
            `tree row rename was not prefilled with its path: ${JSON.stringify(treeRenameValue)}`);
        await treeRenameStrip.locator('button').last().click();
        await treeRenameStrip.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => undefined);
        check(await page.locator('.agent-web-workspace-inline:visible').count() === 0,
            'cancelling tree row rename left the inline form open');

        const treeFileRow = page.locator('.agent-web-workspace-row[data-workspace-path$="/README.md"]').first();
        await treeFileRow.click({ button: 'right' });
        const treeFileMenu = page.locator('.ui-context-menu:visible');
        await treeFileMenu.waitFor({ state: 'visible', timeout: 5000 });
        const treeFileMenuLabels = (await treeFileMenu.locator('.ui-context-menu-item-label').allInnerTexts())
            .map(label => label.trim());
        check(treeFileMenuLabels.filter(label => /^(Open|打开)$/.test(label)).length === 1
            && treeFileMenuLabels.some(label => /^(Edit|编辑)$/.test(label))
            && treeFileMenuLabels.some(label => /^(View diff|查看 diff)$/.test(label))
            && !treeFileMenuLabels.some(label => /^(New file|New folder|新建文件|新建文件夹)$/.test(label)),
            `workspace file context menu actions are incomplete or still include create actions: ${JSON.stringify(treeFileMenuLabels)}`);
        await page.keyboard.press('Escape');
        await treeFileMenu.waitFor({ state: 'hidden', timeout: 3000 });
        // Tree rows expose ARIA tree semantics, a roving tab stop, arrow/Home/End
        // navigation and Shift+F10 context menu access with focus restoration.
        const treeRole = page.locator('.agent-web-workspace-tree [role="tree"]').first();
        check(await treeRole.count() === 1, 'workspace tree viewport is missing role=tree');
        const treeRows = page.locator('.agent-web-workspace-rows .agent-web-workspace-row[role="treeitem"]');
        const treeRowPaths = await treeRows.evaluateAll(els => els.map(el => el.getAttribute('data-workspace-path')));
        check(treeRowPaths.length >= 2 && treeRowPaths.every(Boolean),
            `workspace tree rows are missing treeitem paths: ${JSON.stringify(treeRowPaths)}`);
        const treeRowLevels = await treeRows.evaluateAll(els => els.map(el => Number(el.getAttribute('aria-level'))));
        check(treeRowLevels[0] === 1 && treeRowLevels.every((level, index) => level >= 1 && (index === 0 || level <= treeRowLevels[index - 1] + 1)),
            `workspace tree aria-level sequence is invalid: ${JSON.stringify(treeRowLevels)}`);
        const waitFocusedTreeRow = (path) => page.waitForFunction((target) =>
            document.activeElement?.getAttribute?.('data-workspace-path') === target, path, { timeout: 3000 });
        await waitFocusedTreeRow(treeRowPaths[treeRowPaths.length - 1]);
        check(treeRowPaths[treeRowPaths.length - 1].endsWith('/README.md'),
            `closing the file context menu did not restore focus to its row: ${treeRowPaths[treeRowPaths.length - 1]}`);
        check(await page.locator('.agent-web-workspace-rows .agent-web-workspace-row[tabindex="0"]').count() === 1,
            'workspace tree did not keep a single roving tab stop');
        const readmeTreeSelected = await treeRows.evaluateAll(els =>
            els.find(el => el.getAttribute('data-workspace-path')?.endsWith('/README.md'))?.getAttribute('aria-selected'));
        check(readmeTreeSelected === 'true',
            `workspace tree row aria-selected did not follow the open preview: ${JSON.stringify(readmeTreeSelected)}`);
        await treeRows.first().focus();
        await page.keyboard.press('Home');
        await waitFocusedTreeRow(treeRowPaths[0]);
        await page.keyboard.press('ArrowDown');
        await waitFocusedTreeRow(treeRowPaths[1]);
        await page.keyboard.press('End');
        await waitFocusedTreeRow(treeRowPaths[treeRowPaths.length - 1]);
        await page.keyboard.press('ArrowUp');
        await waitFocusedTreeRow(treeRowPaths[treeRowPaths.length - 2]);
        // ArrowLeft/ArrowRight collapse and expand a directory row in place.
        const expandableTreeRow = page.locator('.agent-web-workspace-rows .agent-web-workspace-row[aria-expanded]').first();
        const expandableTreePath = await expandableTreeRow.getAttribute('data-workspace-path');
        check(!!expandableTreePath, 'workspace tree has no expandable directory row');
        if (expandableTreePath) {
            const waitExpanded = (open) => page.waitForFunction(({ path, expected }) =>
                [...document.querySelectorAll('.agent-web-workspace-row')]
                    .find(el => el.getAttribute('data-workspace-path') === path)
                    ?.getAttribute('aria-expanded') === expected,
                { path: expandableTreePath, expected: open }, { timeout: 3000 });
            const wasExpanded = await expandableTreeRow.getAttribute('aria-expanded') === 'true';
            await expandableTreeRow.focus();
            await waitFocusedTreeRow(expandableTreePath);
            if (wasExpanded) {
                await page.keyboard.press('ArrowLeft');
                await waitExpanded('false');
                await page.keyboard.press('ArrowRight');
                await waitExpanded('true');
            } else {
                await page.keyboard.press('ArrowRight');
                await waitExpanded('true');
                await page.keyboard.press('ArrowLeft');
                await waitExpanded('false');
            }
        }
        await treeRows.first().focus();
        await waitFocusedTreeRow(treeRowPaths[0]);
        await page.keyboard.press('Shift+F10');
        const treeKeyboardMenu = page.locator('.ui-context-menu:visible');
        await treeKeyboardMenu.waitFor({ state: 'visible', timeout: 5000 });
        check(await treeKeyboardMenu.locator('.ui-context-menu-item').filter({ hasText: /^(Rename|重命名)$/ }).count() === 1,
            'keyboard context menu is missing the Rename action');
        await page.keyboard.press('Escape');
        await treeKeyboardMenu.waitFor({ state: 'hidden', timeout: 3000 });
        await waitFocusedTreeRow(treeRowPaths[0]);
        await treeRows.first().focus();
        await waitFocusedTreeRow(treeRowPaths[0]);
        await page.keyboard.press('r');
        await waitFocusedTreeRow(treeRowPaths[treeRowPaths.length - 1]);
        const changesMenu = await openWorkspaceTreeMenu(page);
        await selectWorkspaceMenuAction(changesMenu, /^(Changes|变更)$/);
        await page.waitForSelector('.agent-web-workspace-diff-group', { timeout: 5000 });
        const diffGroup = page.locator('.agent-web-workspace-diff-group').first();
        check(await diffGroup.locator('.ui-collapsible-header').count() === 1,
            'changes diff is not rendered as a collapsible file group');
        check(await diffGroup.locator('.ui-file-icon').count() >= 1,
            'changes diff group header is missing the file icon');
        check(await diffGroup.locator('.ui-diff-changes').count() >= 1,
            'changes diff group header is missing the change counts');
        await diffGroup.locator('.ui-collapsible-header').click();
        await page.waitForFunction(() =>
            document.querySelector('.agent-web-workspace-diff-group')?.getAttribute('data-open') === 'false',
            undefined, { timeout: 3000 });
        check(await diffGroup.locator('.ui-collapsible-content').isHidden(),
            'changes diff group did not collapse');
        await diffGroup.locator('.ui-collapsible-header').click();
        await page.waitForFunction(() =>
            document.querySelector('.agent-web-workspace-diff-group')?.getAttribute('data-open') === 'true',
            undefined, { timeout: 3000 });
        check(await diffGroup.locator('.ui-collapsible-content').isVisible(),
            'changes diff group did not expand again');
        const filesMenu = await openWorkspaceTreeMenu(page);
        await selectWorkspaceMenuAction(filesMenu, /^(Files|文件)$/);
        await page.waitForTimeout(150);
        const closeMenu = await openWorkspaceTreeMenu(page);
        await selectWorkspaceMenuAction(closeMenu, /^(Close tab|关闭标签页)$/);
        await page.waitForSelector('.agent-web-workspace', { state: 'hidden', timeout: 3000 }).catch(() => undefined);
        const domNodes = await page.evaluate(() => document.querySelectorAll('*').length);
        check(domNodes < 20000, `session DOM has ${domNodes} nodes (budget 20000)`);
        await capture(page, 'session-1440');

        // Workspace editor tabs persist per workspace in ui.json and restore
        // relative open paths plus the active file after a page reload.
        await page.locator('.agent-web-more').click();
        await page.locator('.agent-web-session-menu button').filter({ hasText: /Workspace files|工作区文件/ }).first().click();
        await page.waitForSelector('.agent-web-workspace', { timeout: 5000 });
        await page.waitForFunction(() =>
            [...document.querySelectorAll('.agent-web-workspace-editor-tab')].some(tab => tab.textContent?.includes('README.md')),
            undefined, { timeout: 5000 });
        const reopenAppRow = page.locator('.agent-web-workspace-row[data-workspace-path$="/src/app.ts"]').first();
        await reopenAppRow.waitFor({ state: 'visible', timeout: 5000 });
        const appTabSaved = page.waitForResponse(response => response.url().includes('/rpc')
            && (response.request().postData() || '').includes('"editorTabs"'), { timeout: 5000 }).catch(() => undefined);
        await reopenAppRow.click();
        await page.waitForFunction(() =>
            [...document.querySelectorAll('.agent-web-workspace-editor-tab')].some(tab => tab.textContent?.includes('app.ts')),
            undefined, { timeout: 5000 });
        await appTabSaved;
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('textarea.agent-input', { timeout: 45_000 });
        await page.locator('.agent-web-more').click();
        await page.locator('.agent-web-session-menu button').filter({ hasText: /Workspace files|工作区文件/ }).first().click();
        await page.waitForSelector('.agent-web-workspace', { timeout: 5000 });
        await page.waitForFunction(() => {
            const tabs = [...document.querySelectorAll('.agent-web-workspace-editor-tab')];
            return tabs.length === 2
                && tabs.some(tab => tab.textContent?.includes('app.ts'))
                && tabs.some(tab => tab.textContent?.includes('README.md'))
                && tabs.some(tab => tab.classList.contains('is-active') && tab.textContent?.includes('app.ts'));
        }, undefined, { timeout: 10_000 });
        check(true, 'workspace editor tabs did not restore after reload');
        await page.waitForFunction(() =>
            (document.querySelector('.agent-web-workspace-preview')?.textContent || '').includes('export const x = 2;'),
            undefined, { timeout: 10_000 });
        // Context workbench view: ECharts usage and growth charts fed by the
        // live prompt budget, with Raw switching to the JSON projection.
        const reviewToggleIcon = page.locator('.agent-web-header-split .ui-split-button-action .tsdi-icon[data-icon="layout-right"]');
        check(await reviewToggleIcon.count() === 1, 'header review toggle is missing the layout-right icon');
        check(await page.locator('.agent-web-header-split .ui-split-button-label').count() === 0,
            'header review toggle still renders a text label');
        const contextButton = page.locator('.agent-web-workbench-activity-button')
            .filter({ has: page.locator('.tsdi-icon[data-icon="context"]') }).first();
        check(await contextButton.count() === 1, 'context workbench activity button is missing');
        if (await contextButton.count() === 1) {
            const usageTrigger = page.locator('.agent-web-header-meta .composer-meta-window').first();
            check(await usageTrigger.count() === 1, 'header context usage trigger is missing');
            if (await usageTrigger.count() === 1) {
                await usageTrigger.click();
                await page.waitForSelector('.composer-meta-usage-menu', { timeout: 5000 });
                const usageMenu = await page.evaluate(() => {
                    const menu = document.querySelector('.composer-meta-usage-menu');
                    const value = cls => (menu?.querySelector(cls)?.textContent || '').trim();
                    return {
                        text: menu?.textContent || '',
                        tokens: value('.composer-meta-usage-tokens'),
                        cost: value('.composer-meta-usage-cost'),
                        context: value('.composer-meta-usage-context'),
                        view: value('.composer-meta-usage-view')
                    };
                });
                check(/Tokens|Token/.test(usageMenu.text) && /Cost|费用/.test(usageMenu.text) && /Context used|上下文占比/.test(usageMenu.text),
                    'usage popover rows are incomplete: ' + JSON.stringify(usageMenu));
                check(usageMenu.tokens.length > 0 && usageMenu.context.length > 0 && usageMenu.cost.length > 0,
                    'usage popover values are missing: ' + JSON.stringify(usageMenu));
                check(/View context usage|查看上下文用量/.test(usageMenu.view),
                    'usage popover view action is missing: ' + JSON.stringify(usageMenu.view));
                await page.locator('.composer-meta-usage-menu .composer-meta-usage-view').click();
            } else {
                await contextButton.click();
            }
            await page.waitForSelector('[data-context-view="true"]', { timeout: 5000 });
            await page.waitForFunction(() =>
                document.querySelectorAll('[data-context-view="true"] .agent-web-context-chart svg').length >= 4,
                undefined, { timeout: 10_000 }).catch(() => undefined);
            const contextView = await page.evaluate(() => {
                const panel = document.querySelector('[data-context-view="true"]');
                const stat = id => (panel?.querySelector(`[data-context-stat="${id}"]`)?.textContent || '').replace(/\s+/g, ' ').trim();
                return {
                    text: panel?.textContent || '',
                    charts: panel?.querySelectorAll('.agent-web-context-chart svg').length || 0,
                    rows: panel?.querySelectorAll('[data-context-category]').length || 0,
                    rowIcons: panel?.querySelectorAll('[data-context-category] .tsdi-icon').length || 0,
                    setup: panel?.querySelectorAll('[data-context-setup]').length || 0,
                    statCount: panel?.querySelectorAll('[data-context-stats="true"] [data-context-stat]').length || 0,
                    sessionStat: stat('session'),
                    messagesStat: stat('messages'),
                    limitStat: stat('limit'),
                    cacheTokensStat: stat('cache-tokens'),
                    sessionCreatedStat: stat('session-created'),
                    lastActivityStat: stat('last-activity'),
                    breakdownRows: panel?.querySelectorAll('[data-context-breakdown="true"] .agent-web-context-breakdown-row').length || 0,
                    breakdownText: (panel?.querySelector('[data-context-breakdown="true"]')?.textContent || '').trim(),
                    mapExists: !!panel?.querySelector('[data-context-map="true"]'),
                    mapText: (panel?.querySelector('[data-context-map="true"]')?.textContent || '').trim(),
                    mapCharts: panel?.querySelectorAll('[data-context-map="true"] .agent-web-context-chart svg').length || 0,
                    systemPromptExists: !!panel?.querySelector('[data-context-system-prompt="true"]'),
                    systemPromptText: (panel?.querySelector('[data-context-system-prompt="true"]')?.textContent || '').trim(),
                    rawMessages: panel?.querySelectorAll('[data-context-raw-messages="true"] .agent-web-context-raw-message').length || 0,
                    rawSectionText: (panel?.querySelector('[data-context-raw-messages="true"]')?.textContent || '').trim(),
                    percent: (panel?.querySelector('.agent-web-context-percent')?.textContent || '').trim(),
                    tokens: (panel?.querySelector('.agent-web-context-tokens')?.textContent || '').trim(),
                    cache: (panel?.querySelector('.agent-web-context-cache')?.textContent || '').trim(),
                    cacheHelp: panel?.querySelector('.agent-web-context-cache')?.getAttribute('title') || '',
                    reconcileKind: panel?.getAttribute('data-context-reconcile') || '',
                    tab: (document.querySelector('.agent-web-workbench-tab.is-active')?.textContent || '').trim(),
                    panelDisplay: panel ? getComputedStyle(panel).display : '',
                    componentStyles: Array.from(document.querySelectorAll('style[data-tsdi-component-style]')).map(el => el.textContent || '')
                };
            });
            check(/Context|上下文/.test(contextView.tab), `context tab did not activate: ${JSON.stringify(contextView.tab)}`);
            check(contextView.charts >= 4, `context view is missing ECharts charts (${contextView.charts})`);
            check(contextView.panelDisplay === 'flex', `context panel styleUrls were not installed (@Component styles): ${JSON.stringify(contextView.panelDisplay)}`);
            check(Array.isArray(contextView.componentStyles) && contextView.componentStyles.some(css => css.includes('.agent-web-context-panel')),
                'context panel @Component styleUrls were not installed');
            check(contextView.rows >= 1, 'context view is missing the session breakdown rows');
            check(contextView.rowIcons >= contextView.rows, 'context category rows are missing custom icons');
            check(contextView.statCount === 16, `context stats grid is incomplete (${contextView.statCount})`);
            check(contextView.sessionStat.includes('Parity workbench review'),
                `context session stat is missing the session title: ${JSON.stringify(contextView.sessionStat)}`);
            check(/\d/.test(contextView.messagesStat) && !contextView.messagesStat.includes('—'),
                `context messages stat is malformed: ${JSON.stringify(contextView.messagesStat)}`);
            check(contextView.limitStat.includes('1,048,576'),
                `context limit stat is malformed: ${JSON.stringify(contextView.limitStat)}`);
            check(contextView.cacheTokensStat.includes('118,650') && contextView.cacheTokensStat.includes('/'),
                `context cache token stat is malformed: ${JSON.stringify(contextView.cacheTokensStat)}`);
            check(!contextView.sessionCreatedStat.endsWith('—') && !contextView.lastActivityStat.endsWith('—'),
                `context timestamps are missing: ${JSON.stringify({ created: contextView.sessionCreatedStat, activity: contextView.lastActivityStat })}`);
            check(contextView.breakdownRows >= 1 && /Context Breakdown|上下文拆分/.test(contextView.breakdownText),
                `context role breakdown is missing: ${JSON.stringify(contextView.breakdownText)}`);
            check(contextView.mapExists && contextView.mapCharts >= 1 && /Context Map|上下文映射/.test(contextView.mapText),
                `context proportional map is missing: ${JSON.stringify(contextView.mapText)}`);
            check(contextView.systemPromptExists && /System prompt|系统提示词/.test(contextView.systemPromptText),
                `context system prompt section is missing: ${JSON.stringify(contextView.systemPromptText)}`);
            check(contextView.rawMessages >= 2 && /Raw messages|原始消息/.test(contextView.rawSectionText),
                `context raw messages list is missing: ${JSON.stringify(contextView.rawSectionText.slice(0, 120))}`);
            check(/\d+(\.\d+)?%/.test(contextView.percent) && /\d/.test(contextView.tokens) && contextView.tokens.includes('/'),
                `context summary is malformed: ${JSON.stringify(contextView)}`);
            check(/Cache hit|缓存命中/.test(contextView.cache), `context cache hit label is missing: ${JSON.stringify(contextView.cache)}`);
            check(/Share of input tokens served from cache|缓存命中的输入 token 占比/.test(contextView.cacheHelp),
                `context cache help tooltip is missing: ${JSON.stringify(contextView.cacheHelp)}`);
            const firstRawToggle = page.locator('[data-context-raw-messages="true"] .agent-web-context-raw-row').first();
            check(await firstRawToggle.getAttribute('aria-expanded') === 'false',
                'context raw message row should start collapsed');
            await firstRawToggle.click();
            await page.waitForSelector('[data-context-raw-messages="true"] .agent-web-context-raw-message-body', { timeout: 5000 });
            const rawMessageJson = await page.locator('[data-context-raw-messages="true"] .agent-web-context-raw-message-body').first().innerText();
            check(rawMessageJson.includes('"role"') && rawMessageJson.includes('"content"'),
                `context raw message body is malformed: ${rawMessageJson.slice(0, 120)}`);
            await firstRawToggle.click();
            await page.waitForSelector('[data-context-raw-messages="true"] .agent-web-context-raw-message-body', { state: 'detached', timeout: 5000 });
            await page.locator('.agent-web-context-raw-toggle').click();
            await page.waitForSelector('[data-context-view="true"] .agent-web-context-raw-body pre', { timeout: 5000 });
            check((await page.locator('.agent-web-context-raw-body pre').innerText()).includes('"usedTokens"'),
                'context Raw toggle did not show the JSON projection');
            await page.locator('.agent-web-context-raw-toggle').click();
            await page.waitForSelector('[data-context-view="true"] .agent-web-context-raw-body', { state: 'detached', timeout: 5000 });

            // Context interactions: clicking rows/map tiles selects a source
            // bucket (dims the rest), clicking again clears; the chart tooltip
            // is appended to body with the themed agent-web-context-tooltip class.
            const categoryRows = page.locator('[data-context-view="true"] [data-context-category]');
            const categoryRowCount = await categoryRows.count();
            check(categoryRowCount >= 1, 'context session rows are missing for selection check');
            if (categoryRowCount >= 1) {
                const firstCategory = categoryRows.first();
                const firstCategoryId = await firstCategory.getAttribute('data-context-category');
                await firstCategory.click();
                await page.waitForFunction(
                    id => document.querySelector('[data-context-view="true"]')?.getAttribute('data-context-selected') === id,
                    firstCategoryId, { timeout: 5000 }
                ).catch(() => undefined);
                check(await page.locator('[data-context-view="true"]').getAttribute('data-context-selected') === firstCategoryId,
                    'clicking a context category row did not select it');
                check(await firstCategory.evaluate(el => el.classList.contains('is-selected')),
                    'selected context category row lacks the selected style');
                if (await page.locator(`[data-context-view="true"] [data-context-items="${firstCategoryId}"]`).count() >= 1) {
                    const drillItems = await page.locator(`[data-context-view="true"] [data-context-items="${firstCategoryId}"] .agent-web-context-drilldown-item`).count();
                    check(drillItems >= 1, 'selected context category drilldown items are missing');
                    const focusableDrill = page.locator(`[data-context-view="true"] [data-context-items="${firstCategoryId}"] .agent-web-context-drilldown-item[title]`).first();
                    if (await focusableDrill.count()) {
                        await focusableDrill.click();
                        const focusedRaw = await page.waitForSelector(
                            '[data-context-raw-messages="true"] .agent-web-context-raw-message.is-focused',
                            { timeout: 5000 }
                        ).catch(() => null);
                        check(!!focusedRaw, 'clicking a context drilldown item did not focus its raw message');
                        const focusedExpanded = await focusedRaw?.evaluate(el =>
                            !!el.querySelector('.agent-web-context-raw-message-body')
                        ).catch(() => false);
                        check(focusedExpanded, 'focused raw message did not expand its JSON body');
                    }
                }
                if (categoryRowCount >= 2) {
                    check(await categoryRows.nth(1).evaluate(el => el.classList.contains('is-dimmed')),
                        'non-selected context category rows were not dimmed');
                }
                await firstCategory.click();
                await page.waitForFunction(
                    () => (document.querySelector('[data-context-view="true"]')?.getAttribute('data-context-selected') || '') === '',
                    undefined, { timeout: 5000 }
                ).catch(() => undefined);
                check(await page.locator('[data-context-view="true"]').getAttribute('data-context-selected') === '',
                    'clicking the selected context category row did not clear the filter');
            }
            const mapChart = page.locator('[data-context-map="true"] .agent-web-context-chart').first();
            await mapChart.scrollIntoViewIfNeeded();
            const mapBox = await mapChart.boundingBox();
            if (mapBox) {
                const mapX = mapBox.x + mapBox.width * 0.35;
                const mapY = mapBox.y + mapBox.height * 0.45;
                await page.mouse.move(mapX, mapY);
                await page.waitForSelector('.agent-web-context-tooltip', { timeout: 5000 }).catch(() => undefined);
                const tooltipInfo = await page.evaluate(() => {
                    const el = document.querySelector('.agent-web-context-tooltip');
                    if (!el) return null;
                    const style = getComputedStyle(el);
                    return {
                        parent: el.parentElement?.tagName || '',
                        className: String(el.className || ''),
                        background: style.backgroundColor,
                        color: style.color,
                        text: (el.textContent || '').trim()
                    };
                });
                check(!!tooltipInfo && tooltipInfo.className.includes('agent-web-context-tooltip'),
                    'context chart tooltip is missing the themed class');
                check(!!tooltipInfo && tooltipInfo.parent === 'BODY',
                    'context chart tooltip is not appended to body: ' + JSON.stringify(tooltipInfo?.parent));
                check(!!tooltipInfo && tooltipInfo.background !== 'rgba(0, 0, 0, 0)' && tooltipInfo.background !== 'transparent',
                    'context chart tooltip has no themed background: ' + JSON.stringify(tooltipInfo));
                await page.mouse.click(mapX, mapY);
                await page.waitForFunction(
                    () => !!document.querySelector('[data-context-view="true"]')?.getAttribute('data-context-selected'),
                    undefined, { timeout: 5000 }
                ).catch(() => undefined);
                const chartSelected = await page.locator('[data-context-view="true"]').getAttribute('data-context-selected');
                check(!!chartSelected, 'clicking a context map tile did not select a category');
                await page.mouse.click(mapX, mapY);
                await page.waitForFunction(
                    () => (document.querySelector('[data-context-view="true"]')?.getAttribute('data-context-selected') || '') === '',
                    undefined, { timeout: 5000 }
                ).catch(() => undefined);
                check(!(await page.locator('[data-context-view="true"]').getAttribute('data-context-selected')),
                    'clicking the selected context map tile again did not clear the filter');
                await page.mouse.move(4, 4);
            }
        }
        await page.locator('.agent-web-workbench-activity-button.is-close').click();
        await page.locator('.agent-web-workbench').waitFor({ state: 'hidden', timeout: 5000 });

        // Large clipboard text must collapse to the shared `[Pasted ~N lines]`
        // placeholder in the real browser composer (same draft as the TUI).
        const pasteInput = page.locator('textarea.agent-input');
        await pasteInput.click();
        await page.keyboard.insertText('alpha\nbeta\ngamma\ndelta');
        await page.waitForTimeout(120);
        const pastedValue = await pasteInput.inputValue();
        check(/\bPasted\b/.test(pastedValue) && pastedValue.includes('4') && !pastedValue.includes('alpha'),
            `web composer did not compress a large paste: ${JSON.stringify(pastedValue)}`);
        // Pasting the same text again expands the placeholder in place.
        await page.keyboard.insertText('alpha\nbeta\ngamma\ndelta');
        await page.waitForTimeout(120);
        const expandedValue = await pasteInput.inputValue();
        check(expandedValue.includes('alpha') && !expandedValue.includes('Pasted'),
            `re-pasting did not expand the placeholder: ${JSON.stringify(expandedValue)}`);
        await pasteInput.fill('');

        // Image attachments show the image itself in the composer chip, not
        // just a file name; the same chip still removes the pending file. Use
        // the real intake picker (a hidden file input) so validation/FileReader
        // runs exactly like a user-picked file.
        const picker = page.locator('input.agent-web-attachment-picker');
        await picker.setInputFiles({
            name: 'thumb.png',
            mimeType: 'image/png',
            buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
        });
        const attachmentThumb = page.locator('.input-attachment-thumb');
        await attachmentThumb.waitFor({ state: 'visible', timeout: 5000 });
        const thumbSource = await attachmentThumb.getAttribute('src');
        check(String(thumbSource || '').startsWith('data:image/png'),
            `web composer attachment thumb has no image data: ${JSON.stringify(thumbSource)}`);
        await page.locator('.input-attachment').first().click();
        await attachmentThumb.waitFor({ state: 'detached', timeout: 5000 });

        const projectDialogInput = page.locator('textarea.agent-input');
        await projectDialogInput.click();
        await projectDialogInput.fill('/project settings');
        await projectDialogInput.press('Enter');
        const projectDialog = page.locator('.project-settings-panel');
        await projectDialog.waitFor({ state: 'visible', timeout: 10_000 });
        // Rows are loaded through `workspace.info`; wait for the shared schema
        // projection instead of racing the redundant open animation.
        await page.waitForFunction(() => document.querySelectorAll('.project-settings-row').length === 4,
            { timeout: 10_000 });
        check(await page.locator('.project-settings-row').count() === 4,
            'web /project settings dialog does not render the shared four fields');
        check((await projectDialog.innerText()).includes('Project name'),
            'web /project settings dialog is missing the project name label');
        // The console hides panels via an ancestor class rather than unmounting
        // them, so assert visibility instead of DOM detachment.
        await page.keyboard.press('Escape');
        await projectDialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(async () => {
            await page.keyboard.press('Escape');
            await projectDialog.waitFor({ state: 'hidden', timeout: 5000 });
        });
        check(!(await projectDialog.isVisible()), 'Escape did not close the web /project settings dialog');

    }

    // Settings routes reuse the same console surface; a missing mount means the
    // routed shell regressed independently of the session view.
    await page.goto(`${baseUrl}/settings`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForSelector('.agent-console', { timeout: 30_000 }).catch(() => undefined);
    await page.waitForSelector('.settings-page', { timeout: 20_000 }).catch(() => undefined);
    await page.waitForTimeout(800);
    check(await page.locator('.agent-console').count() === 1, 'settings console did not mount');
    check(await page.locator('.agent-web-settings-page [data-settings-page]').count() === 1,
        'settings page is not mounted in the standalone route surface');
    check(await page.locator('.settings-page').evaluate(el => !el.closest('.agent-console') && getComputedStyle(el).position === 'static'),
        'settings page still overlays the console instead of using its own navigation surface');
    check(!(await page.locator('.agent-web-settings-bootstrap').isVisible()),
        'settings bootstrap console is visible under the settings page');
    await capture(page, 'settings-1440');
    const settingsChrome = await page.evaluate(() => {
        const pageElement = document.querySelector('.settings-page');
        const sections = Array.from(pageElement?.querySelectorAll('.settings-page-sections .ui-button') || []);
        return {
            sidebar: !!pageElement?.querySelector('.settings-page-sidebar'),
            main: !!pageElement?.querySelector('.settings-page-main'),
            icons: sections.map(button => button.querySelector('.tsdi-icon')?.getAttribute('data-icon') || ''),
            iconSizes: sections.map(button => Math.round(button.querySelector('.tsdi-icon')?.getBoundingClientRect().width || 0)),
            back: (pageElement?.querySelector('.settings-page-close')?.textContent || '').trim(),
            description: (pageElement?.querySelector('.settings-page-description')?.textContent || '').trim()
        };
    });
    check(settingsChrome.sidebar && settingsChrome.main, 'settings page is missing its sidebar/content columns');
    check(settingsChrome.icons.length >= 7 && settingsChrome.icons.every(Boolean),
        `settings sections are missing icons: ${JSON.stringify(settingsChrome.icons)}`);
    const expectedSettingsIcons = ['sliders', 'sparkles', 'shield', 'users', 'mcp', 'puzzle', 'graduation-cap', 'hook', 'keyboard', 'database'];
    check(JSON.stringify(settingsChrome.icons) === JSON.stringify(expectedSettingsIcons),
        `settings section icons are not mapped as expected: ${JSON.stringify(settingsChrome.icons)}`);
    check(settingsChrome.iconSizes.length >= 7 && settingsChrome.iconSizes.every(size => size >= 13),
        `settings section icons render too small: ${JSON.stringify(settingsChrome.iconSizes)}`);
    check(/Back to app|返回应用/.test(settingsChrome.back),
        `settings page back action is missing: ${JSON.stringify(settingsChrome.back)}`);
    check(settingsChrome.description.length > 0, 'settings page is missing the active section description');

    // Choice rows (language, activity, transcript window, page size) own a
    // native select on the routed page: they must not open a terminal dialog.
    const choiceRow = page.locator('[data-settings-row="transcriptWindow"]');
    const choiceSelect = choiceRow.locator('select.settings-page-select');
    check(await choiceSelect.count() === 1, 'settings choice row is not a native select');
    check(await choiceRow.locator('.ui-button').count() === 0, 'settings choice row still renders a dialog button');
    if (await choiceSelect.count() === 1) {
        const choiceOptions = await choiceSelect.locator('option').count();
        check(choiceOptions === 4, `settings transcript-window select has ${choiceOptions} options`);
        await choiceSelect.selectOption('80');
        await page.waitForTimeout(400);
        const pickedValue = await page.locator('[data-settings-row="transcriptWindow"] select').inputValue();
        check(pickedValue === '80', `settings select did not keep the picked value (${pickedValue})`);
        check(await page.locator('.settings-page').isVisible(), 'picking a select option closed the settings page');
        // Restore the fixture default so the breakpoint baselines stay stable.
        await page.locator('[data-settings-row="transcriptWindow"] select').selectOption('40');
        await page.waitForTimeout(400);
    }

    // Model row is a native select in the Model section (configured profiles
    // plus the live provider catalog), applied without leaving the page.
    const modelTab = page.locator('.settings-page-sections .ui-button')
        .filter({ hasText: /Model|模型/ }).first();
    check(await modelTab.count() === 1, 'settings page is missing the Model section');
    if (await modelTab.count() === 1) {
        await modelTab.click();
        await page.waitForSelector('[data-settings-row="model"] select.settings-page-select', { timeout: 10_000 }).catch(() => undefined);
        await page.waitForFunction(() => {
            const select = document.querySelector('[data-settings-row="model"] select.settings-page-select');
            return !!select && select.options.length > 0 && !!select.value;
        }, undefined, { timeout: 10_000 }).catch(() => undefined);
        const modelSelect = page.locator('[data-settings-row="model"] select.settings-page-select');
        check(await modelSelect.count() === 1, 'model row is not a native select');
        if (await modelSelect.count() === 1) {
            const info = await modelSelect.evaluate(select => ({
                value: select.value,
                options: Array.from(select.options).map(option => option.value)
            }));
            check(!!info.value && info.options.includes(info.value),
                `model select has no matching selected option: ${JSON.stringify(info)}`);
        }
        const fastSelect = page.locator('[data-settings-row="fast"] select.settings-page-select');
        check(await fastSelect.count() === 1, 'fast/strong profile row is not a native select');
        if (await fastSelect.count() === 1) {
            const info = await fastSelect.evaluate(select => ({
                value: select.value,
                options: Array.from(select.options).map(option => option.value)
            }));
            check(!info.options.length || info.options.includes(info.value),
                `fast select has no matching selected option: ${JSON.stringify(info)}`);
        }
    }

    // Keybinds are editable in place: Change starts a capture and Esc cancels
    // it without closing the page; a terminal overlay is no longer needed.
    const keybindsTab = page.locator('.settings-page-sections .ui-button')
        .filter({ hasText: /Keybinds|快捷键/ }).first();
    check(await keybindsTab.count() === 1, 'settings page is missing the Keybinds section');
    if (await keybindsTab.count() === 1) {
        await keybindsTab.click();
        await page.waitForSelector('.settings-page-keybinds', { timeout: 10_000 }).catch(() => undefined);
        check(await page.locator('.settings-page-keybinds').count() === 1,
            'keybinds section did not render its card');
        const keybindRowsBefore = await page.locator('.settings-keybind').count();
        check(keybindRowsBefore > 10, `keybinds card listed only ${keybindRowsBefore} bindings`);
        if (keybindRowsBefore > 10) {
            const settingsSearch = page.locator('.settings-page-search input').first();
            await settingsSearch.fill('ctrl+p');
            await page.waitForFunction(before => {
                const rows = document.querySelectorAll('.settings-keybind');
                return rows.length > 0 && rows.length < before && !!document.querySelector('.settings-page-keybinds');
            }, keybindRowsBefore, { timeout: 20_000 });
            check(await page.locator('.settings-page .ui-empty').count() === 0,
                'keybind search left the settings empty state visible');
            await settingsSearch.fill('');
            await page.waitForFunction(before => document.querySelectorAll('.settings-keybind').length === before,
                keybindRowsBefore, { timeout: 30_000 });
        }
        const changeBinding = page.locator('.settings-keybind-controls .ui-button').first();
        check(await changeBinding.count() === 1, 'keybinds card is missing the change control');
        check(await page.locator('.settings-keybinds-reset').count() === 1,
            'keybinds card is missing the reset action');
        check(await page.locator('[data-settings-row="keybindsReset"]').count() === 0,
            'web page still renders the legacy keybindsReset action row');
        if (await changeBinding.count() === 1) {
            await changeBinding.click();
            await page.waitForSelector('.settings-keybind-recording', { timeout: 5_000 }).catch(() => undefined);
            check(await page.locator('.settings-keybind-recording').count() === 1,
                'keybind change did not start recording');
            await page.keyboard.press('Escape');
            await page.waitForTimeout(250);
            check(await page.locator('.settings-page').isVisible(),
                'Esc during key capture closed the settings page');
            check(await page.locator('.settings-keybind-recording').count() === 0,
                'Esc did not cancel key binding capture');
        }
    }

    // Workspace trust card: grant then revoke through `project.trust`
    // (two-click danger confirms), keeping the permissions row in sync.
    const permissionsTab = page.locator('.settings-page-sections .ui-button')
        .filter({ hasText: /Permissions|权限/ }).first();
    check(await permissionsTab.count() === 1, 'settings page is missing the Permissions section');
    if (await permissionsTab.count() === 1) {
        await permissionsTab.click();
        await page.waitForSelector('.settings-page-trust', { timeout: 10_000 }).catch(() => undefined);
        check(await page.locator('[data-settings-row="approvalRules"]').count() === 0,
            'web page still renders the legacy approvalRules action row');
        check(await page.locator('[data-settings-row="sessionApprovalRules"]').count() === 0,
            'web page still renders the legacy sessionApprovalRules action row');
        const trustCard = page.locator('.settings-page-trust');
        check(await trustCard.count() === 1, 'permissions card is missing workspace trust');
        // Approval rules are edited in place (workspace + session scopes); the
        // browser must not fall back to the terminal picker for this section.
        const rulesCard = page.locator('[data-settings-approval-scope="workspace"]');
        check(await rulesCard.count() === 1, 'permissions card is missing the inline approval-rule editor');
        if (await rulesCard.count() === 1) {
            check(await rulesCard.isVisible(), 'approval-rule editor is hidden inside the Permissions section');
            await page.waitForFunction(() => document.querySelectorAll(
                '[data-settings-approval-scope="workspace"] .settings-integration-row.has-controls'
            ).length > 0, undefined, { timeout: 10_000 }).catch(() => undefined);
            const ruleRows = await rulesCard.locator('.settings-integration-row.has-controls').count();
            check(ruleRows >= 1, `approval-rule editor listed ${ruleRows} rules`);
            const addRules = await rulesCard.locator('button').filter({ hasText: /^(Add rule|添加规则)$/ }).count();
            check(addRules === 1, 'approval-rule editor is missing the add control');
            check(await rulesCard.locator('.settings-approval-names').count() === 1,
                'approval-rule editor is missing the optional tool names field');
            check(await rulesCard.locator('.settings-approval-resource').count() === 1,
                'approval-rule editor is missing the optional resource field');
        }
        if (await trustCard.count() === 1) {
            const trustStateNow = (await trustCard.locator('.settings-trust-state').innerText()).trim().toLowerCase();
            check(trustStateNow === 'untrusted', `workspace trust should start untrusted: ${trustStateNow}`);
            await page.locator('.settings-trust-action').click();
            await page.waitForSelector('.settings-trust-action.is-confirming', { timeout: 5_000 }).catch(() => undefined);
            await page.locator('.settings-trust-action.is-confirming').click();
            await page.waitForFunction(() => {
                const card = document.querySelector('.settings-page-trust');
                return !!card && /trusted/i.test(card.querySelector('.settings-trust-state')?.textContent || '')
                    && !/untrusted/i.test(card.querySelector('.settings-trust-state')?.textContent || '')
                    && !!card.querySelector('.settings-trust-untrust');
            }, undefined, { timeout: 15_000 }).catch(() => undefined);
            check((await trustCard.locator('.settings-trust-state').innerText()).trim().toLowerCase() === 'trusted',
                'granting workspace trust did not refresh the card');
            await page.locator('.settings-trust-untrust').click();
            await page.waitForSelector('.settings-trust-untrust.is-confirming', { timeout: 5_000 }).catch(() => undefined);
            await page.locator('.settings-trust-untrust.is-confirming').click();
            await page.waitForFunction(() => {
                const card = document.querySelector('.settings-page-trust');
                return !!card && (card.querySelector('.settings-trust-state')?.textContent || '').trim().toLowerCase() === 'untrusted'
                    && !!card.querySelector('.settings-trust-action');
            }, undefined, { timeout: 15_000 }).catch(() => undefined);
            check((await trustCard.locator('.settings-trust-state').innerText()).trim().toLowerCase() === 'untrusted',
                'revoking workspace trust did not refresh the card');
        }
    }

    // Data & tooling: the resolved runtime config is shown inline from the
    // same projection as /debug-config (model/profile/ui/session).
    const dataTab = page.locator('.settings-page-sections .ui-button')
        .filter({ hasText: /Data & tooling|数据与工具/ }).first();
    check(await dataTab.count() === 1, 'settings page is missing the Data & tooling section');
    if (await dataTab.count() === 1) {
        await dataTab.click();
        await page.waitForSelector('[data-settings-diagnostics]', { timeout: 10_000 }).catch(() => undefined);
        const diagnostics = page.locator('[data-settings-diagnostics]');
        check(await diagnostics.count() === 1, 'data section is missing the resolved runtime config card');
        if (await diagnostics.count() === 1) {
            check(await diagnostics.isVisible(), 'resolved runtime config card is hidden inside the Data section');
            await page.waitForFunction(() => document.querySelectorAll(
                '[data-settings-diagnostics] [data-diagnostic-key]'
            ).length >= 8, undefined, { timeout: 10_000 }).catch(() => undefined);
            const rows = await diagnostics.locator('[data-diagnostic-key]').count();
            check(rows >= 8, `resolved runtime config card listed ${rows} rows`);
            const modelRow = await diagnostics.locator('[data-diagnostic-key="model"]').innerText().catch(() => '');
            check(modelRow.includes('/'), `resolved runtime config model row is malformed: ${JSON.stringify(modelRow)}`);
            const sessionRow = await diagnostics.locator('[data-diagnostic-key="session"]').innerText().catch(() => '');
            check(sessionRow.trim().length > 0, 'resolved runtime config session row is empty');
            // Health checks refresh into the same card from the gateway state.
            await page.waitForSelector('[data-diagnostics-health] .settings-health-row', { timeout: 10_000 }).catch(() => undefined);
            const healthRows = await diagnostics.locator('[data-diagnostics-health] .settings-health-row').count();
            check(healthRows >= 1, `resolved runtime config card listed ${healthRows} health rows`);
            check(await diagnostics.locator('.settings-diagnostics-refresh').count() === 1,
                'resolved runtime config card is missing the refresh action');
        }
        for (const legacyRow of ['debugConfig', 'diagnostics', 'restart']) {
            check(await page.locator(`[data-settings-row="${legacyRow}"]`).count() === 0,
                `web page still renders the legacy ${legacyRow} action row`);
        }
        // Per-toolset schema compaction switches share the Data section.
        await page.waitForSelector('[data-settings-tool-compaction]', { timeout: 10_000 }).catch(() => undefined);
        const compactionCard = page.locator('[data-settings-tool-compaction]');
        check(await compactionCard.count() === 1, 'data section is missing the tool schema compaction card');
        if (await compactionCard.count() === 1) {
            check(await compactionCard.isVisible(), 'tool schema compaction card is hidden inside the Data section');
            const compactionRows = await compactionCard.locator('.settings-tool-compaction-row').count();
            const compactionSwitches = await compactionCard.locator('.settings-tool-compaction-row .ui-switch').count();
            check(compactionSwitches === compactionRows,
                `tool schema compaction card rendered ${compactionRows} rows with ${compactionSwitches} switches`);
            const toolCompactionRows = await compactionCard.locator('.settings-tool-compaction-tool-row').count();
            const toolCompactionSwitches = await compactionCard.locator('.settings-tool-compaction-tool-row .ui-switch').count();
            check(toolCompactionSwitches === toolCompactionRows,
                `tool schema compaction card rendered ${toolCompactionRows} tool rows with ${toolCompactionSwitches} switches`);
        }
    }

    // Flattened integration sections: MCP, Plugins, Skills and Hooks are
    // top-level sidebar sections. Each renders its own card inline (no
    // sub-tabs), using the same tools as the TUI picker.
    const settingsSectionButton = (pattern) => page.locator('.settings-page-sections .ui-button')
        .filter({ hasText: pattern }).first();
    const settingsOnlyGroup = async (kind) => page.evaluate(target => {
        const card = document.querySelector('.settings-page-integrations');
        const visible = selector => {
            const node = card?.querySelector(selector);
            if (!node) return false;
            for (let el = node; el && el !== card; el = el.parentElement) {
                if (getComputedStyle(el).display === 'none') return false;
            }
            return true;
        };
        const groups = ['mcp', 'plugins', 'skills', 'hooks'];
        const state = Object.fromEntries(groups.map(group => [group, visible(`[data-integration-group="${group}"]`)]));
        return state[target] && groups.every(group => group === target || !state[group]);
    }, kind).catch(() => false);

    for (const legacyRow of ['plugins', 'skills', 'hooks', 'mcp']) {
        check(await page.locator(`[data-settings-row="${legacyRow}"]`).count() === 0,
            `web page still renders the legacy ${legacyRow} action row`);
    }

    // MCP servers are listed with an inline editor (same settings.json entries
    // the CLI `mcp add/remove` writes).
    const mcpTab = settingsSectionButton(/MCP/);
    check(await mcpTab.count() === 1, 'settings page is missing the MCP section');
    if (await mcpTab.count() === 1) {
        await mcpTab.click();
        await page.waitForSelector('.settings-page-integrations [data-integration-group="mcp"]', { timeout: 10_000 }).catch(() => undefined);
        check(await settingsOnlyGroup('mcp'), 'MCP section did not isolate its integration card');
        const mcpGroup = page.locator('.settings-page-integrations [data-integration-group="mcp"]');
        check(await mcpGroup.count() === 1, 'MCP section is missing the MCP servers group');
        if (await mcpGroup.count() === 1) {
            const mcpEditor = mcpGroup.locator('.settings-mcp-editor');
            check(await mcpEditor.count() === 1, 'MCP card is missing the inline server editor');
            check(await mcpEditor.locator('select.settings-mcp-transport').count() === 1,
                'MCP editor is missing the transport picker');
            check(await mcpEditor.locator('input.settings-mcp-id').count() === 1,
                'MCP editor is missing the server id field');
            check(await mcpEditor.locator('input.settings-mcp-target').count() === 1,
                'MCP editor is missing the target field');
            for (const selector of [
                'input.settings-mcp-cwd',
                'input.settings-mcp-timeout',
                'select.settings-mcp-auto-reconnect',
                'input.settings-mcp-reconnect-attempts',
                'input.settings-mcp-backoff-base',
                'input.settings-mcp-backoff-max'
            ]) {
                check(await mcpEditor.locator(selector).count() === 1,
                    `MCP editor is missing the advanced field ${selector}`);
            }
            const addServer = mcpEditor.locator('button').filter({ hasText: /^(Add server|添加服务器)$/ }).first();
            check(await addServer.count() === 1, 'MCP editor is missing the add action');
            check(await addServer.isDisabled(), 'MCP add action should wait for an id and target');
        }
    }

    // Plugins: installed portable plugins are listed and can be activated and
    // removed from the card (same `plugins` tool actions as the TUI picker).
    const pluginsTab = settingsSectionButton(/Plugins|插件/);
    check(await pluginsTab.count() === 1, 'settings page is missing the Plugins section');
    if (await pluginsTab.count() === 1) {
        await pluginsTab.click();
        await page.waitForSelector('.settings-page-integrations [data-integration-group="plugins"]', { timeout: 10_000 }).catch(() => undefined);
        check(await settingsOnlyGroup('plugins'), 'Plugins section did not isolate its integration card');
        const pluginRow = page.locator('[data-integration-group="plugins"] .settings-integration-row.has-controls')
            .filter({ hasText: 'Gate demo plugin' }).first();
        check(await pluginRow.count() === 1, 'Plugins section did not list the seeded portable plugin');
        if (await pluginRow.count() === 1) {
            await pluginRow.locator('.settings-integration-controls button').filter({ hasText: /^Details$/ }).first().click();
            await page.waitForSelector('[data-integration-group="plugins"] .settings-integration-plugin-detail', { timeout: 5_000 }).catch(() => undefined);
            const pluginDetail = await page.locator('[data-integration-group="plugins"] .settings-integration-plugin-detail').innerText().catch(() => '');
            check(pluginDetail.includes('Plugin: Gate demo plugin') && pluginDetail.includes('Id: gate-demo'),
                `plugin details did not show the manifest: ${JSON.stringify(pluginDetail)}`);
            await pluginRow.locator('.settings-integration-controls button').filter({ hasText: /^Details$/ }).first().click();
            await page.waitForFunction(() => !document.querySelector('[data-integration-group="plugins"] .settings-integration-plugin-detail'), undefined, { timeout: 5_000 });
            await pluginRow.locator('.settings-integration-controls button').filter({ hasText: /^Activate$/ }).first().click();
            await page.waitForTimeout(500);
            check(await page.locator('.settings-page').isVisible(), 'activating a plugin closed the settings page');
            await pluginRow.locator('.settings-integration-controls button').filter({ hasText: /^Remove$/ }).first().click();
            await page.waitForSelector('.settings-integration-controls button.is-confirming', { timeout: 5_000 }).catch(() => undefined);
            check(await page.locator('.settings-integration-controls button.is-confirming').count() === 1,
                'removing a plugin did not ask for the danger confirmation');
            await page.locator('.settings-integration-controls button.is-confirming').first().click();
            await page.waitForFunction(() => ![...document.querySelectorAll('.settings-integration-name')]
                .some(node => (node.textContent || '').includes('Gate demo plugin')), undefined, { timeout: 15_000 });
            check(await page.locator('.settings-integration-row').filter({ hasText: 'Gate demo plugin' }).count() === 0,
                'the removed plugin is still listed in the Plugins card');
        }
    }

    // Skills load their full instructions through `read_skill` (by name).
    const skillsTab = settingsSectionButton(/Skills|技能/);
    check(await skillsTab.count() === 1, 'settings page is missing the Skills section');
    if (await skillsTab.count() === 1) {
        await skillsTab.click();
        await page.waitForSelector('.settings-page-integrations [data-integration-group="skills"]', { timeout: 10_000 }).catch(() => undefined);
        check(await settingsOnlyGroup('skills'), 'Skills section did not isolate its integration card');
        const skillRow = page.locator('[data-integration-group="skills"] .settings-integration-row.has-controls').first();
        check(await skillRow.count() === 1, 'Skills section did not list any skills');
        if (await skillRow.count() === 1) {
            await skillRow.locator('.settings-integration-controls button').filter({ hasText: /^Details$/ }).first().click();
            await page.waitForSelector('[data-integration-group="skills"] .settings-integration-plugin-detail', { timeout: 5_000 }).catch(() => undefined);
            const skillDetail = await page.locator('[data-integration-group="skills"] .settings-integration-plugin-detail').innerText().catch(() => '');
            check(skillDetail.includes('Skill:') && skillDetail.includes('Content:'),
                `skill details did not show the skill instructions: ${JSON.stringify(skillDetail)}`);
            await skillRow.locator('.settings-integration-controls button').filter({ hasText: /^Details$/ }).first().click();
            await page.waitForFunction(() => !document.querySelector('[data-integration-group="skills"] .settings-integration-plugin-detail'),
                undefined, { timeout: 5_000 });
        }
    }

    // Declared hooks from the CLI root can be trusted in place (two clicks).
    const hooksTab = settingsSectionButton(/Hooks|钩子/);
    check(await hooksTab.count() === 1, 'settings page is missing the Hooks section');
    if (await hooksTab.count() === 1) {
        await hooksTab.click();
        await page.waitForSelector('.settings-page-integrations [data-integration-group="hooks"]', { timeout: 10_000 }).catch(() => undefined);
        check(await settingsOnlyGroup('hooks'), 'Hooks section did not isolate its integration card');
        const hooksGroup = page.locator('[data-integration-group="hooks"]');
        check(await hooksGroup.count() === 1, 'Hooks section is missing the lifecycle hooks group');
        if (await hooksGroup.count() === 1) {
            const hooksBefore = (await hooksGroup.innerText()).toLowerCase();
            check(hooksBefore.includes('untrusted'),
                `seeded root hook is not shown as untrusted: ${JSON.stringify(hooksBefore)}`);
            // The declaration editor renders inline; it only starts a write
            // once a target is typed, so the seeded hooks.json stays untouched.
            const hookEditor = hooksGroup.locator('.settings-hook-editor');
            check(await hookEditor.count() === 1, 'hooks card is missing the inline declaration editor');
            if (await hookEditor.count() === 1) {
                check(await hookEditor.locator('select').count() === 2,
                    'hooks editor is missing the stage/transport pickers');
                check(await hookEditor.locator('input.settings-hook-target').count() === 1,
                    'hooks editor is missing the transport target field');
                check(await hookEditor.locator('input.settings-hook-args').count() === 1,
                    'hooks editor is missing the command arguments field');
                check(await hookEditor.locator('input.settings-hook-cwd').count() === 1,
                    'hooks editor is missing the working directory field');
                const addHook = hookEditor.locator('button').filter({ hasText: /^Add hook$/ }).first();
                check(await addHook.count() === 1, 'hooks editor is missing the add action');
                check(await addHook.isDisabled(), 'hooks add action should wait for a target');
            }
            const trustHooks = hooksGroup.locator('.settings-hooks-trust');
            check(await trustHooks.count() === 1, 'hooks card is missing the trust action');
            if (await trustHooks.count() === 1) {
                await trustHooks.click();
                await page.waitForSelector('.settings-hooks-trust.is-confirming', { timeout: 5_000 }).catch(() => undefined);
                check(await page.locator('.settings-hooks-trust.is-confirming').count() === 1,
                    'trusting hooks did not ask for the danger confirmation');
                await page.locator('.settings-hooks-trust.is-confirming').first().click();
                await page.waitForFunction(() => {
                    const card = document.querySelector('[data-integration-group="hooks"]');
                    if (!card) return false;
                    const text = (card.textContent || '').toLowerCase();
                    return text.includes('trusted') && !text.includes('untrusted') && !card.querySelector('.settings-hooks-trust');
                }, undefined, { timeout: 15_000 }).catch(() => undefined);
                const hooksAfter = (await page.locator('[data-integration-group="hooks"]').innerText()).toLowerCase();
                check(hooksAfter.includes('trusted') && !hooksAfter.includes('untrusted'),
                    `hooks trust state did not refresh: ${JSON.stringify(hooksAfter)}`);
                check(await page.locator('.settings-hooks-trust').count() === 0,
                    'trust hooks action stayed visible after granting trust');
                const untrustHooks = page.locator('.settings-hooks-untrust');
                check(await untrustHooks.count() === 1, 'hooks card is missing the revoke action after trust');
                if (await untrustHooks.count() === 1) {
                    await untrustHooks.click();
                    await page.waitForSelector('.settings-hooks-untrust.is-confirming', { timeout: 5_000 }).catch(() => undefined);
                    await page.locator('.settings-hooks-untrust.is-confirming').click();
                    await page.waitForFunction(() => {
                        const card = document.querySelector('[data-integration-group="hooks"]');
                        if (!card) return false;
                        const text = (card.textContent || '').toLowerCase();
                        return text.includes('untrusted') && !text.includes('trusted ') && !!card.querySelector('.settings-hooks-trust');
                    }, undefined, { timeout: 15_000 }).catch(() => undefined);
                    const hooksRevoked = (await page.locator('[data-integration-group="hooks"]').innerText()).toLowerCase();
                    check(hooksRevoked.includes('untrusted') && !hooksRevoked.split('untrusted').join('').includes('trusted'),
                        `hooks trust state did not refresh after revoking: ${JSON.stringify(hooksRevoked)}`);
                    check(await page.locator('.settings-hooks-trust').count() === 1,
                        'trust hooks action did not return after revoking trust');
                }
            }
        }
    }

    // Extensions menu rows deep-link into the matching flattened section;
    // the legacy section=integrations&extension=... URL keeps resolving.
    await page.goto(`${baseUrl}/settings?section=integrations&extension=skills`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForSelector('.settings-page-integrations [data-integration-group="skills"]', { timeout: 20_000 }).catch(() => undefined);
    const queryFiltered = await settingsOnlyGroup('skills');
    check(queryFiltered, 'settings extension query did not isolate the skills section');
    const activeQuerySection = await page.locator('.settings-page-sections .ui-button[aria-pressed="true"]').innerText().catch(() => '');
    check(/Skills|技能/.test(activeQuerySection), `settings extension query selected the wrong section: ${JSON.stringify(activeQuerySection)}`);

    // Automations route: gateway scheduled jobs render as a list plus an
    // inspector, and pause/resume round-trips through `scheduler.*`.
    await page.goto(`${baseUrl}/automations`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForSelector('.agent-web-automations', { timeout: 20_000 });
    await page.waitForSelector('.agent-web-automation', { timeout: 20_000 }).catch(() => undefined);
    check(await page.locator('.agent-web-automation').count() >= 1,
        'automations page did not list the seeded scheduled job');
    const automationRow = page.locator('.agent-web-automation').filter({ hasText: 'Ping the parity workbench' }).first();
    check(await automationRow.count() === 1, 'automations list is missing the seeded job');
    if (await automationRow.count() === 1) {
        await automationRow.click();
        await page.waitForSelector('.agent-web-automation-detail', { timeout: 5000 });
        const automationDetail = await page.locator('.agent-web-automation-detail').innerText();
        check(automationDetail.includes('Ping the parity workbench'), 'automations inspector does not show the selected prompt');
        check(automationDetail.includes('cron 5,35 * * * *'), 'automations inspector does not show the raw cron expression');
        check(automationDetail.includes('at minute 5, 35 of every hour'),
            'automations inspector is missing the readable schedule');

        // Search filters the list and reports an empty result instead of a blank pane.
        await page.locator('.agent-web-automations-search').fill('no-such-automation');
        await page.waitForFunction(() => document.querySelectorAll('.agent-web-automation').length === 0, undefined, { timeout: 5000 });
        const emptyAutomationsText = await page.locator('.agent-web-automations').innerText();
        // Section labels are uppercase via CSS, and innerText reflects that.
        check(/no automations match this search\./i.test(emptyAutomationsText),
            `automations search did not report an empty result: ${JSON.stringify(emptyAutomationsText)}`);
        await page.locator('.agent-web-automations-search').fill('parity');
        await page.waitForFunction(() => document.querySelectorAll('.agent-web-automation').length === 1, undefined, { timeout: 5000 });

        // Pause, then resume, from the inspector; the label follows gateway state.
        await page.locator('.agent-web-automation').first().click();
        await page.locator('.agent-web-automation-detail button').first().click();
        await page.waitForFunction(() => /Resume/.test(
            document.querySelector('.agent-web-automation-detail button')?.textContent || ''), undefined, { timeout: 10_000 });
        await page.locator('.agent-web-automation-detail button').first().click();
        await page.waitForFunction(() => /^Pause$/.test(
            (document.querySelector('.agent-web-automation-detail button')?.textContent || '').trim()), undefined, { timeout: 10_000 });

        // Create a job from the page: the browser invokes the gateway `schedule` tool.
        await page.locator('.agent-web-automation-new').click();
        await page.waitForSelector('.agent-web-automation-create', { timeout: 5000 });
        const createForm = page.locator('.agent-web-automation-create');
        await createForm.locator('select').first().selectOption('smoke-ws1');
        await createForm.locator('.agent-web-automation-name-input').fill('Smoke named job');
        await createForm.locator('textarea').fill('Created from the automations page');
        await createForm.locator('input[type="number"]').fill('60');
        await createForm.locator('button.is-primary').click();
        await page.waitForFunction(() => !document.querySelector('.agent-web-automation-create'), undefined, { timeout: 15_000 });
        await page.waitForFunction(() => [...document.querySelectorAll('.agent-web-automation-prompt')]
            .some(node => (node.textContent || '').includes('Smoke named job')), undefined, { timeout: 15_000 });
        check(await page.locator('.agent-web-automation').filter({ hasText: 'Smoke named job' }).count() === 1,
            'automations page did not list the job created from the form');
        const createdDetail = await page.locator('.agent-web-automation-detail').innerText();
        check(createdDetail.includes('Smoke named job') && createdDetail.includes('Created from the automations page'),
            'the job created from the form is not selected in the inspector');
        check(createdDetail.includes('interval 1h'),
            `the job created from the form has the wrong schedule: ${JSON.stringify(createdDetail)}`);

        // Edit the job from the inspector: name + prompt + interval persist through the tool.
        await page.locator('.agent-web-automation-detail button').filter({ hasText: /^Edit$/ }).first().click();
        await page.waitForSelector('.agent-web-automation-create', { timeout: 5000 });
        const editForm = page.locator('.agent-web-automation-create');
        await editForm.locator('.agent-web-automation-name-input').fill('Smoke named job edited');
        await editForm.locator('textarea').fill('Created and edited from the automations page');
        await editForm.locator('input[type="number"]').fill('120');
        await editForm.locator('button.is-primary').click();
        await page.waitForFunction(() => !document.querySelector('.agent-web-automation-create'), undefined, { timeout: 15_000 });
        await page.waitForFunction(() => [...document.querySelectorAll('.agent-web-automation-prompt')]
            .some(node => (node.textContent || '').includes('Smoke named job edited')), undefined, { timeout: 15_000 });
        const editedDetail = await page.locator('.agent-web-automation-detail').innerText();
        check(editedDetail.includes('Smoke named job edited') && editedDetail.includes('Created and edited from the automations page'),
            'editing the job did not update the inspector name/prompt');
        check(editedDetail.includes('interval 2h'),
            `editing the job did not update the schedule: ${JSON.stringify(editedDetail)}`);
        // No screenshot baseline here: the inspector prints the next/last run
        // times, which are clock-dependent and would differ between runs.
    }

    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
    mobile.on('pageerror', error => pageErrors.push(`mobile: ${error.message}`));
    await mobile.goto(`${baseUrl}/home`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await mobile.waitForSelector('.agent-web-home', { timeout: 10_000 });
    await mobile.waitForSelector('.home-session', { timeout: 10_000 }).catch(() => undefined);
    let overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 1, `mobile home overflows horizontally by ${overflow}px`);
    await capture(mobile, 'home-390');
    const hasMobileSession = await mobile.locator('.home-session').count() > 0;
    if (baselineDir && !hasMobileSession) failures.push('visual: mobile session fixture is missing');
    if (hasMobileSession) {
        await mobile.locator('.home-session').filter({ hasText: 'Parity workbench review' }).first().click();
        await mobile.waitForSelector('.agent-console', { timeout: 30_000 });
        await mobile.waitForTimeout(1000);
        overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        check(overflow <= 1, `mobile session overflows horizontally by ${overflow}px`);
        const mobileNodes = await mobile.evaluate(() => document.querySelectorAll('*').length);
        check(mobileNodes < 20000, `mobile session DOM has ${mobileNodes} nodes (budget 20000)`);
        await capture(mobile, 'session-390');
        await mobile.locator('.agent-web-more').click();
        await mobile.locator('.agent-web-session-menu button').filter({ hasText: 'Review changes' }).first().click();
        await mobile.waitForSelector('agent-web-review-panel', { timeout: 15_000 });
        const reviewWidth = await mobile.locator('agent-web-review-panel').evaluate(el => el.getBoundingClientRect().width);
        check(reviewWidth <= 391, `mobile review panel width ${reviewWidth}px exceeds the viewport`);
        check(!await mobile.locator('.agent-web-side-resize').isVisible(), 'mobile review exposes a desktop divider');
        await mobile.locator('.agent-web-workbench-activity-button.is-close').click();
        await mobile.waitForSelector('agent-web-review-panel', { state: 'detached', timeout: 5000 }).catch(() => undefined);
    }

    // Automations stacks the list over the inspector on phones and never
    // overflows; the two-column workbench only applies above 720px.
    await mobile.goto(`${baseUrl}/automations`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await mobile.waitForSelector('.agent-web-automations', { timeout: 20_000 });
    await mobile.waitForSelector('.agent-web-automation', { timeout: 20_000 }).catch(() => undefined);
    overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 1, `mobile automations overflows horizontally by ${overflow}px`);
    const automationTracks = await mobile.evaluate(() => {
        const layout = document.querySelector('.agent-web-automations-layout');
        return layout ? getComputedStyle(layout).gridTemplateColumns : '';
    });
    check(automationTracks.trim().split(/\s+/).length === 1,
        `mobile automations is not a single column: ${JSON.stringify(automationTracks)}`);

    // Cross-session messages stay readable on phones: no horizontal overflow
    // and the sender/time metadata wraps instead of widening the row.
    await mobile.goto(`${baseUrl}/teams`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await mobile.waitForSelector('.agent-web-teams', { timeout: 20_000 });
    overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 1, `mobile teams overflows horizontally by ${overflow}px`);
    await mobile.close();

    // 320px: the workspace drawer must overlay above the composer, not shrink it away.
    const narrow = await browser.newPage({ viewport: { width: 320, height: 568 } });
    narrow.on('pageerror', error => pageErrors.push(`320: ${error.message}`));
    await narrow.goto(`${baseUrl}/home`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await narrow.waitForSelector('.agent-web-home', { timeout: 10_000 });
    await narrow.waitForSelector('.home-session', { timeout: 10_000 }).catch(() => undefined);
    overflow = await narrow.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 1, `320px home overflows horizontally by ${overflow}px`);
    await capture(narrow, 'home-320');
    if (await narrow.locator('.home-session').count() > 0) {
        await narrow.locator('.home-session').first().click();
        await narrow.waitForSelector('.agent-console', { timeout: 30_000 });
        await narrow.waitForTimeout(1000);
        overflow = await narrow.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        check(overflow <= 1, `320px session overflows horizontally by ${overflow}px`);

        await narrow.locator('.agent-web-project-trigger').click();
        const menuBox = await narrow.locator('.agent-web-project-details').boundingBox();
        check(!!menuBox && menuBox.x >= -1 && menuBox.x + menuBox.width <= 321,
            `320px project menu overflows the viewport: ${JSON.stringify(menuBox)}`);
        await narrow.keyboard.press('Escape');

        await narrow.locator('.agent-web-more').click();
        await narrow.locator('.agent-web-session-menu button')
            .filter({ hasText: /Workspace files|工作区文件/ }).first().click();
        await narrow.waitForSelector('.agent-web-workspace', { timeout: 5000 });
        await narrow.waitForFunction(() => document.querySelectorAll('.agent-web-workspace-row').length > 0,
            undefined, { timeout: 5000 }).catch(() => undefined);
        // Park the pointer on the status bar so the menu click that opened the
        // drawer cannot leave a hovered tab under the pointer in the baseline.
        await narrow.mouse.move(160, 566);
        await narrow.waitForFunction(() => !Array.from(document.querySelectorAll('button'))
            .some(button => button.matches(':hover')), undefined, { timeout: 2000 }).catch(() => undefined);
        const drawerBox = await narrow.locator('.agent-web-workspace').boundingBox();
        const workbenchBox = await narrow.locator('.agent-web-workbench').boundingBox();
        check(!!drawerBox && drawerBox.x >= -1 && drawerBox.x + drawerBox.width <= 321,
            `320px workspace drawer overflows the viewport: ${JSON.stringify(drawerBox)}`);
        check(!!workbenchBox && workbenchBox.x >= -1 && workbenchBox.x + workbenchBox.width <= 321,
            `320px workbench overflows the viewport: ${JSON.stringify(workbenchBox)}`);
        check(await narrow.locator('.agent-web-console-host').isHidden(),
            '320px workbench should replace the chat rail instead of squeezing it');
        overflow = await narrow.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        check(overflow <= 1, `320px drawer overflows horizontally by ${overflow}px`);
        await capture(narrow, 'session-320-drawer');
        await narrow.locator('.agent-web-workbench-activity-button.is-close').click();
        await narrow.waitForSelector('.agent-web-workspace', { state: 'hidden', timeout: 3000 }).catch(() => undefined);
        await capture(narrow, 'session-320');
    }
    await narrow.goto(`${baseUrl}/automations`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await narrow.waitForSelector('.agent-web-automations', { timeout: 20_000 });
    overflow = await narrow.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 1, `320px automations overflows horizontally by ${overflow}px`);

    await narrow.goto(`${baseUrl}/teams`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await narrow.waitForSelector('.agent-web-teams', { timeout: 20_000 });
    overflow = await narrow.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 1, `320px teams overflows horizontally by ${overflow}px`);
    await narrow.close();

    await checkBreakpoint('768', 768, 1024);
    await checkBreakpoint('1024', 1024, 768);

    // `/project startup run` is a shared console command, so the browser
    // must execute the saved script through the gateway terminal tool (the
    // TUI PTY scenario covers the same command in-process). A fresh fixture
    // triggers workspace-trust approval first; approve once if asked.
    await page.goto(`${baseUrl}/home`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForSelector('.home-session', { timeout: 10_000 });
    await page.locator('.home-session').filter({ hasText: 'Second project session' }).first().click();
    await page.waitForSelector('textarea.agent-input', { timeout: 45_000 });
    await page.waitForTimeout(1200);
    if (process.env.SMOKE_PANEL_PREFS_FIXTURE === '1') {
        await openWorkspaceFilesViaMenu(page);
        const files = page.locator('.agent-web-workbench');
        await files.waitFor({ state: 'visible', timeout: 5000 });
        await page.waitForFunction(() => {
            const view = document.querySelector('.agent-web-session-view');
            return !!view
                && view.style.getPropertyValue('--agent-web-workbench-chat-width') === '360px'
                && view.style.getPropertyValue('--agent-web-workbench-explorer-width') === '320px';
        }, undefined, { timeout: 5000 });
        check(await page.locator('.agent-web-workspace').isVisible(),
            'workbench workspace files view is missing');
        const wsChatHandle = page.locator('.agent-web-workbench-chat-resize .ui-splitter');
        const wsChatBox = await wsChatHandle.boundingBox();
        check(!!wsChatBox, 'workbench chat resize handle has no box');
        const workbenchWidthSaved = page.waitForResponse(response => response.url().includes('/rpc')
            && (response.request().postData() || '').includes('"workbench"'), { timeout: 5000 }).catch(() => undefined);
        if (wsChatBox) {
            await page.mouse.move(wsChatBox.x + wsChatBox.width / 2, wsChatBox.y + wsChatBox.height / 2);
            await page.mouse.down();
            await page.mouse.move(wsChatBox.x + wsChatBox.width / 2 + 30, wsChatBox.y + wsChatBox.height / 2, { steps: 5 });
            await page.mouse.up();
        }
        await workbenchWidthSaved;
        const resizedWorkbenchChatVar = await page.locator('.agent-web-session-view')
            .evaluate(el => el.style.getPropertyValue('--agent-web-workbench-chat-width'));
        check(resizedWorkbenchChatVar !== '360px' && /^\d+px$/.test(resizedWorkbenchChatVar),
            `workbench chat resize did not change the persisted width: ${resizedWorkbenchChatVar}`);
        await page.locator('.agent-web-workbench-activity-button.is-close').click();
        await files.waitFor({ state: 'hidden', timeout: 5000 });

        // Vertical session-tab rail: opt-in from the session menu, docked left
        // of the workbench, resizable and persisted per workspace.
        const openTabs = async (label) => {
            await page.locator('.agent-web-more').click();
            await page.locator('.agent-web-session-menu button').filter({ hasText: label }).first().click();
        };
        await openTabs(/left rail|左侧栏/);
        const rail = page.locator('.agent-web-tab-rail');
        await rail.waitFor({ state: 'visible', timeout: 5000 });
        const layout = await page.evaluate(() => {
            const railBox = document.querySelector('.agent-web-tab-rail')?.getBoundingClientRect();
            const surfaceBox = document.querySelector('.agent-web-surface')?.getBoundingClientRect();
            const strip = document.querySelector('.agent-web-topbar > .agent-web-shell-tabs');
            return {
                railRight: railBox?.right, railHeight: railBox?.height, surfaceLeft: surfaceBox?.left,
                strip: strip ? getComputedStyle(strip).display : '',
                tabs: document.querySelectorAll('.agent-web-tab-rail .agent-web-shell-tab').length,
                vertical: document.querySelector('.agent-web-tab-rail nav')?.getAttribute('aria-orientation')
            };
        });
        check(layout.vertical === 'vertical', 'session tab rail is not a vertical tab list');
        check(layout.tabs >= 1, 'session tab rail did not render the open tabs');
        check(layout.strip === 'none', 'top session strip is still visible beside the rail');
        check(layout.railHeight > 120 && layout.railRight <= layout.surfaceLeft + 1,
            `session tab rail is not docked left of the console: ${JSON.stringify(layout)}`);
        const handle = page.locator('.agent-web-tab-resize');
        const handleBox = await handle.boundingBox();
        const railBefore = (await rail.boundingBox()).width;
        await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
        await page.mouse.down();
        await page.mouse.move(handleBox.x + handleBox.width / 2 + 60, handleBox.y + handleBox.height / 2, { steps: 6 });
        await page.mouse.up();
        await page.waitForTimeout(400);
        const railAfter = (await rail.boundingBox()).width;
        const railStyle = await rail.getAttribute('style');
        check(railAfter > railBefore + 24,
            `rail resize did not widen the rail: ${railBefore} -> ${railAfter} (${railStyle})`);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await rail.waitFor({ state: 'visible', timeout: 20_000 });
        const restored = await rail.boundingBox();
        check(!!restored && restored.width > railBefore + 24, 'rail width/placement did not persist after reload');
        await page.locator('.agent-web-more').click();
        await page.locator('.agent-web-session-menu button').filter({ hasText: /Workspace files|工作区文件/ }).first().click();
        await page.locator('.agent-web-workbench').waitFor({ state: 'visible', timeout: 5000 });
        await page.waitForFunction(expected =>
            document.querySelector('.agent-web-session-view')?.style.getPropertyValue('--agent-web-workbench-chat-width') === expected,
            resizedWorkbenchChatVar, { timeout: 5000 });
        check(true, 'workbench chat width did not persist after reload');
        await page.locator('.agent-web-workbench-activity-button.is-close').click();
        await page.locator('.agent-web-workbench').waitFor({ state: 'hidden', timeout: 5000 });
        await page.setViewportSize({ width: 390, height: 844 });
        const narrow = await page.evaluate(() => {
            const railEl = document.querySelector('.agent-web-tab-rail');
            const strip = document.querySelector('.agent-web-topbar > .agent-web-shell-tabs');
            return { rail: railEl ? getComputedStyle(railEl).display : '', strip: strip ? getComputedStyle(strip).display : '' };
        });
        check(narrow.rail === 'none' && narrow.strip !== 'none',
            `narrow viewport did not fall back to top tabs: ${JSON.stringify(narrow)}`);
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.waitForTimeout(300);
        await openTabs(/to the top|移回顶部/);
        await rail.waitFor({ state: 'hidden', timeout: 5000 });
        const chrome = await page.evaluate(() => {
            const tab = document.querySelector('.agent-web-topbar .agent-web-shell-tab');
            const surface = document.querySelector('.agent-web-surface');
            if (!tab || !surface) {
                return null;
            }
            const tabBox = tab.getBoundingClientRect();
            const surfaceBox = surface.getBoundingClientRect();
            return {
                above: Math.round(tabBox.top),
                below: Math.round(surfaceBox.top - tabBox.bottom),
                radius: parseFloat(getComputedStyle(surface).borderTopLeftRadius)
            };
        });
        check(!!chrome, 'top session strip or console surface is missing');
        check(Math.abs(chrome.above - chrome.below) <= 1,
            `top tab strip spacing is asymmetric: ${JSON.stringify(chrome)}`);
        check(chrome.radius <= 13, `console surface radius is too round: ${chrome.radius}px`);

        // Session tabs reorder by drag (OpenCode session-tabs parity) and the
        // new order survives a reload through the per-workspace tab list.
        const stripTabs = page.locator('.agent-web-topbar .agent-web-shell-tab');
        if (await stripTabs.count() < 2) {
            await page.locator('.agent-web-topbar .agent-web-shell-tab-new').click();
            await page.waitForFunction(() => document.querySelectorAll('.agent-web-topbar .agent-web-shell-tab').length >= 2,
                undefined, { timeout: 10_000 });
        }
        const idsBefore = await stripTabs.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-session-id')));
        await stripTabs.nth(1).dragTo(stripTabs.nth(0));
        await page.waitForTimeout(250);
        const idsAfter = await stripTabs.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-session-id')));
        const expectedOrder = [idsBefore[1], idsBefore[0], ...idsBefore.slice(2)].filter(Boolean);
        check(JSON.stringify(idsAfter) === JSON.stringify(expectedOrder),
            `dragging a session tab did not reorder the strip: ${JSON.stringify(idsBefore)} -> ${JSON.stringify(idsAfter)}`);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.agent-web-topbar .agent-web-shell-tab', { timeout: 20_000 });
        const idsReloaded = await page.locator('.agent-web-topbar .agent-web-shell-tab')
            .evaluateAll(nodes => nodes.map(node => node.getAttribute('data-session-id')));
        check(JSON.stringify(idsReloaded) === JSON.stringify(expectedOrder),
            `session tab order did not persist after reload: ${JSON.stringify(idsReloaded)}`);

        // Inline tab rename (double-click) persists through session.set_title.
        // Use an isolated browser context and a throwaway session so the main
        // fixture's routed session keeps its title for later checks.
        const renamePage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
        try {
            await renamePage.goto(page.url(), { waitUntil: 'domcontentloaded', timeout: 30_000 });
            await renamePage.waitForSelector('textarea.agent-input', { timeout: 45_000 });
            const idsBefore = await renamePage.locator('.agent-web-topbar .agent-web-shell-tab')
                .evaluateAll(nodes => nodes.map(node => node.getAttribute('data-session-id')));
            await renamePage.locator('.agent-web-topbar .agent-web-shell-tab-new').click();
            await renamePage.waitForFunction(before => Array.from(document.querySelectorAll('.agent-web-topbar .agent-web-shell-tab'))
                .some(node => !before.includes(node.getAttribute('data-session-id'))), idsBefore, { timeout: 15_000 });
            const newId = await renamePage.locator('.agent-web-topbar .agent-web-shell-tab')
                .evaluateAll((nodes, before) => nodes.map(node => node.getAttribute('data-session-id'))
                    .find(id => id && !before.includes(id)), idsBefore);
            const newTab = renamePage.locator(`.agent-web-topbar .agent-web-shell-tab[data-session-id="${newId}"]`);
            await newTab.locator('.agent-web-shell-tab-title').dblclick();
            const renameInput = newTab.locator('.agent-web-shell-tab-rename');
            await renameInput.waitFor({ state: 'visible', timeout: 5000 });
            await renameInput.fill('Renamed session');
            await renameInput.press('Enter');
            await renamePage.waitForFunction(id => document.querySelector(`.agent-web-topbar .agent-web-shell-tab[data-session-id="${id}"] .agent-web-shell-tab-title`)
                ?.textContent?.trim() === 'Renamed session', newId, { timeout: 10_000 });
            await renamePage.reload({ waitUntil: 'domcontentloaded' });
            await renamePage.waitForFunction(id => document.querySelector(`.agent-web-topbar .agent-web-shell-tab[data-session-id="${id}"] .agent-web-shell-tab-title`)
                ?.textContent?.trim() === 'Renamed session', newId, { timeout: 20_000 });
            check(true, 'renamed session tab did not persist after reload');

            // Right-click tab actions close the other tabs in the isolated strip.
            await newTab.click({ button: 'right' });
            const tabContext = renamePage.locator('.agent-web-tab-context');
            await tabContext.waitFor({ state: 'visible', timeout: 5000 });
            check(await tabContext.locator('button').count() === 4, 'tab context menu is missing actions');
            await tabContext.locator('button').filter({ hasText: /Close other|关闭其他/ }).click();
            await renamePage.waitForFunction(() => document.querySelectorAll('.agent-web-topbar .agent-web-shell-tab').length === 1,
                undefined, { timeout: 10_000 });
            check(true, 'tab context menu did not close the other tabs');
            await renamePage.keyboard.press('Alt+Shift+T');
            await renamePage.waitForFunction(() => document.querySelectorAll('.agent-web-topbar .agent-web-shell-tab').length === 2,
                undefined, { timeout: 10_000 });
            check(true, 'Alt+Shift+T did not reopen the last closed tab');
            const activeBefore = await renamePage.locator('.agent-web-topbar .agent-web-shell-tab.is-active').getAttribute('data-session-id');
            await renamePage.keyboard.press('Alt+]');
            await renamePage.waitForFunction(before => {
                const active = document.querySelector('.agent-web-topbar .agent-web-shell-tab.is-active');
                return !!active && active.getAttribute('data-session-id') !== before;
            }, activeBefore, { timeout: 10_000 });
            check(true, 'Alt+] did not cycle to the next session tab');
        } finally {
            await renamePage.close();
        }
    }
    const startupInput = page.locator('textarea.agent-input');
    await startupInput.click();
    await startupInput.fill('/project startup');
    await startupInput.press('Enter');
    const toasts = page.locator('.console-toast, .agent-web-toast');
    await page.waitForTimeout(1500);
    check(await toasts.filter({ hasText: 'GATE-STARTUP-OK' }).count() > 0,
        'browser /project startup did not preview the saved script');
    await startupInput.click();
    await startupInput.fill('/project startup run');
    await startupInput.press('Enter');
    const startupDialog = page.locator('[role="dialog"]:visible')
        .filter({ hasText: 'Worktree startup script' }).first();
    await startupDialog.waitFor({ state: 'visible', timeout: 10_000 });
    await page.waitForTimeout(400);
    await page.keyboard.press('Enter');
    let startupDone = false;
    for (let attempt = 0; attempt < 30 && !startupDone; attempt += 1) {
        await page.waitForTimeout(1000);
        if (await page.locator('agent-console-approvals-panel:not(.is-hidden)').count()) {
            await page.keyboard.press('a');
            continue;
        }
        startupDone = await toasts.filter({ hasText: 'Startup script finished (exit code 0)' }).count() > 0;
    }
    check(startupDone, 'browser /project startup run did not finish through the terminal tool');

    // Read-only review workspace: use a git-backed session after all screenshots.
    await page.goto(`${baseUrl}/home`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForSelector('.agent-web-home', { timeout: 10_000 });
    await page.waitForSelector('.home-session', { timeout: 10_000 });
    await page.waitForTimeout(1000);
    try {
        const reviewSessionRow = page.locator('.home-session').filter({ hasText: 'Parity workbench review' }).first();
        await reviewSessionRow.waitFor({ state: 'visible', timeout: 10_000 });
        await reviewSessionRow.click({ timeout: 10_000 });
        await page.waitForSelector('textarea.agent-input', { timeout: 45_000 });
    } catch (error) {
        throw error;
    }
    await page.waitForTimeout(1000);
    // The header action must mount the shared file/diff panel over the existing
    // console review projection.
    const splitActions = page.locator('.agent-web-header-split').first();
    const reviewButton = splitActions.locator('.ui-split-button-action');
    if (await reviewButton.count()) {
        await splitActions.locator('.ui-split-button-trigger').click();
        check(await splitActions.locator('.ui-split-button-item').count() >= 3,
            'header split button did not expose review/diff/share actions');
        await splitActions.locator('.ui-split-button-trigger').click();
        await splitActions.locator('.ui-split-button-menu').waitFor({ state: 'detached', timeout: 5000 });
        const requestReview = async () => {
            const pending = page.waitForResponse(response => {
                const request = response.request();
                return request.method() === 'POST' && response.url().endsWith('/rpc') && request.postDataJSON()?.method === 'review.diff';
            }, { timeout: 15_000 });
            await reviewButton.click();
            return pending;
        };
        const reviewStartedAt = Date.now();
        let response = await requestReview();
        if (response.status() === 429) {
            const retryAfter = Number(response.headers()['retry-after']);
            if (retryAfter > 0 && retryAfter <= 60) {
                await page.locator('.agent-web-workbench-activity-button.is-close').click();
                await page.waitForTimeout(retryAfter * 1000 + 100);
                response = await requestReview();
            }
        }
        const diffPayload = await response.json();
        if (!response.ok() || diffPayload.error || !diffPayload.result?.review?.diff) {
            throw new Error(`Review fixture did not return a diff (HTTP ${response.status()}): ${diffPayload.error?.message || diffPayload.result?.review?.summary || 'empty response'}`);
        }
        const review = page.locator('agent-web-review-panel');
        await review.waitFor({ state: 'visible', timeout: 20_000 });
        await review.locator('.agent-web-review-file-row').first().waitFor({ state: 'visible', timeout: 5000 });
        await review.locator('agent-web-review-code-view .cm-editor').waitFor({ state: 'visible', timeout: 15_000 });
        check(await review.locator('agent-web-review-code-view .cm-content').getAttribute('contenteditable') === 'false',
            'web review diff did not mount a read-only CodeMirror view');
        const perfStats = async (label, started) => {
            if (!perf) return;
            const stats = await review.evaluate(root => ({
                lines: root.querySelectorAll('.agent-web-review-line').length,
                blocks: root.querySelectorAll('.agent-web-review-row-block, .agent-web-review-split-block').length,
                files: root.querySelectorAll('.agent-web-review-file-row').length
            }));
            console.log(`[perf] ${label}: ${Date.now() - started}ms lines=${stats.lines} blocks=${stats.blocks} files=${stats.files}`);
        };
        // Long workspace paths collapse into the shared truncated-text contract:
        // stable ellipsis, full path preserved in the title, no row overflow.
        const longPathRow = review.locator('.agent-web-review-file-row')
            .filter({ has: page.locator('.ui-truncated-text[data-truncated="true"]') }).first();
        await longPathRow.waitFor({ state: 'attached', timeout: 5000 });
        const longPathInfo = await longPathRow.locator('.ui-truncated-text').evaluate(node => ({
            text: node.textContent || '',
            title: node.getAttribute('title') || '',
            truncated: node.getAttribute('data-truncated')
        }));
        check(longPathInfo.truncated === 'true' && longPathInfo.text.endsWith('…'),
            `long review path was not truncated: ${JSON.stringify(longPathInfo)}`);
        check(longPathInfo.title.includes('long-file-name.ts'),
            `truncated review path lost its full title: ${JSON.stringify(longPathInfo.title)}`);
        check(await longPathRow.locator('.ui-truncated-text').evaluate(node => {
            const row = node.closest('.agent-web-review-file-row');
            return !!row && node.getBoundingClientRect().width <= row.getBoundingClientRect().width;
        }), 'truncated review path is wider than its file row');
        if (process.env.SMOKE_LARGE_REVIEW === '1') {
            const largeRow = review.locator('.agent-web-review-file-row')
                .filter({ hasText: 'large.ts' }).first();
            await largeRow.waitFor({ state: 'visible', timeout: 5000 });
            const largeStartedAt = Date.now();
            await largeRow.click();
            // CodeMirror virtualizes the viewport, so only the rendered slice
            // is in the DOM; a low threshold still proves the large file rendered.
            await page.waitForFunction(
                () => document.querySelectorAll('.agent-web-review-line').length >= 20,
                null,
                { timeout: 20_000 }
            );
            await perfStats('review large', largeStartedAt);
        } else {
            await review.locator('.agent-web-review-line').first().waitFor({ state: 'visible', timeout: 5000 });
            await perfStats('review open', reviewStartedAt);
        }
        const splitStartedAt = Date.now();
        await review.locator('.agent-web-review-view-toggle[data-view="split"]').click();
        await review.locator('.agent-web-review-split-cell.is-old').first().waitFor({ state: 'visible', timeout: 5000 });
        await perfStats('review split', splitStartedAt);
        check(await review.locator('.agent-web-review-split-cell.is-new').count() > 0,
            'split diff did not render the new-side column');
        const unifiedStartedAt = Date.now();
        await review.locator('.agent-web-review-view-toggle[data-view="unified"]').click();
        await review.locator('.agent-web-review-line').first().waitFor({ state: 'visible', timeout: 5000 });
        await perfStats('review unified', unifiedStartedAt);
        const contextBefore = await review.locator('.agent-web-review-line.is-context').count();
        const collapseStartedAt = Date.now();
        await review.locator('.agent-web-review-view-toggle[data-view="collapse"]').click();
        await page.waitForFunction(
            () => document.querySelectorAll('.agent-web-review-line.is-context').length === 0,
            null,
            { timeout: 20_000 }
        );
        await perfStats('review collapse', collapseStartedAt);
        check(await review.locator('.agent-web-review-line.is-context').count() === 0,
            'collapse mode still renders unchanged context lines');
        const expandStartedAt = Date.now();
        await review.locator('.agent-web-review-view-toggle[data-view="expand"]').click();
        await page.waitForFunction(
            count => document.querySelectorAll('.agent-web-review-line.is-context').length === count,
            contextBefore,
            { timeout: 20_000 }
        );
        await perfStats('review expand', expandStartedAt);
        const reviewComment = review.locator('.ui-line-comment-editor-input');
        await reviewComment.fill('Smoke review comment');
        await review.locator('.ui-line-comment-editor-submit').click();
        await page.waitForFunction(
            () => document.querySelector('agent-web-review-panel .ui-line-comment-text')?.textContent?.includes('Smoke review comment'),
            { timeout: 10_000 }
        );
        check((await review.locator('.agent-web-review-comment-status').innerText()).includes('Approve'),
            'web review comment did not mark the file approved');
        await review.locator('.agent-web-review-reject').click();
        await page.waitForFunction(
            () => document.querySelector('.agent-web-review-comment-status')?.textContent?.includes('Reject'),
            { timeout: 10_000 }
        );
        check(true, 'web review reject did not update the annotation card');
        await review.locator('.ui-line-comment-editor-cancel').click();
        await review.locator('.ui-line-comment-text').waitFor({ state: 'detached', timeout: 10_000 });
        check(true, 'web review clear did not remove the annotation card');

        const diffLine = review.locator('.agent-web-review-line[data-line]:not([data-line=""])').first();
        await diffLine.click();
        const lineEditor = review.locator('.agent-web-review-line-editor');
        await lineEditor.waitFor({ state: 'visible', timeout: 10_000 });
        const lineCommentInput = lineEditor.locator('.ui-line-comment-editor-input');
        await lineCommentInput.fill('@src/app');
        const mention = lineEditor.locator('.ui-line-comment-editor-mention').first();
        await mention.waitFor({ state: 'visible', timeout: 10_000 });
        check((await mention.textContent() || '').includes('src/app.ts'),
            'web review line comment did not offer workspace mentions');
        await lineCommentInput.fill('Smoke line comment');
        await lineEditor.locator('.ui-line-comment-editor-submit').click();
        await page.waitForFunction(
            () => document.querySelector('.agent-web-review-line-comment .ui-line-comment-text')?.textContent?.includes('Smoke line comment'),
            { timeout: 10_000 }
        );
        check(true, 'web review line comment did not render');
        check(await review.locator('.agent-web-review-row-block .agent-web-review-line-comment').count() === 1,
            'web review line comment was not anchored inline in the unified diff');
        await review.locator('[data-view="split"]').click();
        await review.locator('.agent-web-review-split-block .agent-web-review-line-comment').first().waitFor({ state: 'visible', timeout: 5000 });
        check(true, 'web review line comment was not anchored inline in the split diff');
        await review.locator('[data-view="unified"]').click();
        const fileCommentBadge = review.locator('.agent-web-review-file-row .agent-web-review-file-comments').first();
        await fileCommentBadge.waitFor({ state: 'visible', timeout: 5000 });
        check((await fileCommentBadge.innerText()).trim() === '1',
            'web review file list did not show the comment count');
        const toolbarCommentCount = review.locator('.agent-web-review-comment-count').first();
        await toolbarCommentCount.waitFor({ state: 'visible', timeout: 5000 });
        check((await toolbarCommentCount.innerText()).includes('1'),
            'web review toolbar did not show the active file comment count');
        const jumpRange = review.locator('.agent-web-review-line-comment-range').first();
        const jumpLine = (await jumpRange.innerText()).trim().replace(/^L/, '').split('-')[0];
        await jumpRange.click();
        const anchoredLine = review.locator(`.agent-web-review-line.is-selected[data-line="${jumpLine}"]`).first();
        await anchoredLine.waitFor({ state: 'visible', timeout: 5000 });
        check(true, 'web review comment did not jump to its diff line');
        await review.locator('.agent-web-review-line-comment-edit').first().click();
        const editLineEditor = review.locator('.agent-web-review-line-editor');
        await editLineEditor.waitFor({ state: 'visible', timeout: 5000 });
        await editLineEditor.locator('.ui-line-comment-editor-input').fill('Smoke line comment edited');
        await editLineEditor.locator('.ui-line-comment-editor-submit').click();
        await page.waitForFunction(
            () => document.querySelector('.agent-web-review-line-comment .ui-line-comment-text')?.textContent?.includes('Smoke line comment edited'),
            { timeout: 10_000 }
        );
        check(await review.locator('.agent-web-review-line-comment').count() === 1,
            'web review line comment edit created a duplicate');
        await page.locator('.agent-web-workbench-activity-button.is-close').click();
        await review.waitFor({ state: 'detached', timeout: 5000 });

        // Reopen through the header action: the line comment must come back
        // from the session review-comments store, not component memory.
        await page.locator('.agent-web-header-split .ui-split-button-action').first().click();
        await page.waitForSelector('agent-web-review-panel', { timeout: 15_000 });
        if (process.env.SMOKE_LARGE_REVIEW === '1') {
            // Reopen selects the first file; the commented file is the large one.
            await review.locator('.agent-web-review-file-row').filter({ hasText: 'large.ts' }).first().click();
            await page.waitForFunction(
                () => document.querySelectorAll('.agent-web-review-line').length >= 20,
                null,
                { timeout: 20_000 }
            );
        }
        await page.waitForFunction(
            () => document.querySelector('.agent-web-review-line-comment .ui-line-comment-text')?.textContent?.includes('Smoke line comment'),
            { timeout: 10_000 }
        );
        check(true, 'web review line comment did not persist across reopen');
        await review.locator('.agent-web-review-line-comment-delete').click();
        await review.locator('.agent-web-review-line-comment').waitFor({ state: 'detached', timeout: 10_000 });
        check(true, 'web review line comment did not delete');
        await page.locator('.agent-web-workbench-activity-button.is-close').click();
        await review.waitFor({ state: 'detached', timeout: 5000 });

        // Wide-screen review opens as a full VS Code-like workbench: activity bar,
        // explorer sidebar, editor area and status bar replace the chat column.
        await page.locator('.agent-web-header-split .ui-split-button-action').first().click();
        await page.waitForSelector('agent-web-review-panel', { timeout: 15_000 });
        check(await page.locator('.agent-web-workbench-activity').isVisible(),
            'workspace workbench activity bar is missing');
        check(await page.locator('.agent-web-workbench-status').isVisible(),
            'workspace workbench status bar is missing');
        check(await page.locator('.agent-web-console-host').isVisible(),
            'chat column was hidden instead of compressed beside the workbench');
        const chatWidth = await page.locator('.agent-web-console-host').evaluate(el => el.getBoundingClientRect().width);
        check(chatWidth >= 440 && chatWidth <= 520,
            `session column is not at a comfortable workbench width: ${chatWidth}px`);
        const sideBySide = await page.evaluate(() => {
            const rect = selector => document.querySelector(selector)?.getBoundingClientRect();
            const header = rect('.agent-web-surface-header');
            const consoleHost = rect('.agent-web-console-host');
            const workbench = rect('.agent-web-workbench');
            const input = rect('textarea.agent-input');
            return {
                header: header && { left: header.left, top: header.top, right: header.right, width: header.width },
                consoleHost: consoleHost && { left: consoleHost.left, top: consoleHost.top, right: consoleHost.right, width: consoleHost.width },
                workbench: workbench && { left: workbench.left, top: workbench.top, right: workbench.right, width: workbench.width },
                input: input && { left: input.left, top: input.top, width: input.width }
            };
        });
        check(!!sideBySide.header && !!sideBySide.consoleHost && !!sideBySide.workbench,
            'session header, console or workbench is missing');
        if (sideBySide.header && sideBySide.consoleHost && sideBySide.workbench) {
            check(sideBySide.header.width <= sideBySide.consoleHost.width + 2
                && sideBySide.consoleHost.left <= sideBySide.header.left + 1,
                `session header is not grouped in the left session column: ${JSON.stringify(sideBySide)}`);
            check(sideBySide.workbench.left >= sideBySide.consoleHost.right - 2
                && Math.abs(sideBySide.workbench.top - sideBySide.header.top) <= 2,
                `workbench does not sit full-height beside the whole session: ${JSON.stringify(sideBySide)}`);
        }
        if (sideBySide.input) {
            check(sideBySide.input.width >= chatWidth - 60,
                `session composer is too narrow beside the workbench: ${JSON.stringify(sideBySide.input)}`);
        }
        const workbenchCards = await page.evaluate(() => {
            const surface = document.querySelector('.agent-web-surface');
            const header = document.querySelector('.agent-web-surface-header');
            const consoleHost = document.querySelector('.agent-web-console-host');
            const workbench = document.querySelector('.agent-web-workbench');
            const toggle = workbench?.querySelector('.agent-web-workbench-panel-toggle');
            const gap = consoleHost && workbench
                ? Math.round(workbench.getBoundingClientRect().left - consoleHost.getBoundingClientRect().right)
                : 0;
            return {
                surfaceBg: surface ? getComputedStyle(surface).backgroundColor : '',
                headerRadius: header ? parseFloat(getComputedStyle(header).borderTopLeftRadius) : 0,
                workbenchRadius: workbench ? parseFloat(getComputedStyle(workbench).borderTopRightRadius) : 0,
                gap,
                toggle: !!toggle,
                headerSplitVisible: !!document.querySelector('.agent-web-header-split')
                    && getComputedStyle(document.querySelector('.agent-web-header-split')).display !== 'none'
            };
        });
        check(workbenchCards.headerRadius >= 10 && workbenchCards.workbenchRadius >= 10,
            `expanded workbench panels are missing rounded card corners: ${JSON.stringify(workbenchCards)}`);
        check(workbenchCards.gap >= 6 && workbenchCards.gap <= 12,
            `session and workbench cards are not separated by a gap: ${JSON.stringify(workbenchCards)}`);
        check(workbenchCards.toggle, 'expanded workbench is missing its side-panel toggle in the tab bar');
        check(!workbenchCards.headerSplitVisible, 'review toggle stayed in the session header while the workbench is open');
        const workbenchPanel = page.locator('agent-web-review-panel');
        const workbenchWidth = await workbenchPanel.evaluate(el => el.getBoundingClientRect().width);
        check(workbenchWidth > 860,
            `workspace review is still rendered as a narrow side panel: ${workbenchWidth}px`);
        check(await page.locator('.agent-web-side-resize').isHidden(),
            'workspace workbench exposes the legacy side-panel divider');
        const chatResizeHandle = page.locator('.agent-web-workbench-chat-resize .ui-splitter');
        const explorerResizeHandle = page.locator('.agent-web-workbench-explorer-resize .ui-splitter');
        check(await chatResizeHandle.count() === 1 && await explorerResizeHandle.count() === 1,
            'workbench resize handles are missing');
        const dragResizeHandle = async (locator, dx) => {
            const box = await locator.boundingBox();
            check(!!box, 'workbench resize handle has no box');
            if (!box) return;
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
            await page.mouse.down();
            await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2, { steps: 5 });
            await page.mouse.up();
            await page.waitForTimeout(250);
        };
        await dragResizeHandle(page.locator('.agent-web-workbench-chat-resize .ui-splitter'), 40);
        const resizedChatWidth = await page.locator('.agent-web-console-host').evaluate(el => el.getBoundingClientRect().width);
        check(resizedChatWidth >= chatWidth + 20,
            `workbench chat rail did not resize by dragging: ${chatWidth} -> ${resizedChatWidth}`);
        const reviewSidebar = page.locator('[data-component="session-review-v2"] [data-slot="session-review-v2-sidebar"]');
        const explorerWidthBefore = await reviewSidebar.evaluate(el => el.getBoundingClientRect().width);
        await dragResizeHandle(page.locator('.agent-web-workbench-explorer-resize'), 40);
        const explorerWidthAfter = await reviewSidebar.evaluate(el => el.getBoundingClientRect().width);
        check(explorerWidthAfter >= explorerWidthBefore + 20,
            `workbench explorer did not resize by dragging: ${explorerWidthBefore} -> ${explorerWidthAfter}`);
        check(await page.locator('.agent-web-workbench-tabbar').isVisible(),
            'workbench tab bar is missing');
        check(await page.locator('.agent-web-workbench-tab.is-active').count()
            + await page.locator('.agent-web-review-tab.is-active').count() === 1,
            'workbench tab bar does not show one active tab');
        await page.locator('.agent-web-workbench-tab-add').click();
        const addMenu = page.locator('.agent-web-workbench-add-menu .ui-context-menu:visible');
        await addMenu.waitFor({ state: 'visible', timeout: 5000 });
        const addLabels = await addMenu.locator('.ui-context-menu-item').allInnerTexts();
        check(addLabels.length === 4
            && /Review|审查/.test(addLabels[0]) && addLabels[0].includes('Ctrl+Alt+R')
            && /Context|上下文/.test(addLabels[1]) && addLabels[1].includes('Ctrl+Alt+C')
            && /Terminal|终端/.test(addLabels[2]) && addLabels[2].includes('Ctrl+Alt+T')
            && /Open file|打开文件/.test(addLabels[3]) && addLabels[3].includes('Ctrl+Alt+P'),
            `workbench add menu entries are incomplete: ${JSON.stringify(addLabels)}`);
        await addMenu.locator('.ui-context-menu-item').filter({ hasText: /Terminal|终端/ }).click();
        await page.waitForSelector('agent-web-terminal', { state: 'visible', timeout: 5000 });
        check(/Terminal|终端/.test(await page.locator('.agent-web-workbench-tab.is-active').innerText()),
            'terminal view did not become the active workbench tab');
        await page.waitForSelector('agent-web-terminal .xterm', { timeout: 40_000 });
        await page.waitForFunction(() =>
            document.querySelector('agent-web-terminal [data-terminal="web-ssh"]')?.getAttribute('data-connection') === 'connected',
            undefined, { timeout: 30_000 });
        const terminalCwd = (await page.locator('agent-web-terminal .agent-web-terminal-cwd').innerText()).trim();
        check(/\/ws1$/.test(terminalCwd), `workbench SSH terminal did not open the project workspace: ${JSON.stringify(terminalCwd)}`);
        await page.waitForTimeout(6200);
        check(await page.locator('agent-web-terminal [data-terminal="web-ssh"]').getAttribute('data-connection') === 'connected',
            'workbench Web SSH terminal disconnected while idle');
        const terminalBox = await page.locator('agent-web-terminal .xterm-screen').first().boundingBox();
        if (terminalBox) {
            await page.mouse.click(terminalBox.x + Math.min(80, terminalBox.width / 2), terminalBox.y + 16);
        }
        await page.keyboard.type('cat README.m');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        let terminalCompletion = '';
        for (let attempt = 0; attempt < 20 && !/alpha changed/.test(terminalCompletion); attempt += 1) {
            await page.waitForTimeout(250);
            terminalCompletion = await page.locator('agent-web-terminal .xterm-rows').innerText().catch(() => '') || '';
        }
        check(/alpha changed/.test(terminalCompletion),
            `workbench Web SSH Tab completion did not complete README.md: ${JSON.stringify(terminalCompletion.slice(0, 300))}`);
        await page.keyboard.type('echo GATE_TERMINAL_OK; pwd');
        await page.keyboard.press('Enter');
        let terminalDone = false;
        let terminalOutput = '';
        for (let attempt = 0; attempt < 40 && !terminalDone; attempt += 1) {
            await page.waitForTimeout(250);
            terminalOutput = await page.locator('agent-web-terminal .xterm-rows').innerText().catch(() => '') || '';
            terminalDone = /GATE_TERMINAL_OK/.test(terminalOutput) && terminalOutput.includes(terminalCwd);
        }
        check(terminalDone, `workbench Web SSH terminal did not run in the project workspace: ${JSON.stringify(terminalOutput.slice(0, 300))}`);
        await page.locator('.agent-web-workbench-activity-button.is-close').click();
        await page.locator('agent-web-review-panel').waitFor({ state: 'detached', timeout: 5000 });
    }

    // Directory picker: Browse allowed roots, filter folders and open the
    // current folder as a project. Runs after screenshots so the extra session
    // cannot change the baseline images.
    await page.goto(`${baseUrl}/home`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForSelector('.home-session', { timeout: 10_000 });
    await page.locator('.home-actions button').filter({ hasText: 'Add project' }).first().click();
    const picker = page.locator('.agent-web-picker');
    await picker.waitFor({ state: 'visible', timeout: 10_000 });
    await page.waitForTimeout(500);
    check(await picker.evaluate(element => getComputedStyle(element).position) === 'fixed',
        'directory picker is not centered as a modal');
    check(await picker.locator('.agent-web-picker-root').count() >= 3,
        'directory picker did not list the configured workspace roots');
    check(await picker.locator('.agent-web-picker-row').filter({ hasText: 'src' }).count() > 0,
        'directory picker did not list subdirectories');
    check(await picker.locator('.agent-web-picker-row').filter({ hasText: '.tsdi-agent' }).count() === 0,
        'directory picker exposed the private agent directory');
    const pickerSearch = picker.locator('.agent-web-picker-input');
    await pickerSearch.fill('sr');
    await page.waitForTimeout(200);
    check(await picker.locator('.agent-web-picker-row').filter({ hasText: 'src' }).count() === 1,
        'directory picker search did not filter folders');
    await pickerSearch.fill('missing');
    await page.waitForTimeout(200);
    check(await picker.locator('.agent-web-picker-note').filter({ hasText: 'No subfolders.' }).count() === 1,
        'directory picker did not show an empty search state');
    await pickerSearch.fill('');
    await page.waitForTimeout(200);
    await picker.locator('.agent-web-picker-row').filter({ hasText: 'src' }).first().click();
    await page.waitForTimeout(300);
    check(await picker.locator('.agent-web-picker-crumb').filter({ hasText: 'src' }).count() === 1,
        'directory picker breadcrumb did not follow the opened folder');
    await picker.locator('.agent-web-picker-footer .agent-web-picker-action').filter({ hasText: 'Cancel' }).click();
    await picker.waitFor({ state: 'detached', timeout: 10_000 });
    check(true, 'directory picker did not close cleanly');

    await page.locator('.home-actions button').filter({ hasText: 'Help' }).first().click();
    const helpDialog = page.locator('.agent-web-help');
    await helpDialog.waitFor({ state: 'visible', timeout: 5000 });
    await helpDialog.locator('.dialog-close').click();
    await helpDialog.waitFor({ state: 'detached', timeout: 5000 });
    check(true, 'home help dialog did not close from its own toolbar');

    if (process.env.SMOKE_PANEL_PREFS_FIXTURE === '1') {
        // The isolated rename page shares the workspace open-tab store, so the
        // main strip may have been replaced by the throwaway session. Reopen
        // the git fixture by title before asserting its background state.
        const tabSelector = '.agent-web-topbar .agent-web-shell-tab[data-session-id="smoke-ws2"]';
        if (await page.locator(tabSelector).count() === 0) {
            await page.goto(`${baseUrl}/home`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
            await page.locator('.home-session').filter({ hasText: 'Second project session' }).first().click();
            await page.waitForSelector('textarea.agent-input', { timeout: 45_000 });
        }
        const tab = page.locator(tabSelector);
        await tab.waitFor({ state: 'visible', timeout: 5000 });
        // The tab must be inactive for the background turn to raise unread.
        // Opening/recovery may have made it active, so switch to a sibling.
        const otherTab = page.locator('.agent-web-topbar .agent-web-shell-tab:not([data-session-id="smoke-ws2"])').first();
        if (await otherTab.count()) {
            await otherTab.click();
        } else {
            // Reopening the fixture from Home can leave it as the only open tab.
            // Create a sibling tab first so smoke-ws2 is genuinely backgrounded.
            const newTab = page.locator('.agent-web-topbar .agent-web-shell-tab-new');
            if (await newTab.count()) {
                await newTab.click();
                await page.waitForFunction(() => document.querySelectorAll('.agent-web-topbar .agent-web-shell-tab').length >= 2,
                    undefined, { timeout: 15_000 });
            }
        }
        const result = fetch(`${baseUrl}/rpc`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 'tab-attention', method: 'run.turn', params: { sessionId: 'smoke-ws2', input: 'Reply with a short confirmation.' } })
        }).then(response => response.json()).catch(error => ({ error }));
        await tab.locator('[data-state="running"]').waitFor({ state: 'visible', timeout: 20_000 });
        const payload = await result;
        if (payload.error) throw new Error(`background turn failed: ${payload.error.message}`);
        await tab.locator('[data-state="unread"]').waitFor({ state: 'visible', timeout: 20_000 });
        await tab.click();
        await tab.locator('[data-state="unread"]').waitFor({ state: 'detached', timeout: 5000 });
        const input = page.locator('textarea.agent-input');
        await input.fill('/sidebar');
        await input.press('Enter');
        const sidebar = page.locator('.agent-session-sidebar');
        await sidebar.getByText('Context limit', { exact: true }).waitFor({ timeout: 5000 });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForFunction(() => {
            const panel = document.querySelector('.agent-session-sidebar')?.getBoundingClientRect();
            const composer = document.querySelector('.console-input-panel')?.getBoundingClientRect();
            return !!panel && !!composer && panel.right <= innerWidth && panel.bottom <= composer.top + 1;
        }, undefined, { timeout: 5000 });
        await sidebar.getByRole('button', { name: 'Close session information' }).click();
        await sidebar.waitFor({ state: 'hidden' });

        // Import an older tool result through the real session store after the
        // screenshot checks so history replay is covered without fixture churn.
        const diff = ['--- a/README.md', '+++ b/README.md', '@@ -1,3 +1,3 @@', '-old line', '+new line', ' context one', ' context two'].join('\n');
        const imported = await fetch(`${baseUrl}/rpc`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 'inline-diff', method: 'session.import', params: {
                sessionId: 'smoke-ws2', title: 'Second project session', messages: [{ role: 'tool',
                    content: JSON.stringify({ diff }), metadata: { receipt: { toolName: 'edit_file', outputSummary: 'README.md updated' } } }]
            } })
        }).then(response => response.json());
        if (!imported.result) throw new Error(`inline diff fixture import failed: ${JSON.stringify(imported.error)}`);
        // Composer queue dock fixture: seed the durable inbox before the reload
        // already needed for the inline diff, so the queue restore path is
        // exercised without another navigation/rate-limit burst.
        const queueSessionId = 'smoke-ws2';
        const queueRpc = async (method, params, rpcId) => {
            const response = await fetch(`${baseUrl}/rpc`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jsonrpc: '2.0', id: rpcId, method, params })
            });
            const payload = await response.json();
            if (payload.error) throw new Error(`${method}: ${payload.error.message}`);
            return payload.result;
        };
        await queueRpc('session.inbox.replace', {
            sessionId: queueSessionId,
            items: [
                { itemId: 'queue-1', kind: 'user', state: 'queued', payload: { input: 'queued first prompt', attachments: [], command: false } },
                { itemId: 'queue-2', kind: 'command', state: 'queued', payload: { input: '/compact', attachments: [], command: true } }
            ]
        }, 'queue-seed').then(result => check(result.items?.length === 2, 'seeded queue inbox did not round-trip'));
        await page.reload({ waitUntil: 'domcontentloaded' });
        const preview = page.locator('.message-inline-diff:visible');
        await preview.getByText('README.md +1 −1', { exact: true }).waitFor();
        check(await preview.locator('.message-diff-line').count() === 4, 'inline diff preview does not show exactly four rows');
        check(await preview.locator('.tone-diff-remove').evaluate(node => getComputedStyle(node).textDecorationLine.includes('line-through')),
            'inline diff removal is missing its deletion style');
        await preview.getByRole('button', { name: 'Expand diff' }).click();
        await preview.getByText('context two', { exact: false }).waitFor();
        await preview.getByRole('button', { name: 'Collapse diff' }).click();
        await preview.getByText('context two', { exact: false }).waitFor({ state: 'hidden' });

        // Composer queue dock: editing a chip loads it back into the draft and
        // removes it from the queue; ✕ drops the remaining one. Both writes go
        // back to the durable inbox (asserted once at the end).
        const queueChips = page.locator('#agent-console .input-queue-chip');
        await queueChips.first().waitFor({ state: 'visible', timeout: 10_000 });
        check(await queueChips.count() === 2, 'composer queue dock did not render both queued prompts');
        check((await queueChips.nth(1).innerText()).includes('/compact'), 'queued command chip lost its command text');
        await queueChips.nth(0).locator('.input-queue-edit').click();
        await page.waitForFunction(() => (document.querySelector('textarea.agent-input'))?.value === 'queued first prompt', undefined, { timeout: 5000 });
        await page.waitForFunction(() => document.querySelectorAll('#agent-console .input-queue-chip').length === 1, undefined, { timeout: 5000 });
        check((await queueChips.first().innerText()).includes('/compact'),
            'editing a queue chip did not remove that chip');
        await queueChips.first().locator('.input-queue-remove').click();
        await queueChips.first().waitFor({ state: 'detached', timeout: 5000 });
        const afterRemove = await queueRpc('session.inbox.get', { sessionId: queueSessionId }, 'queue-get');
        check(afterRemove.items.length === 0, 'queue chip edits/removals did not clear the durable inbox');

        const originalTheme = await page.locator('html').getAttribute('data-agent-theme') || 'dark';
        const waitForSystemTheme = (scheme, background) => page.waitForFunction(({ scheme, background }) => {
            const html = document.documentElement;
            const consoleRoot = document.querySelector('.agent-web-console-host .agent-console');
            return html.getAttribute('data-agent-theme') === 'system'
                && html.getAttribute('data-agent-system-scheme') === scheme
                && consoleRoot?.getAttribute('data-theme') === scheme
                && getComputedStyle(html).getPropertyValue('--agent-web-bg').trim() === background
                && document.querySelector('meta[name="theme-color"]')?.getAttribute('content') === background;
        }, { scheme, background }, { timeout: 10_000 });
        try {
            await page.emulateMedia({ colorScheme: 'light' });
            await input.fill('/theme system');
            await input.press('Enter');
            await waitForSystemTheme('light', '#ffffff');
            await page.emulateMedia({ colorScheme: 'dark' });
            await waitForSystemTheme('dark', '#0f0f0f');
            await page.reload({ waitUntil: 'domcontentloaded' });
            await waitForSystemTheme('dark', '#0f0f0f');
        } finally {
            if (await input.isVisible()) {
                await input.fill(`/theme ${originalTheme}`);
                await input.press('Enter');
            }
        }

        // A fresh session has no usage yet: the header must not paint a context
        // ring or a fabricated window label before real token data exists.
        await page.locator('.agent-web-shell-tab-new').first().click();
        await page.waitForSelector('.agent-console', { timeout: 30_000 });
        await page.waitForTimeout(1200);
        check(await page.locator('.agent-web-header-meta .ui-progress-circle').count() === 0,
            'session without token usage rendered a context ring');
        check(await page.locator('.agent-web-header-meta .composer-meta-window').count() === 0,
            'session without context data rendered a window label');
    }


    // Teams route: cross-session messages group under their target session,
    // carry the sender title, filter by search and open the owning session.
    await page.goto(`${baseUrl}/teams`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForSelector('.agent-web-teams', { timeout: 20_000 });
    await page.waitForSelector('.agent-web-team-message', { timeout: 20_000 }).catch(() => undefined);
    check(await page.locator('.agent-web-team-message').count() >= 1,
        'teams page did not list the seeded cross-session message');
    const teamGroup = page.locator('.agent-web-team-group').filter({ hasText: 'Second project session' }).first();
    check(await teamGroup.count() === 1, 'teams page is missing the target session group');
    const teamText = await page.locator('.agent-web-teams').innerText();
    check(teamText.includes('Cross-session handoff: parity gate message'),
        'teams page is missing the cross-session message body');
    check(/from Parity workbench review/i.test(teamText), 'teams page is missing the sender session title');
    check(/1 message/i.test(teamText), 'teams group is missing its message count');

    await page.locator('.agent-web-teams-search').fill('no-such-team-message');
    await page.waitForFunction(() => document.querySelectorAll('.agent-web-team-message').length === 0, undefined, { timeout: 5000 });
    const emptyTeamText = await page.locator('.agent-web-teams').innerText();
    check(/no cross-session messages match this search\./i.test(emptyTeamText),
        `teams search did not report an empty result: ${JSON.stringify(emptyTeamText)}`);
    await page.locator('.agent-web-teams-search').fill('handoff');
    await page.waitForFunction(() => document.querySelectorAll('.agent-web-team-message').length === 1, undefined, { timeout: 5000 });
    await page.locator('.agent-web-team-message').first().click();
    await page.waitForFunction(() => location.pathname.endsWith('/session/smoke-ws2'), undefined, { timeout: 10_000 }).catch(() => undefined);
    check(new URL(page.url()).pathname.endsWith('/session/smoke-ws2'),
        `teams message did not open the owning session: ${page.url()}`);

    // Composer: deliver a cross-session message through `session.message.send`
    // and confirm it lands in the list after the page reloads.
    await page.goto(`${baseUrl}/teams`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForSelector('.agent-web-teams-send', { timeout: 20_000 });
    const targetValues = await page.locator('.agent-web-teams-target option')
        .evaluateAll(options => options.map(option => option.getAttribute('value') || ''));
    const teamTarget = targetValues.find(value => value && !value.includes('smoke-ws1')) || targetValues[1];
    check(!!teamTarget, 'teams composer has no target session to send to');
    if (teamTarget) {
        await page.locator('.agent-web-teams-target').selectOption(teamTarget);
        await page.locator('.agent-web-teams-draft').fill('Smoke handoff from the web composer');
        await page.locator('.agent-web-teams-send-button').click();
        await page.waitForFunction(
            () => /sent to /i.test(document.querySelector('.agent-web-teams')?.textContent || ''),
            undefined,
            { timeout: 10_000 }
        ).catch(() => undefined);
        await page.waitForFunction(
            () => Array.from(document.querySelectorAll('.agent-web-team-message-body'))
                .some(body => (body.textContent || '').includes('Smoke handoff from the web composer')),
            undefined,
            { timeout: 10_000 }
        ).catch(() => undefined);
        check(await page.locator('.agent-web-team-message-body')
            .filter({ hasText: 'Smoke handoff from the web composer' }).count() >= 1,
            'teams composer did not deliver the cross-session message');
    }

    // Teams paging: import a session with more cross-session messages than one
    // page (100) so the Load older control pages through the gateway.
    const pagingMessages = Array.from({ length: 105 }, (_value, index) => ({
        id: `paging-${index}`,
        role: 'user',
        content: `Paging fixture message ${index}`,
        createdAt: 1700000000000 + index,
        metadata: { kind: 'cross-session', fromSessionId: 'smoke-ws1' }
    }));
    const pagingImport = await fetch(`${baseUrl}/rpc`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            jsonrpc: '2.0', id: 'teams-paging', method: 'session.import',
            params: { sessionId: 'smoke-teams-paging', title: 'Teams paging fixture', messages: pagingMessages }
        })
    }).then(response => response.json());
    if (pagingImport.error) throw new Error(`teams paging fixture import failed: ${pagingImport.error.message}`);
    await page.goto(`${baseUrl}/teams`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForSelector('.agent-web-teams-load-more', { timeout: 20_000 }).catch(() => undefined);
    const pagedBefore = await page.locator('.agent-web-team-message').count();
    check(await page.locator('.agent-web-teams-load-more').count() === 1,
        `teams page did not offer loading older messages (loaded ${pagedBefore})`);
    if (await page.locator('.agent-web-teams-load-more').count() === 1) {
        await page.locator('.agent-web-teams-load-more').click();
        await page.waitForFunction(() => !document.querySelector('.agent-web-teams-load-more'), undefined, { timeout: 15_000 }).catch(() => undefined);
        const pagedAfter = await page.locator('.agent-web-team-message').count();
        const pagingText = await page.locator('.agent-web-teams').innerText();
        check(pagedAfter > pagedBefore && /Paging fixture message 0/i.test(pagingText),
            `loading older teams messages did not append the rest (${pagedBefore} -> ${pagedAfter})`);
        check(await page.locator('.agent-web-teams-load-more').count() === 0,
            'teams load-older control stayed visible after loading every page');
    }

    // Worktree commands run through the gateway worktree RPCs (shared
    // WorktreeManager) at the very end after every screenshot/assertion.
    await page.goto(`${baseUrl}/home`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForSelector('.home-session', { timeout: 10_000 });
    await page.locator('.home-session').filter({ hasText: 'Parity workbench review' }).first().click();
    await page.waitForSelector('textarea.agent-input', { timeout: 45_000 });
    const worktreeInput = page.locator('textarea.agent-input');
    await worktreeInput.fill('/worktree create smoke-wt');
    await worktreeInput.press('Enter');
    await page.waitForFunction(() => /tsdi\/smoke-wt/.test(
        Array.from(document.querySelectorAll('.console-toast, .agent-web-toast')).map(node => node.textContent || '').join(' ')
    ), undefined, { timeout: 15_000 }).catch(() => undefined);
    const worktreeToasts = await page.locator('.console-toast, .agent-web-toast').allInnerTexts();
    check(worktreeToasts.some(text => /Created worktree .*tsdi\/smoke-wt/.test(text)),
        `browser /worktree create did not create the worktree through the gateway: ${JSON.stringify(worktreeToasts)}`);
    const decodeProjectSegment = async () => page.evaluate(() => {
        const segment = location.pathname.split('/')[2] || '';
        try {
            const binary = atob(segment.replace(/-/g, '+').replace(/_/g, '/'));
            return new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
        } catch {
            return '';
        }
    });
    const worktreeProject = await page.waitForFunction(() => {
        const segment = location.pathname.split('/')[2] || '';
        try {
            const binary = atob(segment.replace(/-/g, '+').replace(/_/g, '/'));
            const decoded = new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
            return decoded.includes('.tsdi-worktrees/smoke-wt') ? decoded : false;
        } catch {
            return false;
        }
    }, undefined, { timeout: 10_000 }).then(handle => handle.jsonValue()).catch(() => decodeProjectSegment());
    check(String(worktreeProject || '').includes('.tsdi-worktrees/smoke-wt'),
        `browser /worktree create did not sync the routed workspace project: ${JSON.stringify(worktreeProject)}`);
    const gatewaySessionsAfterWorktree = await page.evaluate(async () => {
        const response = await fetch('/rpc', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 'worktree-workspace', method: 'session.list', params: {} })
        });
        return (await response.json()).result || [];
    });
    const smokeWs1Session = gatewaySessionsAfterWorktree.find(session => session.id === 'smoke-ws1');
    check(String(smokeWs1Session?.workspace || '').includes('.tsdi-worktrees/smoke-wt'),
        `gateway session workspace was not switched to the worktree: ${JSON.stringify(smokeWs1Session?.workspace)}`);
    await openWorkspaceFilesViaMenu(page);
    await page.waitForSelector('.agent-web-workspace', { timeout: 5000 });
    const worktreeRoot = String(smokeWs1Session?.workspace || '');
    await page.waitForFunction(expected =>
        [...document.querySelectorAll('.agent-web-workspace-row[data-workspace-path]')]
            .some(el => (el.getAttribute('data-workspace-path') || '').startsWith(expected)),
        worktreeRoot, { timeout: 5000 }).catch(() => undefined);
    const worktreeDrawerPaths = await page.locator('.agent-web-workspace-row[data-workspace-path]')
        .evaluateAll(els => els.map(el => el.getAttribute('data-workspace-path') || ''));
    check(worktreeDrawerPaths.length > 0
        && worktreeDrawerPaths.every(path => path.startsWith(worktreeRoot))
        && worktreeRoot.includes('.tsdi-worktrees/smoke-wt'),
        `workspace drawer did not switch to the worktree root: ${JSON.stringify(worktreeDrawerPaths)} (expected ${worktreeRoot})`);
    const worktreeCloseMenu = await openWorkspaceTreeMenu(page);
    await selectWorkspaceMenuAction(worktreeCloseMenu, /^(Close tab|关闭标签页)$/);
    await page.waitForSelector('.agent-web-workspace', { state: 'hidden', timeout: 3000 }).catch(() => undefined);
    await worktreeInput.fill('/worktree list');
    await worktreeInput.press('Enter');
    await page.waitForFunction(() => {
        const panel = document.querySelector('agent-console-text-overlay-panel');
        return !!panel && /Worktrees/.test(panel.textContent || '') && /tsdi\/smoke-wt/.test(panel.textContent || '');
    }, undefined, { timeout: 10_000 }).catch(() => undefined);
    const worktreePanel = await page.locator('agent-console-text-overlay-panel').innerText().catch(() => '');
    check(/Worktrees/.test(worktreePanel) && /tsdi\/smoke-wt/.test(worktreePanel),
        `browser /worktree list did not show the created worktree: ${JSON.stringify(worktreePanel)}`);

    // `/cd` switches the gateway session workspace, route project and drawer
    // (including an additional allowed root, not only the launch workspace).
    const ws2Workspace = String(gatewaySessionsAfterWorktree.find(session => session.id === 'smoke-ws2')?.workspace || '');
    check(!!ws2Workspace, 'fixture session smoke-ws2 has no workspace');
    if (ws2Workspace) {
        await worktreeInput.fill(`/cd ${ws2Workspace}`);
        await worktreeInput.press('Enter');
        const cdProject = await page.waitForFunction(expected => {
            const segment = location.pathname.split('/')[2] || '';
            try {
                const binary = atob(segment.replace(/-/g, '+').replace(/_/g, '/'));
                const decoded = new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
                return decoded === `workspace:${expected}`;
            } catch {
                return false;
            }
        }, ws2Workspace, { timeout: 10_000 }).then(() => `workspace:${ws2Workspace}`).catch(async () => decodeProjectSegment());
        check(cdProject === `workspace:${ws2Workspace}`,
            `browser /cd did not sync the routed workspace project: ${JSON.stringify(cdProject)}`);
        const gatewaySessionsAfterCd = await page.evaluate(async () => {
            const response = await fetch('/rpc', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jsonrpc: '2.0', id: 'cd-workspace', method: 'session.list', params: {} })
            });
            return (await response.json()).result || [];
        });
        const cdSession = gatewaySessionsAfterCd.find(session => session.id === 'smoke-ws1');
        check(String(cdSession?.workspace || '') === ws2Workspace,
            `gateway session workspace was not switched by /cd: ${JSON.stringify(cdSession?.workspace)}`);
        await openWorkspaceFilesViaMenu(page);
        await page.waitForSelector('.agent-web-workspace', { timeout: 5000 });
        await page.waitForFunction(expected =>
            [...document.querySelectorAll('.agent-web-workspace-row[data-workspace-path]')]
                .some(el => (el.getAttribute('data-workspace-path') || '').startsWith(expected)),
            ws2Workspace, { timeout: 5000 }).catch(() => undefined);
        const cdDrawerPaths = await page.locator('.agent-web-workspace-row[data-workspace-path]')
            .evaluateAll(els => els.map(el => el.getAttribute('data-workspace-path') || ''));
        check(cdDrawerPaths.length > 0 && cdDrawerPaths.every(path => path.startsWith(ws2Workspace)),
            `workspace drawer did not switch after /cd: ${JSON.stringify(cdDrawerPaths)} (expected ${ws2Workspace})`);
        const cdCloseMenu = await openWorkspaceTreeMenu(page);
        await selectWorkspaceMenuAction(cdCloseMenu, /^(Close tab|关闭标签页)$/);
        await page.waitForSelector('.agent-web-workspace', { state: 'hidden', timeout: 3000 }).catch(() => undefined);
    }


    // Goal pill above the composer: /goal create shows the opencode-style
    // status pill, the popover exposes the objective, and Pause/Resume/Clear
    // run through the gateway and keep the pill current.
    const goalInput = page.locator('textarea.agent-input').first();
    await goalInput.fill('/goal create Goal parity | Demonstrate goal pill and popover | goal pill visible');
    await goalInput.press('Enter');
    await page.waitForSelector('.input-goal-pill', { timeout: 15_000 });
    check(await page.locator('.input-goal').getAttribute('data-goal-status') === 'active',
        'goal pill did not render the active status after /goal create');
    check(/Following goal|正在执行目标/.test(await page.locator('.input-goal-pill').innerText()),
        'goal pill active label is missing');
    const goalStylesInstalled = await page.evaluate(() =>
        Array.from(document.querySelectorAll('style[data-tsdi-component-style]'))
            .some(el => (el.textContent || '').includes('.input-goal-pill')));
    check(goalStylesInstalled, 'goal pill @Component styles were not installed');
    await page.locator('.input-goal-pill').click();
    await page.waitForSelector('.input-goal-popover', { timeout: 5000 });
    const goalPopoverText = await page.locator('.input-goal-popover').innerText();
    check(goalPopoverText.includes('Demonstrate goal pill and popover'),
        'goal popover is missing the objective: ' + JSON.stringify(goalPopoverText));
    await page.locator('.input-goal-popover .input-goal-action').filter({ hasText: /^(Pause|暂停)$/ }).first().click();
    await page.waitForFunction(
        () => document.querySelector('.input-goal')?.getAttribute('data-goal-status') === 'paused',
        undefined, { timeout: 10_000 }
    ).catch(() => undefined);
    check(await page.locator('.input-goal').getAttribute('data-goal-status') === 'paused',
        'goal pill did not switch to paused after Pause');
    check(/Goal paused|目标已暂停/.test(await page.locator('.input-goal-pill').innerText()),
        'goal pill paused label is missing');
    await page.locator('.input-goal-pill').click();
    await page.waitForSelector('.input-goal-popover', { timeout: 5000 });
    await page.locator('.input-goal-popover .input-goal-action').filter({ hasText: /^(Resume|继续)$/ }).first().click();
    await page.waitForFunction(
        () => document.querySelector('.input-goal')?.getAttribute('data-goal-status') === 'active',
        undefined, { timeout: 10_000 }
    ).catch(() => undefined);
    check(await page.locator('.input-goal').getAttribute('data-goal-status') === 'active',
        'goal pill did not switch back to active after Resume');
    await page.locator('.input-goal-pill').click();
    await page.waitForSelector('.input-goal-popover', { timeout: 5000 });
    await page.locator('.input-goal-popover .input-goal-action').filter({ hasText: /^(Clear|清除)$/ }).first().click();
    await page.waitForSelector('.input-goal', { state: 'detached', timeout: 10_000 }).catch(() => undefined);
    check(await page.locator('.input-goal').count() === 0,
        'goal pill stayed visible after Clear');
    const goalAfterClear = await page.evaluate(async () => {
        const response = await fetch('/rpc', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                jsonrpc: '2.0', id: 'goal-clear-check', method: 'goal.get',
                params: { sessionId: 'smoke-ws1' }
            })
        });
        return (await response.json()).result;
    });
    check(goalAfterClear == null, 'gateway still reports a linked goal after Clear: ' + JSON.stringify(goalAfterClear));

    check(pageErrors.length === 0, `page errors: ${pageErrors.join('; ')}`);
    for (const visualDiff of visualDiffs) failures.push(`visual: ${visualDiff}`);
} catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
    if (pageErrors.length) console.error('page errors:', pageErrors.join('; '));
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
