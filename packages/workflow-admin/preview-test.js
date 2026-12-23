/**
 * Real-browser verification for the workflow admin, served by the framework's
 * HTTP microservice (`serve.ts`).
 *
 * Usage:
 *   npx ts-node -r tsconfig-paths/register build.ts
 *   node preview-test.js
 *
 * Requires Playwright + a Chromium runtime. Writes designer/preview.png.
 */
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const DESIGNER_DIR = __dirname;
// The page inlines ~4.5 KB of bootstrap bytes that the build measurement
// excludes. This gate covers everything the designer route loads (shell +
// designer + the common widgets it mounts); `build.ts` gates the shell alone
// (500 KB) and breaks the route payload down by owner.
const INITIAL_JS_BUDGET = Number(process.env.DESIGNER_PAGE_JS_BUDGET || 1_960_000);
const PACKAGE_DIR = DESIGNER_DIR;

/** Click a management menu entry after scrolling it into the popup viewport. */
async function clickMenuEntry(page, menuId) {
    await page.evaluate(id => {
        const item = document.querySelector(`[data-menu-id="${id}"]`);
        item?.scrollIntoView({ block: 'center' });
    }, menuId);
    await page.locator(`[data-menu-id="${menuId}"]`).click();
}

function freePort() {
    return new Promise((resolve, reject) => {
        const server = net.createServer();
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            const port = address && typeof address === 'object' ? address.port : 0;
            server.close(() => resolve(port));
        });
    });
}

