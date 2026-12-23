import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { execSync } from 'child_process';
import { build, Metafile, Plugin } from 'esbuild';

/**
 * Build the product designer browser bundle.
 *
 * Pipeline:
 *   1. TypeScript emits every imported `@tsdi/*` package with ES modules so
 *      esbuild can tree-shake unused exports (renderer modules, services, ...).
 *   2. esbuild bundles, minifies, drops debug output and code-splits lazy
 *      chunks (the CodeMirror code editor is loaded on demand).
 *   3. The initial-load size is measured and checked against a budget.
 *
 * Run from packages/activities:
 *   npx ts-node -r tsconfig-paths/register designer/build.ts
 *   SOURCE_MAP=1 ... (linked source maps for debugging)
 */
const DESIGNER_DIR = path.resolve(__dirname);
const PACKAGE_DIR = DESIGNER_DIR;
const ROOT = path.resolve(PACKAGE_DIR, '../..');
const TSC_OUT = path.join(require('os').tmpdir(), 'tsdi-workflow-admin-tsc');
const BUNDLE_ENTRY = path.join(TSC_OUT, 'packages', 'workflow-admin', 'main.js');
const { minifyInlineCode } = require(path.join(ROOT, 'scripts', 'minify-inline-templates.js'));

const inlineMinifyPlugin: Plugin = {
    name: 'inline-template-minify',
    setup(build) {
        // AOT output keeps HTML templates and `*_CSS` strings verbatim; esbuild
        // only minifies the surrounding JavaScript, so minify these literals
        // before bundling (see scripts/minify-inline-templates.js).
        build.onLoad({ filter: /\.js$/ }, async args => {
            if (!args.path.startsWith(TSC_OUT)) {
                return null;
            }
            const source = await fs.promises.readFile(args.path, 'utf-8');
            const minified = await minifyInlineCode(source);
            return minified === source ? null : { contents: minified, loader: 'js' };
        });
    }
};

const DEV = process.env.NODE_ENV === 'development' || process.argv.includes('--dev');
const SOURCE_MAP = process.env.SOURCE_MAP === '1';
// The designer feature module is loaded by its route, not by the app shell, so
// the bundle is measured (and gated) as two payloads:
//
//   shell  main.js plus the chunks every route needs (router, auth, shell).
//          Login, Plugins, Sessions and Audit never download the designer or
//          the common widgets it renders.
//   route  the extra chunks the designer route statically imports: the
//          designer itself plus the common widgets it mounts.
//
// Work on components/ui or activities therefore grows the route payload
// only; the build prints the route composition by owner (common widgets /
// activities / framework / vendor) so growth is attributable instead of
// silently raising one global number. JSONata and CodeMirror stay in dynamic
// chunks and are part of neither budget; gzip remains the transfer gate.
const INITIAL_JS_BUDGET = Number(process.env.DESIGNER_JS_BUDGET || 500_000);
const INITIAL_GZIP_BUDGET = Number(process.env.DESIGNER_GZIP_BUDGET || 140_000);
// Route budget raised from 1450/285 KB (2026-12-02) by the AOT emission of
// template-constant components (shared dynamic-form): under strict CSP the
// route needs precompiled `expressions` plus `templateIR` for those templates
// instead of runtime `new Function`. That cost belongs to the designer route
// only; the shell budget above is unchanged.
// Route budget raised from 1450/285 KB (2026-12-02) by the AOT emission of
// template-constant components, and to 1530/305 KB (2026-12-12) after the
// shared widget layer moved to `components/ui` and gained new widgets
// (markdown tables, data navigation, review panels). That growth is confined
// to the designer route; the shell budget below is unchanged.
const ROUTE_JS_BUDGET = Number(process.env.DESIGNER_ROUTE_JS_BUDGET || 1_530_000);
const ROUTE_GZIP_BUDGET = Number(process.env.DESIGNER_ROUTE_GZIP_BUDGET || 305_000);

