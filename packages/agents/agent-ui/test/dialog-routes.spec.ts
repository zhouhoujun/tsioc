import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AGENT_CONSOLE_DIALOG_ROUTES, buildDialogRouteLines, groupDialogRoutes, listDialogRoutes, resolveDialogRoute } from '../src/DialogRoutes';
import { runHelpCommand } from '../src/HelpCommand';
import { openDialogDeepLink } from '../web-console/dialog-deeplink';
import { handleDialogCommand } from '../src/DialogCommands';

@Suite('dialog routes')
export class DialogRoutesTest {
    @Test('ids and paths are unique and resolve')
    resolves() {
        const ids = AGENT_CONSOLE_DIALOG_ROUTES.map(route => route.id);
        const paths = AGENT_CONSOLE_DIALOG_ROUTES.map(route => route.path);
        expect(new Set(ids).size).toEqual(ids.length);
        expect(new Set(paths).size).toEqual(paths.length);
        expect(resolveDialogRoute('model')?.command).toEqual('/model');
        expect(resolveDialogRoute('/model')?.id).toEqual('model');
        expect(resolveDialogRoute('tools')?.id).toEqual('tools');
        expect(resolveDialogRoute('nope')).toBeUndefined();
        expect(listDialogRoutes('settings').map(route => route.id)).toEqual(['settings', 'theme']);
    }

    @Test('aliases and unique prefixes resolve, ambiguous prefixes do not')
    aliasesAndPrefixes() {
        expect(resolveDialogRoute('/models')?.id).toEqual('model');
        expect(resolveDialogRoute('security')?.id).toEqual('permissions');
        expect(resolveDialogRoute('worktrees')?.id).toEqual('worktree');
        expect(resolveDialogRoute('sess')?.id).toEqual('sessions');
        // ambigous: 't' matches theme/tools/threads
        expect(resolveDialogRoute('t')).toBeUndefined();
    }

    @Test('catalogue buckets every route once in declared group order')
    catalogue() {
        const buckets = groupDialogRoutes();
        expect(buckets.map(bucket => bucket.group)).toEqual(['navigation', 'model', 'tools', 'session', 'extensions', 'settings']);
        const ids = buckets.flatMap(bucket => bucket.routes.map(route => route.id));
        expect(ids.length).toEqual(AGENT_CONSOLE_DIALOG_ROUTES.length);
        expect(new Set(ids).size).toEqual(AGENT_CONSOLE_DIALOG_ROUTES.length);
    }

    @Test('/help dialogs opens the route catalogue')
    async helpDialogs() {
        const overlays: Array<{ title: string; lines: string[] }> = [];
        const ctx: any = {
            translator: null,
            notify: () => undefined,
            select: async () => '',
            state: { openTextOverlay: (title: string, lines: string[]) => { overlays.push({ title, lines }); } }
        };
        await runHelpCommand(ctx, 'dialogs');
        expect(overlays.length).toEqual(1);
        expect(overlays[0].title).toEqual('Dialog routes');
        const body = overlays[0].lines.join('\n');
        expect(body).toContain('[navigation]');
        expect(body).toContain('model');
        expect(body).toContain('[select]');
        expect(buildDialogRouteLines('model').join('\n')).not.toContain('[tools]');
    }

    @Test('web deep link dispatches the route command and rejects unknown routes')
    webDeepLink() {
        const executed: string[] = [];
        const notices: string[] = [];
        const host = {
            translator: null,
            handleCommand: async (command: string) => { executed.push(command); return true; },
            notify: (message: string) => { notices.push(message); }
        };
        openDialogDeepLink({ ...host, dialog: 'theme' });
        expect(executed).toEqual(['/theme']);
        openDialogDeepLink({ ...host, dialog: 'definitely-not-a-route' });
        expect(executed.length).toEqual(1);
        expect(notices.join(' ')).toContain('definitely-not-a-route');
    }

    @Test('/help group menu opens the dialog route catalogue')
    async helpGroupMenu() {
        const overlays: Array<{ title: string; lines: string[] }> = [];
        const ctx: any = {
            translator: null,
            notify: () => undefined,
            select: async () => 'routes:all',
            state: { openTextOverlay: (title: string, lines: string[]) => { overlays.push({ title, lines }); } }
        };
        await runHelpCommand(ctx, '');
        expect(overlays.length).toEqual(1);
        expect(overlays[0].title).toEqual('Dialog routes');
        expect(overlays[0].lines.join('\n')).toContain('[tools]');
    }

    @Test('dispatches a route and opens the picker without arguments')
    async dispatches() {
        let executed = '';
        let options: any[] = [];
        let title = '';
        const ctx: any = {
            translator: null,
            notify: () => undefined,
            executeCommand: async (command: string) => { executed = command; return true; },
            select: async (menuTitle: string, items: any[]) => {
                title = menuTitle;
                options = items;
                return 'theme';
            },
            state: {}
        };
        await handleDialogCommand(ctx, 'model');
        expect(executed).toEqual('/model');
        await handleDialogCommand(ctx, '');
        expect(title).toEqual('Dialog routes');
        expect(options.map(option => option.value)).toContain('theme');
        expect(options.find(option => option.value === 'theme')?.label).toContain('/theme');
        expect(options.find(option => option.value === 'theme')?.description).toEqual('settings · select');
        expect(executed).toEqual('/theme');
        await handleDialogCommand(ctx, 'nope');
        expect(executed).toEqual('/theme');
    }
}
