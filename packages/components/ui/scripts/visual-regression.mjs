#!/usr/bin/env node
/**
 * Browser screenshot regression for the generated selection state matrix.
 *
 * Requires Playwright Chromium. When Chromium cannot start (missing system
 * libraries), the gate is skipped explicitly unless VISUAL_REQUIRED=1.
 * Set VISUAL_UPDATE=1 to refresh baselines in a fixed browser image.
 */
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pagePath = join(root, 'docs', 'catalog-states.html');
const baselineDir = join(root, 'scripts', 'visual-baseline');
const actualDir = join(root, 'scripts', 'visual-actual');
const themes = ['light', 'dark', 'high-contrast'];
const visualStates = ['selected', 'readonly', 'error'];

if (!existsSync(pagePath)) {
    console.error('[VISUAL-FAIL] missing', pagePath, '- run npm run catalog:states first');
    process.exit(1);
}

const localLibs = process.env.PLAYWRIGHT_LD_LIBRARY_PATH || '/tmp/playwright-libs/usr/lib/x86_64-linux-gnu';
const env = { ...process.env };
if (existsSync(localLibs) && !env.LD_LIBRARY_PATH) {
    env.LD_LIBRARY_PATH = localLibs;
}

let chromium;
try {
    ({ chromium } = require('playwright'));
} catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (process.env.VISUAL_REQUIRED === '1') {
        console.error('[VISUAL-FAIL] playwright unavailable:', message);
        process.exit(1);
    }
    console.log('[VISUAL-SKIP] playwright unavailable:', message);
    process.exit(0);
}

let browser;
try {
    browser = await chromium.launch({ env });
} catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (process.env.VISUAL_REQUIRED === '1') {
        console.error('[VISUAL-FAIL] chromium could not start:', message);
        process.exit(1);
    }
    console.log('[VISUAL-SKIP] chromium could not start:', message);
    process.exit(0);
}

const normalize = (file) => {
    if (!existsSync(file)) {
        return undefined;
    }
    return readFileSync(file);
};

let PNG;
try {
    ({ PNG } = require('playwright-core/lib/utilsBundle'));
} catch {
    PNG = undefined;
}

/** Exact bytes are too brittle for font/GPU antialiasing; allow tiny pixel noise. */
function samePng(expected, actual) {
    if (!PNG) {
        return expected.equals(actual);
    }
    try {
        const left = PNG.sync.read(expected);
        const right = PNG.sync.read(actual);
        if (left.width !== right.width || left.height !== right.height) {
            return false;
        }
        const total = left.width * left.height;
        const allowed = Math.max(4, Math.floor(total * 0.001));
        let changed = 0;
        for (let index = 0; index < left.data.length; index += 4) {
            let delta = 0;
            for (let channel = 0; channel < 4; channel += 1) {
                delta = Math.max(delta, Math.abs(left.data[index + channel] - right.data[index + channel]));
            }
            if (delta > 8) {
                changed += 1;
                if (changed > allowed) {
                    return false;
                }
            }
        }
        return true;
    } catch {
        return expected.equals(actual);
    }
}