async function compile(): Promise<void> {
    fs.rmSync(TSC_OUT, { recursive: true, force: true });
    const { emitAotProject } = await import('@tsdi/compiler');
    const result = emitAotProject({
        configPath: path.join(DESIGNER_DIR, 'tsconfig.app.json'),
        emitAll: true,
        compilerOptions: {
            outDir: TSC_OUT,
            declaration: false,
            sourceMap: false,
            noEmit: false,
            noEmitOnError: false
        },
        throwOnError: true
    });
    console.log(`AOT precompiled ${result.outputFiles.length} module(s) via emitAotProject`);
    if (!fs.existsSync(BUNDLE_ENTRY)) {
        throw new Error(`TypeScript output missing designer entry: ${BUNDLE_ENTRY}`);
    }
}

const tsdiAliasPlugin: Plugin = {
    name: 'tsdi-tsc-output-alias',
    setup(build) {
        build.onResolve({ filter: /^@tsdi\// }, args => {
            // `bootstrapComponent` lazy-loads non-HTML renderers. The designer
            // always mounts HTML; keep those dead branches out of the bundle.
            if (args.kind === 'dynamic-import' && /^@tsdi\/components\/(console|xml|json)$/.test(args.path)) {
                return { path: 'browser-stub', namespace: 'browser-stub' };
            }
            const specifier = args.path.slice('@tsdi/'.length);
            const candidates = [
                path.join(TSC_OUT, 'packages', `${specifier}.js`),
                path.join(TSC_OUT, 'packages', specifier, 'index.js'),
                path.join(TSC_OUT, 'packages', 'components', specifier, 'index.js'),
                path.join(TSC_OUT, 'packages', 'agents', specifier, 'index.js'),
                path.join(TSC_OUT, 'packages', 'microservices', specifier, 'index.js'),
                path.join(TSC_OUT, specifier, 'index.js'),
                path.join(TSC_OUT, 'packages', specifier),
                path.join(TSC_OUT, 'packages', 'components', specifier),
                path.join(TSC_OUT, specifier)
            ];
            for (const candidate of candidates) {
                if (fs.existsSync(candidate)) {
                    return { path: candidate, namespace: 'file' };
                }
            }
            return null;
        });
        build.onResolve({ filter: /^\.\.?\// }, args => {
            const resolved = path.resolve(path.dirname(args.importer), args.path);
            const withExt = resolved.endsWith('.js') ? resolved : `${resolved}.js`;
            if (fs.existsSync(withExt)) {
                return { path: withExt, namespace: 'file' };
            }
            return null;
        });
    }
};

/**
 * Browser leaf stubs. The designer injects the real document, so Node-only
 * renderer leaves (jsdom, fs, ...) never run in the browser.
 */
const browserStubPlugin: Plugin = {
    name: 'browser-leaf-stubs',
    setup(build) {
        const stubRegex = /^(jsdom|node:.+|fs|path|os|util|stream|events|net|http|https|tty|crypto|zlib|assert|url|child_process|worker_threads|async_hooks|diagnostics_channel|string_decoder|timers|punycode|tls)$/;
        build.onResolve({ filter: stubRegex }, () => ({
            path: 'browser-stub',
            namespace: 'browser-stub'
        }));
        // `bootstrapComponent` lazy-loads non-HTML renderers. The designer always
        // mounts the HTML renderer, so these branches are dead code in this host.
        build.onResolve({ filter: /^@tsdi\/components\/(console|xml|json)$/ }, args => {
            if (args.kind === 'dynamic-import') {
                return { path: 'browser-stub', namespace: 'browser-stub' };
            }
            return null;
        });
        build.onLoad({ filter: /.*/, namespace: 'browser-stub' }, () => ({
            contents: 'module.exports = {};',
            loader: 'js'
        }));
    }
};


function gzipBytes(files: string[]): number {
    const buffers = files.filter(file => fs.existsSync(file)).map(file => fs.readFileSync(file));
    return zlib.gzipSync(Buffer.concat(buffers)).length;
}

function initialFiles(mainFile: string): string[] {
    const files: string[] = [];
    const visit = (file: string): void => {
        if (!fs.existsSync(file) || files.includes(file)) {
            return;
        }
        files.push(file);
        const source = fs.readFileSync(file, 'utf-8');
        // Esbuild emits `import{...}from"./chunks/x.js"` and bare
        // `import"./chunks/y.js"` on the same line; dynamic imports use
        // `import("./chunks/z.js")` and must not count as initial load.
        const patterns = [
            /\bfrom\s*["'](\.\/[^"']+)["']/g,
            /\bimport\s*["'](\.\/[^"']+)["']/g
        ];
        for (const pattern of patterns) {
            let match: RegExpExecArray | null;
            while ((match = pattern.exec(source))) {
                visit(path.resolve(path.dirname(file), match[1]));
            }
        }
    };
    visit(mainFile);
    return files;
}