async function waitForServer(base) {
    const started = Date.now();
    while (Date.now() - started < 180000) {
        try {
            const response = await fetch(`${base}/api/workflows`);
            if (response.ok) {
                return;
            }
        } catch {
            // ts-node is still compiling / the HTTP microservice is binding.
        }
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('workflow HTTP microservice did not start');
}

function startDesignerServer(port) {
    return spawn(
        process.execPath,
        [
            '-r', 'ts-node/register',
            '-r', 'tsconfig-paths/register',
            path.join(DESIGNER_DIR, 'serve.ts'),
            String(port)
        ],
        {
            cwd: PACKAGE_DIR,
            env: process.env,
            stdio: ['ignore', 'pipe', 'pipe']
        }
    );
}

(async () => {
    if (!fs.existsSync(path.join(DESIGNER_DIR, 'main.js'))) {
        throw new Error('workflow-admin/main.js missing; run the workflow-admin build first');
    }
    const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsdi-workflow-preview-'));
    const previousDb = process.env.WORKFLOW_DB_FILE;
    process.env.WORKFLOW_DB_FILE = path.join(dbDir, 'workflows.db');
    process.env.WORKFLOW_ADMIN_AUTH_ENABLED = 'false';
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    const server = startDesignerServer(port);
    let serverOutput = '';
    server.stdout.on('data', chunk => { serverOutput += chunk.toString(); });
    server.stderr.on('data', chunk => { serverOutput += chunk.toString(); });

    try {
        await waitForServer(base);
        const browser = await chromium.launch({
            headless: true,
            executablePath: process.env.CHROME_PATH || undefined,
            args: process.env.CHROME_PATH ? ['--no-sandbox'] : []
        });
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        const errors = [];
        page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
        page.on('pageerror', error => errors.push(error.message));

        await page.goto(`${base}/`, { waitUntil: 'networkidle' });
        await page.waitForSelector('.workflow-node', { timeout: 15000 });
        // Exercise a real node drag while the mouse remains pressed, not just
        // the final model state after mouseup.
        const dragNode = page.locator('.workflow-node[data-node-id="task_1"]');
        const dragStart = await dragNode.boundingBox();
        await page.mouse.move(dragStart.x + dragStart.width / 2, dragStart.y + dragStart.height / 2);
        await page.mouse.down();
        await page.mouse.move(dragStart.x + dragStart.width / 2 + 60, dragStart.y + dragStart.height / 2 + 35, { steps: 5 });
        await page.waitForTimeout(100);
        const dragDuring = await dragNode.boundingBox();
        await page.mouse.up();
        if (Math.abs(dragDuring.x - dragStart.x) < 20) {
            throw new Error(`Node did not move during drag: ${JSON.stringify({ dragStart, dragDuring })}`);
        }
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForSelector('.workflow-node', { timeout: 15000 });
        const before = await page.evaluate(() => {
            const edge = document.querySelector('.workflow-edge');
            const box = edge?.getBoundingClientRect();
            const port = document.querySelector('.workflow-node-port');
            const portHitSize = port ? parseFloat(getComputedStyle(port).width) : 0;
            const paneOverflow = ['.workspace-layout-left', '.workspace-layout-center', '.workspace-layout-right', '.workspace-layout-bottom']
                .map(selector => getComputedStyle(document.querySelector(selector)).overflowY);
            return {
                portHitSize,
                nodes: document.querySelectorAll('.workflow-node').length,
                edges: document.querySelectorAll('.workflow-edge').length,
                palette: document.querySelectorAll('.workflow-palette-item').length,
                title: document.querySelector('.workflow-toolbar-title')?.textContent,
                status: document.querySelector('.workflow-statusbar')?.textContent,
                edgeVisible: !!box && (box.width > 0 || box.height > 0),
                edgeNamespace: edge?.namespaceURI,
                panesScrollable: paneOverflow.every(value => value === 'auto' || value === 'scroll'),
                bottomHidden: document.querySelector('.workspace-layout-bottom')?.hasAttribute('hidden') === true,
                statusbarOutsideBottom: !document.querySelector('.workspace-layout-bottom .workflow-statusbar'),
                statusbarVisible: !!document.querySelector('.workflow-statusbar')
            };
        });
        const initialJsBytes = await page.evaluate(() => performance.getEntriesByType('resource')
            .filter(entry => /\.js($|\?)/.test(entry.name))
            .reduce((sum, entry) => sum + (entry.encodedBodySize || entry.transferSize || 0), 0));
        const initialJsUrls = await page.evaluate(() => performance.getEntriesByType('resource')
            .filter(entry => /\.js($|\?)/.test(entry.name))
            .map(entry => entry.name));

        // The Node-RED style application menu opens, lists grouped commands and
        // closes again (Escape or an outside click are the shared menu behavior).
        const menuTrigger = page.locator('.workflow-management-menu .menu-bar-trigger');
        await menuTrigger.click();
        const menuOpen = await page.locator('.workflow-management-menu .menu-bar-popup').isVisible();
        const menuEntries = await page.locator('.workflow-management-menu .menu-bar-item').count();
        await page.keyboard.press('Escape');
        await page.waitForTimeout(80);
        const menuClosed = !(await page.locator('.workflow-management-menu .menu-bar-popup').isVisible());

        // Real pointer clicks inside the menu must reach the item: the
        // document-level outside-press handler has to contain the menu root.
        await menuTrigger.click();
        await clickMenuEntry(page, 'toggle-json');
        await page.waitForTimeout(150);
        const menuItemClick = await page.locator('.workflow-json-panel').count() > 0;
        await page.locator('.workflow-json-head .workflow-btn').first().click();
        await page.waitForTimeout(100);

        await page.keyboard.press('Shift+Slash');
        await page.waitForSelector('.workflow-shortcuts-panel', { timeout: 3000 });
        const shortcutsOpened = await page.locator('.workflow-shortcuts-panel').count() > 0;
        await page.keyboard.press('Escape');
        await page.waitForTimeout(100);
        const shortcutsClosed = await page.locator('.workflow-shortcuts-panel').count() === 0;

        // Palette search filters registered components without changing the registry.
        const paletteSearch = page.locator('.workflow-palette-search-input');
        await paletteSearch.fill('http');
        await page.waitForTimeout(120);
        const paletteFiltered = await page.locator('.workflow-palette-item').count();
        await paletteSearch.fill('');
        await page.waitForTimeout(120);
        const paletteRestored = await page.locator('.workflow-palette-item').count();

        // Selection actions stay disabled until a node or connection is selected.
        const deleteButton = page.locator('.workflow-toolbar .workflow-btn-danger');
        const deleteDisabledBefore = await deleteButton.isDisabled();

        // Code field uses the open-source CodeMirror editor; property form validates.
        await page.locator('.workflow-palette-item[data-node-type="function"]').click();
        await page.waitForSelector('.workflow-node[data-node-id="function_1"]', { timeout: 5000 });
        await page.waitForSelector('.workflow-field[data-field-key="code"] .cm-editor', { timeout: 5000 });
        const codeEditor = await page.locator('.workflow-field[data-field-key="code"] .cm-editor').count() > 0;
        const codeText = await page.locator('.workflow-field[data-field-key="code"] .cm-editor').textContent();
        const lazyEditorChunk = await page.evaluate(loaded => performance.getEntriesByType('resource')
            .some(entry => /\.js($|\?)/.test(entry.name) && !loaded.includes(entry.name)), initialJsUrls);
        const nameInput = page.locator('.workflow-inspector-name');
        await nameInput.fill('');
        await page.waitForTimeout(300);
        const formInvalid = await page.locator('.workflow-field-error').count() > 0;
        await nameInput.fill('Function Node');
        await page.waitForTimeout(300);
        const formValid = await page.evaluate(() =>
            window.workflowDesigner.designer.nodes.find(node => node.id === 'function_1')?.name === 'Function Node'
        );
        const deleteEnabledAfter = !(await deleteButton.isDisabled());

        // Workflow-aware completion: context/variables and configured actions.
        await page.locator('.workflow-field[data-field-key="code"] .cm-editor').click();
        await page.keyboard.press('Control+A');
        await page.keyboard.type('context.');
        await page.waitForTimeout(600);
        const envHints = await page.locator('.cm-tooltip-autocomplete li').allTextContents();
        const hintEnv = envHints.includes('actions') || envHints.includes('variables');
        await page.keyboard.press('Escape');
        await page.keyboard.press('Control+A');
        await page.keyboard.type('context.actions.');
        await page.keyboard.press('Control+Space');
        await page.waitForTimeout(400);
        const actionHints = await page.locator('.cm-tooltip-autocomplete li').allTextContents();
        const hintAction = actionHints.includes('loadInput');
        await page.keyboard.press('Escape');

        // Enter inserts a newline even while the completion popup is open;
        // Tab is the explicit accept key.
        await page.keyboard.press('Control+A');
        await page.keyboard.type('con');
        // Wait for the debounced lint pass to settle; a stale marker from the
        // previous snippet must not be mistaken for a partial-input error.
        await page.waitForFunction(() => {
            const status = document.querySelector('.workflow-field[data-field-key="code"] .workflow-code-status')?.textContent || '';
            return !status.includes('⚠') && !status.includes('△');
        }, { timeout: 3000 }).catch(() => undefined);
        const partialStatus = (await page.locator('.workflow-field[data-field-key="code"] .workflow-code-status').textContent()) || '';
        const partialClean = !partialStatus.includes('⚠') && !partialStatus.includes('△');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(120);
        const enterNewline = await page.evaluate(() => {
            const value = document.querySelector('.workflow-field[data-field-key="code"] textarea')?.value || '';
            return value.includes('con\n') && !value.includes('const');
        });
        await page.keyboard.press('Control+A');
        await page.keyboard.type('con');
        await page.waitForTimeout(500);
        await page.keyboard.press('Tab');
        await page.waitForTimeout(120);
        const tabAccepts = await page.evaluate(() =>
            (document.querySelector('.workflow-field[data-field-key="code"] textarea')?.value || '') === 'const'
        );

        // Syntax errors must surface without hovering the tiny gutter marker:
        // the status row below the editor turns into `⚠ … (line:col)`.
        await page.locator('.workflow-field[data-field-key="code"] .cm-editor').click();
        await page.keyboard.press('Control+A');
        await page.keyboard.type('return (;');
        await page.waitForTimeout(700);
        const lintStatus = (await page.locator('.workflow-field[data-field-key="code"] .workflow-code-status').textContent() || '').trim();
        const lintMarker = await page.locator('.workflow-field[data-field-key="code"] .cm-lint-marker-error').count();
        const lintLine = await page.locator('.workflow-field[data-field-key="code"] .cm-lintRange-error').count();
        const lintInvalid = lintStatus.includes('⚠') && lintStatus.includes('(1:');

        // Editing in the CodeMirror editor must persist to the node config.
        await page.locator('.workflow-field[data-field-key="code"] .cm-editor').click();
        await page.keyboard.press('Control+A');
        await page.keyboard.type('return 42;');
        // Code edits are debounced; wait past the quiet period (and then some).
        await page.waitForTimeout(700);
        const codeApplied = await page.evaluate(() =>
            window.workflowDesigner.designer.nodes.find(node => node.id === 'function_1')?.config?.code === 'return 42;'
        );
        const lintCleared = ((await page.locator('.workflow-field[data-field-key="code"] .workflow-code-status').textContent()) || '').includes('Ctrl+Space');
        const jsHighlighted = await page.locator('.workflow-field[data-field-key="code"] .cm-content .wf-code-keyword').count() > 0;
        // CodeMirror 6 search panel is available from the same keymap.
        await page.locator('.workflow-field[data-field-key="code"] .cm-editor').click();
        await page.keyboard.press('Control+f');
        await page.waitForTimeout(150);
        const cmSearch = await page.locator('.cm-panel.cm-search').count() > 0;
        await page.keyboard.press('Escape');

        // Semantic checks run on top of the syntax parse: undefined names,
        // unused locals, const rebinding and duplicate JSON keys.
        const codeStatus = page.locator('.workflow-field[data-field-key="code"] .workflow-code-status');
        await page.locator('.workflow-field[data-field-key="code"] .cm-editor').click();
        await page.keyboard.press('Control+A');
        await page.keyboard.type('return missing.value;');
        await page.waitForTimeout(800);
        const semanticUndefined = ((await codeStatus.textContent()) || '').includes('missing')
            && ((await codeStatus.textContent()) || '').includes('△');
        await page.keyboard.press('Control+A');
        await page.keyboard.type('const unused = 1;\nreturn 42;');
        await page.waitForTimeout(800);
        const semanticUnused = ((await codeStatus.textContent()) || '').includes('unused');
        await page.keyboard.press('Control+A');
        await page.keyboard.type('const value = 1;\nvalue = 2;\nreturn value;');
        await page.waitForTimeout(800);
        const semanticConstant = ((await codeStatus.textContent()) || '').includes('⚠');
        await page.keyboard.press('Control+A');
        await page.keyboard.type('return 42;');
        await page.waitForTimeout(800);

        // JSON fields use the same editor but are validated as JSON, not as an
        // async function body (`{"ok": true}` must not report a syntax error).
        // Use the existing task so the document/connection graph is unchanged.
        await page.locator('.workflow-node[data-node-id="task_1"]').click();
        await page.waitForTimeout(150);
        await page.locator('.workflow-field[data-field-key="result"] .workflow-field-mode').click();
        await page.waitForSelector('.workflow-field[data-field-key="result"] .cm-editor', { timeout: 5000 });
        const jsonStatus = page.locator('.workflow-field[data-field-key="result"] .workflow-code-status');
        const jsonValidDefault = !((await jsonStatus.textContent()) || '').includes('⚠');
        await page.locator('.workflow-field[data-field-key="result"] .cm-editor').click();
        await page.keyboard.press('Control+A');
        await page.keyboard.type('{"approved": true}');
        await page.waitForTimeout(700);
        const jsonValid = !((await jsonStatus.textContent()) || '').includes('⚠');
        const jsonHighlighted = await page
            .locator('.workflow-field[data-field-key="result"] .cm-content .wf-code-property, '
                + '.workflow-field[data-field-key="result"] .cm-content .wf-code-string')
            .count() > 0;
        await page.keyboard.press('Control+A');
        await page.keyboard.press('Backspace');
        await page.keyboard.type('{"approved": true, "approved": false}');
        await page.waitForTimeout(1200);
        const jsonDuplicateText = (await jsonStatus.textContent()) || '';
        const jsonDuplicate = jsonDuplicateText.includes('△') && jsonDuplicateText.includes('approved');
        await page.keyboard.press('Control+A');
        await page.keyboard.press('Backspace');
        await page.keyboard.type('{"approved": }');
        await page.waitForTimeout(700);
        const jsonInvalid = ((await jsonStatus.textContent()) || '').includes('⚠');
        // Restore the original config before the run step.
        await page.keyboard.press('Control+A');
        await page.keyboard.type('{"approved": true}');
        await page.waitForTimeout(700);
        await page.locator('.workflow-field[data-field-key="result"] .workflow-field-mode').click();
        await page.waitForTimeout(150);

        // Autosave persists edits through the real HTTP store.
        await page.waitForTimeout(1200);
        const autosaved = await (await fetch(`${base}/api/workflows/workflow_demo`)).json();
        const autosaveName = autosaved?.nodes?.find(node => node.id === 'function_1')?.name;
        const autosaveCode = autosaved?.nodes?.find(node => node.id === 'function_1')?.config?.code;
        const autosaveState = (await page.locator('.workflow-save-state').textContent() || '').trim();

        // Property form: conditional fields, grouped sections, placeholders and reset.
        await page.locator('.workflow-node[data-node-id="condition_1"]').click();
        await page.waitForTimeout(150);
        const operatorSelect = page.locator('.workflow-field[data-field-key="operator"] select.workflow-select');
        const optionCount = await operatorSelect.locator('option').count();
        const compareHidden = await page.locator('.workflow-field[data-field-key="value"]').count() === 0;
        await operatorSelect.selectOption('equals');
        await page.waitForTimeout(150);
        const compareVisible = await page.locator('.workflow-field[data-field-key="value"]').count() > 0;
        await operatorSelect.selectOption('truthy');
        await page.waitForTimeout(150);
        const compareHiddenAgain = await page.locator('.workflow-field[data-field-key="value"]').count() === 0;

        await page.locator('.workflow-node[data-node-id="task_1"]').click();
        await page.waitForTimeout(150);
        const actionPlaceholder = await page.locator('.workflow-field[data-field-key="action"] input').getAttribute('placeholder');
        const groupTitles = await page.locator('.workflow-field-group-title').allTextContents();
        const retry = page.locator('.workflow-field[data-field-key="retry"] input');
        await retry.fill('5');
        await page.waitForTimeout(150);
        const retrySet = await page.evaluate(() =>
            window.workflowDesigner.designer.nodes.find(node => node.id === 'task_1')?.config?.retry === 5
        );
        await page.locator('.workflow-field[data-field-key="retry"] .workflow-field-reset').click();
        await page.waitForTimeout(150);
        const retryReset = await page.evaluate(() =>
            window.workflowDesigner.designer.nodes.find(node => node.id === 'task_1')?.config?.retry === 0
        );

        // Connect a new Log node by dragging from task_2 output to its input.
        await page.locator('.workflow-palette-item[data-node-type="log"]').click();
        await page.waitForSelector('.workflow-node[data-node-id="log_1"]', { timeout: 5000 });
        const outPort = page.locator('.workflow-node[data-node-id="task_2"] .workflow-node-port-output[data-port-id="out"]');
        const inPort = page.locator('.workflow-node[data-node-id="log_1"] .workflow-node-port-input[data-port-id="in"]');
        await outPort.click();
        await inPort.click();
        await page.waitForTimeout(200);
        const connection = await page.evaluate(() => ({
            edges: document.querySelectorAll('.workflow-edge').length,
            connections: window.workflowDesigner.designer.connections.length
        }));

        // Click the widened hit path to select an edge.
        await page.locator('.workflow-edge-hit[data-edge-id="conn_3"]').click({ force: true });
        await page.waitForTimeout(100);
        const edgeSelected = await page.evaluate(() =>
            document.querySelector('.workflow-edge[data-edge-id="conn_3"]')?.getAttribute('class')?.includes('is-selected')
        );

        // Switching language must not discard the edited document.
        await page.locator('.workflow-management-menu .menu-bar-trigger').click();
        await clickMenuEntry(page, 'language');
        await page.waitForTimeout(120);
        await page.locator('[data-menu-id="language:zh-CN"]').click();
        await page.waitForTimeout(200);
        const localePreserved = await page.evaluate(() => ({
            count: window.workflowDesigner.designer.nodes.length,
            locale: window.workflowDesigner.locale,
            title: document.querySelector('.workflow-toolbar-title')?.textContent
        }));
        await page.locator('.workflow-management-menu .menu-bar-trigger').click();
        await clickMenuEntry(page, 'language');
        await page.waitForTimeout(120);
        await page.locator('[data-menu-id="language:en"]').click();
        await page.waitForTimeout(200);

        // The credentials dialog manages secrets through the server API.
        await page.locator('.workflow-management-menu .menu-bar-trigger').click();
        await clickMenuEntry(page, 'credentials');
        await page.waitForTimeout(250);
        const credentialDialog = await page.evaluate(() => ({
            open: !!document.querySelector('.workflow-credentials'),
            title: (document.querySelector('.workflow-credentials .workflow-publish-title')?.textContent || '').trim()
        }));
        await page.fill('.workflow-credential-name-input', 'preview-token');
        await page.fill('.workflow-credential-value-input', 'preview-secret');
        await page.locator('.workflow-credential-save').click();
        await page.waitForSelector('[data-credential-name="preview-token"]', { timeout: 5000 });
        const credentialSaved = await page.evaluate(() => ({
            rows: document.querySelectorAll('.workflow-credential-row').length,
            names: Array.from(document.querySelectorAll('.workflow-credential-row'))
                .map(row => row.getAttribute('data-credential-name')),
            leaked: (document.querySelector('.workflow-credentials')?.textContent || '').includes('preview-secret')
        }));
        await page.locator('[data-credential-name="preview-token"] .workflow-credential-remove').click();
        await page.locator('[data-credential-name="preview-token"]').waitFor({ state: 'detached', timeout: 5000 });
        const credentialRowsAfterRemove = await page.locator('.workflow-credential-row').count();
        await page.locator('.workflow-credentials .workflow-publish-close').click();
        await page.waitForTimeout(150);
        const credentialClosed = await page.evaluate(() => !document.querySelector('.workflow-credentials'));

        // Panning away and pressing Fit brings every node back into view.
        const canvasBox = await page.locator('.workflow-canvas').boundingBox();
        await page.mouse.move(canvasBox.x + 60, canvasBox.y + canvasBox.height - 60);
        await page.mouse.down();
        await page.mouse.move(canvasBox.x + 560, canvasBox.y + canvasBox.height - 260, { steps: 6 });
        await page.mouse.up();
        await page.waitForTimeout(250);
        await page.evaluate(() => window.workflowDesigner.fitView());
        await page.waitForTimeout(300);
        const fitDebug = await page.evaluate(() => {
            const canvas = document.querySelector('.workflow-canvas').getBoundingClientRect();
            const nodes = [...document.querySelectorAll('.workflow-node')].map(node => {
                const box = node.getBoundingClientRect();
                return { l: box.left, r: box.right, t: box.top, b: box.bottom };
            });
            return {
                canvas: { l: canvas.left, r: canvas.right, t: canvas.top, b: canvas.bottom },
                zoom: window.workflowDesigner.designer.zoom,
                pan: window.workflowDesigner.designer.pan,
                nodes
            };
        });
        const fitVisible = fitDebug.nodes.every(box =>
            box.l >= fitDebug.canvas.l - 1 && box.r <= fitDebug.canvas.r + 1
            && box.t >= fitDebug.canvas.t - 1 && box.b <= fitDebug.canvas.b + 1
        );

        // Ctrl+wheel zooms around the cursor; a plain wheel pans the canvas.
        const zoomBefore = await page.evaluate(() => window.workflowDesigner.designer.zoom);
        const canvasCenter = await page.locator('.workflow-canvas').boundingBox();
        await page.mouse.move(canvasCenter.x + canvasCenter.width / 2, canvasCenter.y + canvasCenter.height / 2);
        await page.keyboard.down('Control');
        await page.mouse.wheel(0, -120);
        await page.keyboard.up('Control');
        await page.waitForTimeout(120);
        const zoomAfter = await page.evaluate(() => window.workflowDesigner.designer.zoom);
        const wheelZoom = zoomAfter > zoomBefore;
        const panBefore = await page.evaluate(() => window.workflowDesigner.designer.pan.y);
        await page.mouse.wheel(0, 120);
        await page.waitForTimeout(120);
        const panAfter = await page.evaluate(() => window.workflowDesigner.designer.pan.y);
        const wheelPan = panAfter !== panBefore;

        // Drag the left splitter; ratio-based panes must resize.
        const leftBefore = await page.locator('.workspace-layout-left').evaluate(el => el.getBoundingClientRect().width);
        const splitter = await page.locator('.workspace-splitter-left').boundingBox();
        await page.mouse.move(splitter.x + 2, splitter.y + 100);
        await page.mouse.down();
        await page.mouse.move(splitter.x + 42, splitter.y + 100, { steps: 6 });
        await page.mouse.up();
        await page.waitForTimeout(120);
        const leftAfter = await page.locator('.workspace-layout-left').evaluate(el => el.getBoundingClientRect().width);
        const resized = leftAfter > leftBefore + 10;

        // Collapse and restore the left pane from the splitter toggle.
        await page.locator('.workspace-collapse-left').click();
        await page.waitForTimeout(120);
        const collapsed = await page.locator('.workspace-layout-left').evaluate(el => {
            const style = getComputedStyle(el);
            return el.hasAttribute('hidden') || style.display === 'none';
        });
        await page.locator('.workspace-collapse-left').click();
        await page.waitForTimeout(120);
        const restored = await page.locator('.workspace-layout-left').evaluate(el => {
            const style = getComputedStyle(el);
            return !el.hasAttribute('hidden') && style.display !== 'none';
        });


        // Persist through the framework HTTP service.
        await page.locator('.workflow-management-menu .menu-bar-trigger').click();
        await page.locator('.workflow-management-menu [data-menu-id="save"]').click();
        await page.waitForTimeout(500);
        const apiList = await (await fetch(`${base}/api/workflows`)).json();
        if (!Array.isArray(apiList) || apiList.length !== 1) {
            errors.push(`expected one workflow from /api/workflows, got ${JSON.stringify(apiList)}`);
        }

        await page.locator('.workflow-toolbar .workflow-btn-primary').first().click();
        await page.waitForSelector('.workflow-node[data-node-id="task_2"][data-status="success"]', { timeout: 15000 });
        await page.waitForSelector('.workflow-node[data-node-id="task_3"][data-status="skipped"]', { timeout: 15000 });

        await page.locator('.workflow-toolbar .workflow-btn', { hasText: 'Logs' }).first().click();
        await page.waitForSelector('.workflow-run-log-row', { timeout: 5000 });
        const logs = await page.locator('.workflow-run-log-row').count();
        const bottomExpanded = await page.evaluate(() =>
            !document.querySelector('.workspace-layout-bottom')?.hasAttribute('hidden')
        );

        // Node-RED style wire data flow: animated overlay, payload badge and
        // the bottom Data flow tab listing traversed/skipped wires.
        const wireFlow = await page.evaluate(() => ({
            animated: document.querySelectorAll('.workflow-edge-flow[data-status="traversed"]').length,
            labels: document.querySelectorAll('.workflow-edge-flow-label').length
        }));
        await page.locator('.workflow-run-log-tab[data-mode="flow"]').click();
        await page.waitForSelector('.workflow-flow-item', { timeout: 5000 });
        const flowPanel = await page.evaluate(() => ({
            items: document.querySelectorAll('.workflow-flow-item').length,
            traversed: document.querySelectorAll('.workflow-flow-item[data-status="traversed"]').length,
            skipped: document.querySelectorAll('.workflow-flow-item[data-status="skipped"]').length,
            hasPayload: !!document.querySelector('.workflow-flow-preview')?.textContent?.trim()
        }));
        await page.locator('.workflow-flow-item .workflow-flow-summary').first().click();
        await page.waitForTimeout(120);
        const flowSelected = await page.evaluate(() =>
            !!document.querySelector('.workflow-edge.is-selected')
        );

        const after = await page.evaluate(() => ({
            completed: document.querySelector('.workflow-statusbar')?.textContent,
            traversed: document.querySelectorAll('.workflow-edge[data-status="traversed"]').length,
            skippedEdges: document.querySelectorAll('.workflow-edge[data-status="skipped"]').length,
            history: document.querySelectorAll('.workflow-run-chip').length,
            statusbar: document.querySelector('.workflow-statusbar')?.textContent?.replace(/\s+/g, ' ').trim()
        }));

        // Seed a server-side run so the metrics trend has real buckets. The
        // admin's SSE subscription must apply that live snapshot to the tab.
        const seededRun = await fetch(`${base}/api/workflows/${apiList[0].id}/run`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ context: { seeded: true } })
        });
        await seededRun.text();
        if (!seededRun.ok) {
            errors.push(`server run for metrics failed: ${seededRun.status}`);
        }
        const liveServerUpdate = await page.waitForFunction(
            previous => document.querySelectorAll('.workflow-run-chip').length > previous,
            after.history,
            { timeout: 5000 }
        ).then(() => true).catch(() => false);

        // Metrics render a windowed trend and refetch when the window changes.
        await page.locator('.workflow-management-menu .menu-bar-trigger').click();
        await clickMenuEntry(page, 'metrics');
        await page.waitForTimeout(450);
        const metricsTrend = await page.evaluate(() => ({
            windows: document.querySelectorAll('.workflow-metrics-window').length,
            rows: document.querySelectorAll('.workflow-metrics-trend-row').length,
            widths: Array.from(document.querySelectorAll('.workflow-metrics-trend-fill'))
                .map(el => el.getAttribute('style') || '')
        }));
        const metricsWidgets = await page.evaluate(() => ({
            stats: document.querySelectorAll('.workflow-metrics .ui-stat').length,
            trendRows: document.querySelectorAll('.workflow-metrics-trend-row').length
        }));
        await page.locator('.workflow-metrics-window').first().click();
        await page.waitForTimeout(450);
        if (metricsWidgets.stats !== 4) {
            errors.push(`expected 4 ui-stat tiles in metrics, got ${metricsWidgets.stats}`);
        }
        const metricsWindowSwitch = await page.evaluate(() => ({
            rows: document.querySelectorAll('.workflow-metrics-trend-row').length,
            active: (document.querySelector('.workflow-metrics-window.is-active')?.textContent || '').trim()
        }));
        await page.locator('.workflow-metrics .workflow-publish-close').click();
        await page.waitForTimeout(120);
        const metricsClosed = await page.evaluate(() => !document.querySelector('.workflow-metrics'));

        // Ctrl+F finds a node on the canvas and centres it.
        await page.locator('.workflow-canvas').focus();
        await page.keyboard.press('Control+f');
        await page.waitForTimeout(220);
        const findOpened = await page.evaluate(() => ({
            open: !!document.querySelector('.workflow-find'),
            count: document.querySelectorAll('.workflow-find-item').length
        }));
        await page.fill('.workflow-find-input', 'task_2');
        await page.waitForTimeout(180);
        const findFiltered = await page.evaluate(() => ({
            count: document.querySelectorAll('.workflow-find-item').length,
            first: document.querySelector('.workflow-find-item')?.getAttribute('data-find-node')
        }));
        await page.keyboard.press('Enter');
        await page.waitForTimeout(280);
        const findSelected = await page.evaluate(() => ({
            closed: !document.querySelector('.workflow-find'),
            selected: Array.from(document.querySelectorAll('.workflow-node.is-selected'))
                .map(el => el.getAttribute('data-node-id'))
        }));

        // Verify the library list is backed by the HTTP service.
        await page.evaluate(() => window.workflowDesigner.toolbarAction('open-library'));
        await page.waitForSelector('.workflow-library-row', { timeout: 5000 });
        const libraryRows = await page.locator('.workflow-library-row').count();

        // Theme submenu lists every built-in theme and applies it to the layout.
        await page.locator('.workflow-management-menu .menu-bar-trigger').click();
        await clickMenuEntry(page, 'theme');
        await page.waitForTimeout(120);
        const themeMenuItems = await page.locator('.menu-bar-submenu [data-menu-id^="theme:"]').count();
        await page.evaluate(() => window.workflowDesigner.setTheme('solarized'));
        await page.waitForFunction(() => document.querySelector('.workflow-designer')?.getAttribute('data-theme') === 'solarized');
        // The theme attribute flips before the components re-apply their CSS
        // variables; wait for the splitter to actually pick up the palette so
        // a loaded CI host cannot read the light value here.
        await page.waitForFunction(() => {
            const splitter = document.querySelector('.workspace-splitter');
            return splitter ? getComputedStyle(splitter).backgroundColor === 'rgb(88, 110, 117)' : false;
        }, { timeout: 4000 }).catch(() => undefined);
        const solarizedTheme = await page.evaluate(() => {
            const designer = document.querySelector('.workflow-designer');
            const splitter = document.querySelector('.workspace-splitter');
            const collapse = document.querySelector('.workspace-collapse');
            return {
                attribute: designer?.getAttribute('data-theme'),
                splitter: splitter ? getComputedStyle(splitter).backgroundColor : '',
                collapse: collapse ? getComputedStyle(collapse).backgroundColor : ''
            };
        });
        await page.keyboard.press('Escape');
        await page.locator('.workflow-management-menu .menu-bar-trigger').click();
        await clickMenuEntry(page, 'theme');
        await page.waitForTimeout(120);
        const checkedTheme = ((await page.locator('.menu-bar-submenu [data-menu-id^="theme:"].is-checked').textContent()) || '').trim();
        await page.evaluate(() => window.workflowDesigner.setTheme('light'));
        await page.waitForTimeout(220);
        const lightThemeRestored = await page.evaluate(() =>
            document.querySelector('.workflow-designer')?.getAttribute('data-theme')
        );

        // Theme switching is exposed only through the menu submenu.
        const inlineThemeToggle = await page.locator('.workflow-toolbar [title="Toggle theme"]').count();
        await page.evaluate(() => window.workflowDesigner.setTheme('dark'));
        await page.waitForFunction(() => document.querySelector('.workflow-designer')?.getAttribute('data-theme') === 'dark');
        await page.waitForTimeout(180);
        const darkTheme = await page.evaluate(() => {
            const designer = document.querySelector('.workflow-designer');
            return {
                attribute: designer?.getAttribute('data-theme'),
                background: designer ? getComputedStyle(designer).backgroundColor : ''
            };
        });
        // The tab strip lives outside the designer root; its context menu must
        // follow the shell theme instead of the shared widget fallback (white).
        await page.locator('.workflow-tabs .tab').first().click({ button: 'right' });
        await page.waitForTimeout(200);
        const contextMenuTheme = await page.evaluate(() => {
            const el = document.querySelector('.ui-context-menu');
            const style = el ? getComputedStyle(el) : null;
            return { display: style?.display || 'missing', bg: style?.backgroundColor || '', fg: style?.color || '' };
        });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(100);
        const layoutTheme = await page.evaluate(() => {
            const designer = document.querySelector('.workflow-designer');
            const left = document.querySelector('workspace-left');
            const canvas = document.querySelector('.workflow-canvas');
            let lightBorders = 0;
            for (const element of [designer, ...(designer ? designer.querySelectorAll('*') : [])]) {
                if (!element) continue;
                const style = getComputedStyle(element);
                for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
                    const width = parseFloat(style[`border${side}Width`] || '0');
                    const match = (style[`border${side}Color`] || '').match(/rgb\((\d+), (\d+), (\d+)\)/);
                    if (width > 0 && match && +match[1] > 190 && +match[2] > 190 && +match[3] > 190) {
                        lightBorders++;
                    }
                }
            }
            const grid = document.querySelector('.workflow-canvas-grid');
            return {
                scrollbar: designer ? getComputedStyle(designer).scrollbarColor : '',
                leftScrollbar: left ? getComputedStyle(left).scrollbarColor : '',
                canvasScrollbar: canvas ? getComputedStyle(canvas).scrollbarColor : '',
                gridImage: grid ? getComputedStyle(grid).backgroundImage : '',
                canvasImage: canvas ? getComputedStyle(canvas).backgroundImage : '',
                lightBorders
            };
        });

        // Show the dynamic-form inspector in the final screenshot (dark theme).
        await page.locator('.workflow-node[data-node-id="condition_1"]').click();
        await page.waitForTimeout(150);
        await page.locator('.workflow-field[data-field-key="operator"] select.workflow-select').selectOption('equals');
        const inspectorRendered = await page.locator('workflow-inspector dynamic-form').count() > 0;
        const inspectorTheme = await page.evaluate(() => {
            const group = document.querySelector('.workflow-inspector .workflow-field-group');
            const label = document.querySelector('.workflow-inspector .workflow-field-label');
            const input = document.querySelector('.workflow-inspector .workflow-input');
            return {
                group: group ? getComputedStyle(group).backgroundColor : '',
                label: label ? getComputedStyle(label).color : '',
                input: input ? getComputedStyle(input).backgroundColor : ''
            };
        });
        await page.waitForTimeout(900);
        await page.screenshot({ path: path.join(DESIGNER_DIR, 'preview.png') });
        await page.addScriptTag({ path: require.resolve('axe-core') });
        const axeViolations = await page.evaluate(async () => {
            const result = await window.axe.run(document.querySelector('.workflow-designer'), {
                runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
                rules: { 'color-contrast': { enabled: false } }
            });
            return result.violations.map(item => ({
                id: item.id,
                impact: item.impact,
                nodes: item.nodes.length,
                help: item.help,
                targets: item.nodes.map(node => node.target),
                html: item.nodes.map(node => String(node.html || '').slice(0, 160))
            }));
        });

        // The demo persists the chosen theme; a reload restores it.
        const themeStored = await page.evaluate(() => localStorage.getItem('workflow-designer-theme'));
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForSelector('.workflow-designer[data-theme="dark"]', { timeout: 15000 });
        const themeAfterReload = await page.evaluate(() =>
            document.querySelector('.workflow-designer')?.getAttribute('data-theme')
        );

        // Install a backend plugin and verify its nodes appear in the palette
        // after the designer fetches /api/plugins on boot.
        const pluginInstall = await (await fetch(`${base}/api/plugins/redis/install`, { method: 'POST' })).json();
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForSelector('.workflow-palette-item[data-node-type="redis-command"]', { timeout: 15000 });
        const pluginNodeVisible = await page.locator('.workflow-palette-item[data-node-type="redis-command"]').count() > 0;
        await fetch(`${base}/api/plugins/redis`, { method: 'DELETE' });

        // Tabs: save a copy, open the original in a second tab, persist the set
        // across a reload, then create/close a blank document from the tab bar.
        await page.evaluate(() => window.workflowDesigner.toolbarAction('open-library'));
        await page.waitForSelector('.workflow-library-panel');
        await page.locator('.workflow-library-panel .workflow-btn', { hasText: 'Save as copy' }).click();
        // Wait for the copy to land in the library instead of sleeping; the
        // save round-trip races the fixed delay on slower hosts.
        await page.waitForFunction(
            () => document.querySelectorAll('.workflow-library-row').length >= 2,
            { timeout: 5000 }
        );
        const originalRow = page.locator('.workflow-library-row').filter({
            has: page.locator('.workflow-library-row-name', { hasText: /^Approval workflow$/ })
        }).first();
        await originalRow.locator('.workflow-btn', { hasText: 'Open' }).click();
        await page.waitForFunction(
            () => document.querySelectorAll('.workflow-tabs .tab').length === 2,
            { timeout: 5000 }
        );
        const tabCount = await page.locator('.workflow-tabs .tab').count();
        const tabState = await page.evaluate(() => {
            const raw = localStorage.getItem('workflow-designer-open-tabs');
            try { return raw ? JSON.parse(raw) : undefined; } catch { return undefined; }
        });

        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForFunction(() => document.querySelectorAll('.workflow-tabs .tab').length === 2, { timeout: 15000 });
        const restoredTabCount = await page.locator('.workflow-tabs .tab').count();
        const restoredTabLabel = await page.locator('.workflow-tabs .tab[aria-selected="true"] .tab-label').textContent();
        await page.locator('.workflow-tabs .tab-new').click();
        await page.waitForTimeout(200);
        const newTabCount = await page.locator('.workflow-tabs .tab').count();
        const newTabNodeCount = await page.evaluate(() => window.workflowDesigner.designer.nodes.length);
        const newTabEmptyHint = await page.locator('.workflow-canvas-empty').count() > 0;
        const newTabState = await page.evaluate(() => {
            const raw = localStorage.getItem('workflow-designer-open-tabs');
            return {
                state: raw ? JSON.parse(raw) : undefined,
                activeId: window.workflowDesigner.designer.definition.id
            };
        });
        await page.locator('.workflow-tabs .tab[aria-selected="true"] .tab-close').click();
        await page.waitForTimeout(200);
        const closedTabCount = await page.locator('.workflow-tabs .tab').count();

        // Dragging from the palette must place the node under the cursor, even
        // after panning and zooming the canvas.
        const dropTarget = { x: 360, y: 240 };
        await page.locator('.workflow-palette-item[data-node-type="delay"]').dragTo(
            page.locator('.workflow-canvas'),
            { targetPosition: dropTarget }
        );
        await page.waitForTimeout(300);
        const paletteDrop = await page.evaluate(target => {
            const node = window.workflowDesigner.designer.nodes.find(item => item.type === 'delay');
            if (!node) {
                return { placed: false };
            }
            const element = document.querySelector(`.workflow-node[data-node-id="${node.id}"]`);
            const rect = element?.getBoundingClientRect();
            const canvas = document.querySelector('.workflow-canvas')?.getBoundingClientRect();
            if (!rect || !canvas) {
                return { placed: false };
            }
            return {
                placed: true,
                dx: Math.round(rect.x - canvas.x + rect.width / 2 - target.x),
                dy: Math.round(rect.y - canvas.y + rect.height / 2 - target.y)
            };
        }, dropTarget);

        // Unknown routes render the lazy NotFound page.
        await page.evaluate(() => { location.hash = '#/route-that-does-not-exist'; });
        await page.waitForSelector('.wa-not-found', { timeout: 5000 });
        const notFoundPage = await page.locator('.wa-not-found').count() > 0;
        const notFoundCode = (await page.locator('.wa-not-found-code').textContent() || '').trim();

        // Feature pages are real routes: the designer menu navigates to them,
        // and each page renders its own chrome and data.
        await page.evaluate(() => { location.hash = '#/workflows'; });
        await page.waitForSelector('.workflow-node', { timeout: 15000 });
        await page.locator('.workflow-management-menu .menu-bar-trigger').click();
        await clickMenuEntry(page, 'plugins');
        await page.waitForSelector('[data-nav="plugins"].is-active', { timeout: 10000 });
        const menuNavigatesToPlugins = await page.locator('[data-nav="plugins"].is-active').count() > 0;
        const pluginsPage = await page.locator('.wa-page-body').textContent();
        await page.evaluate(() => { location.hash = '#/audit'; });
        await page.waitForSelector('[data-nav="audit"].is-active', { timeout: 10000 });
        const auditPage = await page.locator('.wa-page-body').textContent();
        await page.evaluate(() => { location.hash = '#/sessions'; });
        await page.waitForSelector('[data-nav="sessions"].is-active', { timeout: 10000 });
        const sessionsPage = await page.locator('.wa-page-body').textContent();
        const featurePages = {
            menu: menuNavigatesToPlugins,
            plugins: !!pluginsPage && pluginsPage.trim().length > 0,
            audit: !!auditPage && auditPage.trim().length > 0,
            sessions: !!sessionsPage && sessionsPage.trim().length > 0
        };

        await browser.close();

        const result = { before, axeViolations, bottomExpanded, partialClean, enterNewline, tabAccepts, initialJsBytes, menuItemClick, paletteDrop, inspectorTheme, lazyEditorChunk, hintEnv, hintAction, lintStatus, lintMarker, lintLine, lintInvalid, lintCleared, jsHighlighted, cmSearch, semanticUndefined, semanticUnused, semanticConstant, jsonValidDefault, jsonValid, jsonHighlighted, jsonDuplicate, jsonInvalid, shortcutsOpened, shortcutsClosed, autosaveName, autosaveCode, autosaveState, wheelZoom, wheelPan, menuOpen, menuEntries, menuClosed, paletteFiltered, paletteRestored, deleteDisabledBefore, deleteEnabledAfter, localePreserved, credentialDialog, credentialSaved, credentialRowsAfterRemove, credentialClosed, metricsTrend, metricsWindowSwitch, metricsClosed, findOpened, findFiltered, findSelected, fitVisible, optionCount, compareHidden, compareVisible, compareHiddenAgain, actionPlaceholder, groupTitles, retrySet, retryReset, codeEditor, codeText: String(codeText || '').trim().slice(0, 40), codeApplied, formInvalid, formValid, resized, collapsed, restored, connection, edgeSelected, themeMenuItems, checkedTheme, solarizedTheme, lightThemeRestored, inlineThemeToggle, darkTheme, contextMenuTheme, layoutTheme, themeStored, themeAfterReload, pluginInstall, pluginNodeVisible, notFoundPage, notFoundCode, featurePages, tabCount, tabState, restoredTabCount, restoredTabLabel, newTabCount, newTabNodeCount, newTabEmptyHint, newTabState, closedTabCount, inspectorRendered, wireFlow, flowPanel, flowSelected, liveServerUpdate, after, logs, libraryRows, apiWorkflows: apiList.length, errors };
        console.log(JSON.stringify(result, null, 2));
        const seriousAxe = (axeViolations || []).filter(item => item.impact === 'serious' || item.impact === 'critical');
        if (errors.length || seriousAxe.length || initialJsBytes > INITIAL_JS_BUDGET || !lazyEditorChunk || !hintEnv || !hintAction || !lintInvalid || lintMarker < 1 || lintLine < 1 || !lintCleared || !jsHighlighted || !cmSearch || !semanticUndefined || !semanticUnused || !semanticConstant || !jsonValidDefault || !jsonValid || !jsonHighlighted || !jsonDuplicate || !jsonInvalid || !shortcutsOpened || !shortcutsClosed
            || autosaveName !== 'Function Node' || autosaveCode !== 'return 42;' || !wheelZoom || !wheelPan || !before.edgeVisible || !before.panesScrollable || before.portHitSize < 20 || !before.bottomHidden || !before.statusbarOutsideBottom || !before.statusbarVisible || !bottomExpanded || !partialClean || !enterNewline || !tabAccepts
            || !menuOpen || menuEntries < 5 || !menuClosed || !menuItemClick
            || !paletteDrop?.placed || Math.abs(paletteDrop.dx) > 10 || Math.abs(paletteDrop.dy) > 10
            || paletteFiltered < 1 || paletteFiltered >= 64 || paletteRestored !== 64
            || !deleteDisabledBefore || !deleteEnabledAfter || localePreserved.count !== 8 || localePreserved.locale !== 'zh-CN' || !fitVisible
            || !credentialDialog.open || credentialDialog.title !== 'Credentials'
            || credentialSaved.rows !== 1 || !credentialSaved.names.includes('preview-token') || credentialSaved.leaked
            || credentialRowsAfterRemove !== 0 || !credentialClosed
            || metricsTrend.windows !== 3 || metricsTrend.rows !== 12
            || !metricsTrend.widths.some(width => /width:(?!0%)\d+%/.test(width))
            || metricsWindowSwitch.rows !== 12 || metricsWindowSwitch.active !== 'Last hour' || !metricsClosed
            || !findOpened.open || findOpened.count < 6
            || findFiltered.count !== 1 || findFiltered.first !== 'task_2'
            || !findSelected.closed || !findSelected.selected.includes('task_2')
            || optionCount !== 8 || !compareHidden || !compareVisible || !compareHiddenAgain
            || actionPlaceholder !== 'actions.fetch' || !groupTitles.includes('Reliability')
            || !retrySet || !retryReset
            || !codeEditor || !codeApplied || !formInvalid || !formValid || !resized || !collapsed || !restored
            || wireFlow.animated < 1 || wireFlow.labels < 1
            || flowPanel.items < 4 || flowPanel.traversed < 3 || flowPanel.skipped < 1 || !flowPanel.hasPayload || !flowSelected
            || !liveServerUpdate
            || connection.connections !== 7 || !edgeSelected
            || inlineThemeToggle !== 0
            || themeMenuItems !== 4 || !checkedTheme.includes('Solarized')
            || solarizedTheme.attribute !== 'solarized'
            || solarizedTheme.splitter === 'rgb(226, 232, 240)' || solarizedTheme.collapse === 'rgb(255, 255, 255)'
            || lightThemeRestored !== 'light' || darkTheme.attribute !== 'dark'
            || contextMenuTheme.display === 'none' || contextMenuTheme.bg === 'rgb(255, 255, 255)'
            || contextMenuTheme.fg === contextMenuTheme.bg
            || layoutTheme.lightBorders !== 0
            || !layoutTheme.gridImage.includes('148, 163, 184')
            || layoutTheme.canvasImage.includes('radial-gradient')
            || !layoutTheme.scrollbar.includes('rgb(51, 65, 85)')
            || !layoutTheme.leftScrollbar.includes('rgb(51, 65, 85)')
            || !layoutTheme.canvasScrollbar.includes('rgb(51, 65, 85)')
            || themeStored !== 'dark' || themeAfterReload !== 'dark'
            || inspectorTheme.group === 'rgb(248, 250, 252)' || inspectorTheme.group === 'rgb(255, 255, 255)'
            || inspectorTheme.label === 'rgb(71, 85, 105)' || inspectorTheme.input === 'rgb(255, 255, 255)'
            || !pluginInstall?.installed || !pluginNodeVisible || !notFoundPage || notFoundCode !== '404' || !inspectorRendered
            || !featurePages.menu || !featurePages.plugins || !featurePages.audit || !featurePages.sessions
            || tabCount !== 2 || tabState?.openIds?.length !== 2
            || restoredTabCount !== 2 || !String(restoredTabLabel || '').includes('Approval workflow')
            || newTabCount !== 3 || newTabNodeCount !== 0 || !newTabEmptyHint
            || newTabState?.state?.openIds?.length !== 2
            || newTabState?.state?.openIds?.includes(newTabState.activeId)
            || closedTabCount !== 2) {
            process.exitCode = 1;
        }
    } catch (error) {
        console.error(error);
        if (serverOutput) {
            console.error(serverOutput);
        }
        process.exitCode = 1;
    } finally {
        server.kill('SIGTERM');
        if (previousDb === undefined) {
            delete process.env.WORKFLOW_DB_FILE;
        } else {
            process.env.WORKFLOW_DB_FILE = previousDb;
        }
        delete process.env.WORKFLOW_ADMIN_AUTH_ENABLED;
        fs.rmSync(dbDir, { recursive: true, force: true });
    }
})();