try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(pagePath).href);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts?.ready);
    await page.addStyleTag({
        content: '* { animation: none !important; transition: none !important; caret-color: transparent !important; }'
    });
    mkdirSync(baselineDir, { recursive: true });
    mkdirSync(actualDir, { recursive: true });

    let failed = 0;
    const errors = [];
    const targets = [
        { name: 'select', selector: '.select-list' },
        { name: 'autocomplete', selector: '.ui-autocomplete' },
        { name: 'datatable', selector: '.ui-data-table', compactOnly: true }
    ];
    for (const density of ['standard', 'compact']) {
        await page.evaluate(value => { document.documentElement.dataset.density = value; }, density);
        const states = density === 'compact' ? ['selected'] : visualStates;
        for (const theme of themes) {
            for (const state of states) {
                for (const entry of targets) {
                    if (entry.compactOnly && density !== 'compact') {
                        continue;
                    }
                    const target = page.locator(`.matrix-card[data-theme="${theme}"][data-state="${state}"] ${entry.selector}`);
                    if (await target.count() === 0) {
                        console.error(`[VISUAL-FAIL] missing ${entry.name} card for ${theme}/${state}`);
                        failed += 1;
                        continue;
                    }
                    const suffix = density === 'compact' ? '-compact' : '';
                    const name = `${entry.name}-${theme}-${state}${suffix}.png`;
                    const actual = join(actualDir, name);
                    await target.screenshot({ path: actual, animations: 'disabled' });
                    const expectedPath = join(baselineDir, name);
                    const expected = normalize(expectedPath);
                    if (!expected || process.env.VISUAL_UPDATE === '1') {
                        writeFileSync(expectedPath, readFileSync(actual));
                        unlinkSync(actual);
                        console.log(`[VISUAL-UPDATE] ${name}`);
                        continue;
                    }
                    if (!samePng(expected, readFileSync(actual))) {
                        failed += 1;
                        console.error(`[VISUAL-FAIL] ${name} differs; compare ${expectedPath} with ${actual}`);
                    } else {
                        unlinkSync(actual);
                    }
                }
            }
        }
    }
    await page.evaluate(() => { document.documentElement.dataset.density = 'standard'; });
    for (const theme of themes) {
        const card = `.matrix-card[data-theme="${theme}"][data-state="selected"]`;
        const capture = async (name, locator) => {
            const actual = join(actualDir, name);
            await locator.screenshot({ path: actual, animations: 'disabled' });
            const expectedPath = join(baselineDir, name);
            const expected = normalize(expectedPath);
            if (!expected || process.env.VISUAL_UPDATE === '1') {
                writeFileSync(expectedPath, readFileSync(actual));
                unlinkSync(actual);
                console.log(`[VISUAL-UPDATE] ${name}`);
                return;
            }
            if (!samePng(expected, readFileSync(actual))) {
                failed += 1;
                console.error(`[VISUAL-FAIL] ${name} differs; compare ${expectedPath} with ${actual}`);
            } else {
                unlinkSync(actual);
            }
        };

        const option = page.locator(`${card} .select-option`).nth(1);
        if (await option.count()) {
            await option.hover();
            await page.waitForTimeout(180);
            await capture(`select-${theme}-hover.png`, page.locator(`${card} .select-list`));
        }

        const button = page.locator(`${card} ui-button button`).first();
        if (await button.count()) {
            await button.hover();
            await page.waitForTimeout(180);
            await capture(`button-${theme}-hover.png`, button);
            await page.mouse.down();
            await page.waitForTimeout(80);
            await capture(`button-${theme}-active.png`, button);
            await page.mouse.up();
        }
    }

    const extraTargets = [
        { name: 'datatable', selector: '.ui-data-table', state: 'selected' },
        { name: 'datatable', selector: '.ui-data-table', state: 'loading' },
        { name: 'datatable', selector: '.ui-data-table', state: 'empty' },
        { name: 'datatable', selector: '.ui-data-table', state: 'error' },
        { name: 'checkbox', selector: '.ui-checkbox', state: 'default' },
        { name: 'checkbox', selector: '.ui-checkbox', state: 'selected' },
        { name: 'checkbox', selector: '.ui-checkbox', state: 'disabled' },
        { name: 'button', selector: 'ui-button button[data-matrix-focus="true"]', state: 'focus' },
        { name: 'button', selector: 'ui-button:nth-of-type(2) button', state: 'loading' },
        { name: 'button', selector: 'ui-button:nth-of-type(3) button', state: 'default' },
        { name: 'menu-bar', selector: '.menu-bar', state: 'open' },
        { name: 'select', selector: '.select-list', state: 'disabled' },
        { name: 'autocomplete', selector: '.ui-autocomplete', state: 'disabled' },
        { name: 'tree-select', selector: '.ui-tree-select', state: 'disabled' },
        { name: 'cascader', selector: '.ui-cascader', state: 'disabled' },
        { name: 'textfield', selector: '.ui-text-field', state: 'disabled' },
        { name: 'progress', selector: '.ui-progress', state: 'default' },
        { name: 'tabs', selector: '.tab-bar', state: 'selected' },
        { name: 'menu-bar', selector: '.menu-bar', state: 'selected' },
        { name: 'toast', selector: '.console-toast-card', state: 'open' },
        { name: 'progress', selector: '.ui-progress', state: 'loading' },
        { name: 'spinner', selector: '.ui-spinner', state: 'default' },
        { name: 'textfield', selector: '.ui-text-field', state: 'error' },
        { name: 'textfield', selector: '.ui-text-field', state: 'readonly' },
        { name: 'tree-select', selector: '.ui-tree-select', state: 'readonly' },
        { name: 'tree-select', selector: '.ui-tree-select', state: 'error' },
        { name: 'cascader', selector: '.ui-cascader', state: 'readonly' },
        { name: 'cascader', selector: '.ui-cascader', state: 'error' }
    ];
    await page.evaluate(() => { document.documentElement.dataset.density = 'standard'; });
    for (const theme of themes) {
        for (const entry of extraTargets) {
            const target = page.locator(`.matrix-card[data-theme="${theme}"][data-state="${entry.state}"] ${entry.selector}`);
            if (await target.count() === 0) {
                console.error(`[VISUAL-FAIL] missing ${entry.name} card for ${theme}/${entry.state}`);
                failed += 1;
                continue;
            }
            const name = `${entry.name}-${theme}-${entry.state}.png`;
            const actual = join(actualDir, name);
            await target.screenshot({ path: actual, animations: 'disabled' });
            const expectedPath = join(baselineDir, name);
            const expected = normalize(expectedPath);
            if (!expected || process.env.VISUAL_UPDATE === '1') {
                writeFileSync(expectedPath, readFileSync(actual));
                unlinkSync(actual);
                console.log(`[VISUAL-UPDATE] ${name}`);
            } else if (!samePng(expected, readFileSync(actual))) {
                failed += 1;
                console.error(`[VISUAL-FAIL] ${name} differs; compare ${expectedPath} with ${actual}`);
            } else {
                unlinkSync(actual);
            }

            const hoverSelector = entry.name === 'datatable' ? '.ui-data-table-row[role="row"]:not(.is-selected)'
                : entry.name === 'tabs' ? '.tab'
                    : entry.name === 'menu-bar' ? '.menu-bar-trigger'
                        : undefined;
            if (hoverSelector && entry.state === 'selected') {
                const hoverTarget = page.locator(`.matrix-card[data-theme="${theme}"][data-state="${entry.state}"] ${entry.selector} ${hoverSelector}`).first();
                if (await hoverTarget.count()) {
                    await hoverTarget.hover();
                    await page.waitForTimeout(180);
                    const hoverName = `${entry.name}-${theme}-hover.png`;
                    const hoverActual = join(actualDir, hoverName);
                    await target.screenshot({ path: hoverActual, animations: 'disabled' });
                    const hoverExpectedPath = join(baselineDir, hoverName);
                    const hoverExpected = normalize(hoverExpectedPath);
                    if (!hoverExpected || process.env.VISUAL_UPDATE === '1') {
                        writeFileSync(hoverExpectedPath, readFileSync(hoverActual));
                        unlinkSync(hoverActual);
                        console.log(`[VISUAL-UPDATE] ${hoverName}`);
                    } else if (!samePng(hoverExpected, readFileSync(hoverActual))) {
                        failed += 1;
                        console.error(`[VISUAL-FAIL] ${hoverName} differs; compare ${hoverExpectedPath} with ${hoverActual}`);
                    } else {
                        unlinkSync(hoverActual);
                    }

                    await page.mouse.down();
                    await page.waitForTimeout(80);
                    const activeName = `${entry.name}-${theme}-active.png`;
                    const activeActual = join(actualDir, activeName);
                    await target.screenshot({ path: activeActual, animations: 'disabled' });
                    const activeExpectedPath = join(baselineDir, activeName);
                    const activeExpected = normalize(activeExpectedPath);
                    if (!activeExpected || process.env.VISUAL_UPDATE === '1') {
                        writeFileSync(activeExpectedPath, readFileSync(activeActual));
                        unlinkSync(activeActual);
                        console.log(`[VISUAL-UPDATE] ${activeName}`);
                    } else if (!samePng(activeExpected, readFileSync(activeActual))) {
                        failed += 1;
                        console.error(`[VISUAL-FAIL] ${activeName} differs; compare ${activeExpectedPath} with ${activeActual}`);
                    } else {
                        unlinkSync(activeActual);
                    }
                    await page.mouse.up();
                }
            }
        }
    }

    // Narrow + RTL row: selection surfaces and the table must not clip or
    // overflow when the host flips writing direction and shrinks the viewport.
    await page.setViewportSize({ width: 390, height: 900 });
    await page.evaluate(() => {
        document.documentElement.setAttribute('dir', 'rtl');
        document.documentElement.dataset.density = 'standard';
    });
    for (const theme of themes) {
        for (const entry of [
            { name: 'select', selector: '.select-list' },
            { name: 'autocomplete', selector: '.ui-autocomplete' },
            { name: 'datatable', selector: '.ui-data-table' }
        ]) {
            const target = page.locator(`.matrix-card[data-theme="${theme}"][data-state="selected"] ${entry.selector}`);
            if (await target.count() === 0) {
                console.error(`[VISUAL-FAIL] missing ${entry.name} card for ${theme}/rtl-narrow`);
                failed += 1;
                continue;
            }
            const name = `${entry.name}-${theme}-rtl-narrow.png`;
            const actual = join(actualDir, name);
            await target.screenshot({ path: actual, animations: 'disabled' });
            const expectedPath = join(baselineDir, name);
            const expected = normalize(expectedPath);
            if (!expected || process.env.VISUAL_UPDATE === '1') {
                writeFileSync(expectedPath, readFileSync(actual));
                unlinkSync(actual);
                console.log(`[VISUAL-UPDATE] ${name}`);
            } else if (!samePng(expected, readFileSync(actual))) {
                failed += 1;
                console.error(`[VISUAL-FAIL] ${name} differs; compare ${expectedPath} with ${actual}`);
            } else {
                unlinkSync(actual);
            }
        }
    }
    await page.evaluate(() => document.documentElement.removeAttribute('dir'));

    // Responsive menus/layout: at phone widths overlays clamp to the viewport
    // and the workspace layout stacks instead of forcing three columns.
    const responsiveSnapshot = async (width) => {
        await page.setViewportSize({ width, height: 844 });
        return await page.evaluate(() => {
            document.getElementById('responsive-fixture')?.remove();
            const host = document.createElement('div');
            host.id = 'responsive-fixture';
            host.style.cssText = 'position:fixed;inset:0;z-index:99999;overflow:auto;background:#fff;color:#111;';
            host.innerHTML = `
                <div class="workspace-layout" style="height:700px;--workspace-left:20%;--workspace-right:24%">
                    <div class="workspace-layout-main">
                        <section class="workspace-pane workspace-layout-left">Left</section>
                        <div class="workspace-splitter workspace-splitter-left"></div>
                        <section class="workspace-pane workspace-layout-center">Center</section>
                        <div class="workspace-splitter workspace-splitter-right"></div>
                        <section class="workspace-pane workspace-layout-right">Right</section>
                    </div>
                </div>
                <div class="ui-context-menu" style="position:fixed;left:300px;top:700px">
                    <button class="ui-context-menu-item">A very long context menu item that would overflow a narrow phone viewport</button>
                </div>
                <div class="ui-popover-popup" style="position:fixed;left:8px;top:8px">
                    <span class="ui-popover-line">A long popover line that must stay inside the phone viewport width without clipping.</span>
                </div>`;
            document.body.appendChild(host);
            const menu = host.querySelector('.ui-context-menu');
            const popover = host.querySelector('.ui-popover-popup');
            const layoutMain = host.querySelector('.workspace-layout-main');
            const left = host.querySelector('.workspace-layout-left');
            const splitter = host.querySelector('.workspace-splitter-left');
            const menuRect = menu.getBoundingClientRect();
            const popoverRect = popover.getBoundingClientRect();
            const leftRect = left.getBoundingClientRect();
            return {
                width: window.innerWidth,
                menuWidth: menuRect.width,
                menuHeight: menuRect.height,
                popoverWidth: popoverRect.width,
                menuItemWhiteSpace: getComputedStyle(menu.querySelector('.ui-context-menu-item')).whiteSpace,
                layoutDirection: getComputedStyle(layoutMain).flexDirection,
                leftWidth: leftRect.width,
                splitterDisplay: getComputedStyle(splitter).display
            };
        });
    };

    const phone = await responsiveSnapshot(390);
    if (phone.menuWidth > phone.width + 1) {
        errors.push(`[VISUAL-FAIL] context menu exceeds phone viewport: ${JSON.stringify(phone)}`);
    }
    if (phone.popoverWidth > phone.width + 1) {
        errors.push(`[VISUAL-FAIL] popover exceeds phone viewport: ${JSON.stringify(phone)}`);
    }
    if (phone.layoutDirection !== 'column' || phone.splitterDisplay === 'none' || phone.leftWidth > phone.width + 1) {
        errors.push(`[VISUAL-FAIL] workspace layout did not stack on phone: ${JSON.stringify(phone)}`);
    }
    const desktop = await responsiveSnapshot(1200);
    if (desktop.layoutDirection === 'column') {
        errors.push(`[VISUAL-FAIL] workspace layout stayed stacked on desktop: ${JSON.stringify(desktop)}`);
    }
    await page.evaluate(() => document.getElementById('responsive-fixture')?.remove());
    for (const message of errors) {
        failed += 1;
        console.error(message);
    }

    if (failed) {
        process.exit(1);
    }
    console.log('[VISUAL-OK]');
} finally {
    await browser.close();
}