/** Static import closure of the given outputs, as outdir-relative paths. */
function staticClosure(metafile: Metafile, roots: string[]): string[] {
    const seen = new Set<string>();
    const queue = [...roots];
    while (queue.length) {
        const file = queue.pop()!;
        // Dynamic imports are deferred chunks, so they never join the closure.
        if (seen.has(file) || !metafile.outputs[file]) {
            continue;
        }
        seen.add(file);
        for (const imported of metafile.outputs[file].imports) {
            if (imported.kind === 'import-statement') {
                queue.push(imported.path);
            }
        }
    }
    return [...seen];
}

/** Outputs esbuild emitted for the designer lazy route entries. */
function designerRouteEntries(metafile: Metafile): string[] {
    return Object.keys(metafile.outputs).filter(file =>
        /\/pages\/designer\.(page|routes)\.js$/.test(metafile.outputs[file].entryPoint || ''));
}

/** Route chunks that are not already part of the shell payload. */
function designerRouteFiles(metafile: Metafile, initial: string[]): string[] {
    const shell = new Set(initial.map(file => path.relative(DESIGNER_DIR, file)));
    return staticClosure(metafile, designerRouteEntries(metafile)).filter(file => !shell.has(file));
}

const ROUTE_OWNERS: Array<{ label: string; test: RegExp }> = [
    { label: 'shared widgets', test: /packages\/components\/ui\// },
    { label: 'framework', test: /packages\/components\// },
    { label: 'activities', test: /packages\/activities\// },
    { label: 'workflow admin', test: /packages\/workflow-admin\// },
    { label: 'vendor', test: /node_modules\// }
];

/** Inputs that only the designer route may pull in. */
const DESIGNER_INPUT = /packages\/activities\/(?:web\/|src\/visual\/(?:workflow-designer|components\/workflow-designer))/;

function routeComposition(metafile: Metafile, files: string[]): Array<{ label: string; bytes: number }> {
    const totals = new Map<string, number>();
    for (const file of files) {
        const output = metafile.outputs[file];
        if (!output) {
            continue;
        }
        for (const [input, detail] of Object.entries(output.inputs)) {
            const owner = ROUTE_OWNERS.find(entry => entry.test.test(input))?.label || 'other';
            totals.set(owner, (totals.get(owner) || 0) + (detail.bytesInOutput || 0));
        }
    }
    return [...totals].map(([label, bytes]) => ({ label, bytes })).sort((a, b) => b.bytes - a.bytes);
}

/** Designer-only bytes that leaked into the shell payload. */
function designerBytes(metafile: Metafile, files: string[]): number {
    let total = 0;
    for (const file of files) {
        const output = metafile.outputs[file];
        if (!output) {
            continue;
        }
        for (const [input, detail] of Object.entries(output.inputs)) {
            if (DESIGNER_INPUT.test(input)) {
                total += detail.bytesInOutput || 0;
            }
        }
    }
    return total;
}

function reportSizes(metafile: Metafile): void {
    const mainFile = path.join(DESIGNER_DIR, 'main.js');
    const files = initialFiles(mainFile);
    const initialBytes = files.reduce((sum, file) => sum + fs.statSync(file).size, 0);
    const initialGzip = gzipBytes(files);

    const routeRelative = designerRouteFiles(metafile, files);
    const route = routeRelative.map(file => path.join(DESIGNER_DIR, file));
    const routeBytes = route.reduce((sum, file) => sum + fs.statSync(file).size, 0);
    const routeGzip = gzipBytes(route);
    const leakedDesigner = designerBytes(
        metafile,
        files.map(file => path.relative(DESIGNER_DIR, file))
    );

    const chunkDir = path.join(DESIGNER_DIR, 'chunks');
    const deferred = fs.existsSync(chunkDir)
        ? fs.readdirSync(chunkDir)
            .filter(file => file.endsWith('.js'))
            .map(file => path.join(chunkDir, file))
            .filter(file => !files.includes(file) && !route.includes(file))
        : [];
    const deferredBytes = deferred.reduce((sum, file) => sum + fs.statSync(file).size, 0);

    console.log(`designer shell JS: ${(initialBytes / 1024).toFixed(1)} KiB (gzip ${(initialGzip / 1024).toFixed(1)} KiB)`);
    console.log(`designer route JS: ${(routeBytes / 1024).toFixed(1)} KiB (gzip ${(routeGzip / 1024).toFixed(1)} KiB)`);
    for (const owner of routeComposition(metafile, routeRelative)) {
        console.log(`  ${owner.label.padEnd(20)} ${(owner.bytes / 1024).toFixed(1)} KiB`);
    }
    // The designer must stay behind its lazy route: importing the feature
    // module at bootstrap is exactly what made every common-widget change grow
    // the payload of the login and admin pages.
    if (leakedDesigner > 0) {
        console.error(
            `designer leaked into the shell payload (${(leakedDesigner / 1024).toFixed(1)} KiB): ` +
            'keep WorkflowDesignerModule/WorkflowCodeEditorModule in the lazy designer page, ' +
            'not in the app module.'
        );
        process.exitCode = 1;
    }
    if (deferred.length) {
        console.log(`designer deferred chunks: ${(deferredBytes / 1024).toFixed(1)} KiB in ${deferred.length} file(s)`);
    }

    const overShell = initialBytes > INITIAL_JS_BUDGET || initialGzip > INITIAL_GZIP_BUDGET;
    const overRoute = routeBytes > ROUTE_JS_BUDGET || routeGzip > ROUTE_GZIP_BUDGET;
    if (overShell || overRoute) {
        console.error(
            `designer bundle budget exceeded: shell ${initialBytes}/${INITIAL_JS_BUDGET} bytes, ` +
            `gzip ${initialGzip}/${INITIAL_GZIP_BUDGET}; route ${routeBytes}/${ROUTE_JS_BUDGET} bytes, ` +
            `gzip ${routeGzip}/${ROUTE_GZIP_BUDGET}. ` +
            'Set DESIGNER_JS_BUDGET / DESIGNER_GZIP_BUDGET / DESIGNER_ROUTE_JS_BUDGET / ' +
            'DESIGNER_ROUTE_GZIP_BUDGET to override intentionally.'
        );
        process.exitCode = 1;
    }
}

async function main(): Promise<void> {
    fs.rmSync(path.join(DESIGNER_DIR, 'chunks'), { recursive: true, force: true });
    fs.rmSync(path.join(DESIGNER_DIR, 'main.js'), { force: true });

    await compile();

    const result = await build({
        entryPoints: [BUNDLE_ENTRY],
        outdir: DESIGNER_DIR,
        entryNames: 'main',
        chunkNames: 'chunks/[name]-[hash]',
        bundle: true,
        splitting: true,
        format: 'esm',
        platform: 'browser',
        target: 'es2020',
        minify: !DEV,
        treeShaking: true,
        sourcemap: SOURCE_MAP ? 'linked' : false,
        legalComments: 'none',
        drop: DEV ? [] : ['console', 'debugger'],
        logLevel: 'info',
        nodePaths: [path.join(ROOT, 'node_modules')],
        plugins: [tsdiAliasPlugin, browserStubPlugin, inlineMinifyPlugin],
        define: {
            'process.env.NODE_ENV': DEV ? '"development"' : '"production"'
        },
        metafile: true
    });
    const oldMap = path.join(DESIGNER_DIR, 'main.js.map');
    if (!SOURCE_MAP && fs.existsSync(oldMap)) {
        fs.unlinkSync(oldMap);
    }
    fs.writeFileSync(path.join(DESIGNER_DIR, 'bundle-meta.json'), JSON.stringify(result.metafile, null, 2));
    const uiStylesSource = path.join(ROOT, 'packages', 'components', 'ui', 'styles.css');
    if (fs.existsSync(uiStylesSource)) {
        fs.copyFileSync(uiStylesSource, path.join(DESIGNER_DIR, 'ui-styles.css'));
    }
    reportSizes(result.metafile);
    console.log(`designer bundle written to ${path.join(DESIGNER_DIR, 'main.js')}`);
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
