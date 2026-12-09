/**
 * axe-core bridge for JSDOM fixtures. Color contrast and the page-level
 * landmark rule are disabled because JSDOM does not apply the host CSS skin;
 * every other axe rule runs against the real component DOM.
 */
export async function auditAxe(dom: any, root: any): Promise<string[]> {
    const axe = require('axe-core');
    if (!dom?.window?.axe) {
        dom.window.eval(axe.source);
    }
    const result = await dom.window.axe.run(root, {
        rules: {
            'color-contrast': { enabled: false },
            region: { enabled: false }
        }
    });
    return (result.violations || []).map((violation: any) =>
        `${violation.id}: ${(violation.nodes || []).map((node: any) => `${node.target?.join(' ')} ${String(node.html || '').slice(0, 100)}`).join(', ')}`
    );
}
