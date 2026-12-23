import expect = require('expect');
import * as fs from 'fs';
import * as path from 'path';
import { Suite, Test } from '@tsdi/unit';

function sourceFiles(root: string): string[] {
    const files: string[] = [];
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        const target = path.join(root, entry.name);
        if (entry.isDirectory()) {
            files.push(...sourceFiles(target));
        } else if (entry.isFile() && entry.name.endsWith('.ts')) {
            files.push(target);
        }
    }
    return files;
}

function relativeFilesWithMatch(root: string, pattern: RegExp): string[] {
    return sourceFiles(root)
        .filter(file => pattern.test(fs.readFileSync(file, 'utf8')))
        .map(file => path.relative(root, file).replace(/\\/g, '/'));
}

@Suite('agent UI architecture contracts')
export class ArchitectureContractTest {
    private readonly agentUiSrc = path.resolve(__dirname, '../src');
    private readonly componentsSrc = path.resolve(__dirname, '../../../components/src');
    private readonly commonSrc = path.resolve(__dirname, '../../../components/ui/common');
    private readonly consoleSrc = path.resolve(__dirname, '../../../components/console/src');
    private readonly htmlSrc = path.resolve(__dirname, '../../../components/html/src');
    private readonly consoleAdapter = path.resolve(__dirname, '../console');
    private readonly webAdapter = path.resolve(__dirname, '../web-console');

    @Test('agent-ui source does not import console implementation or Node modules directly')
    async agentUiImportsRemainPlatformNeutral() {
        const forbiddenImport = /(?:from\s*|import\s*\(|require\s*\()\s*['"](?:@tsdi\/components\/(?:console|html)|node:[^'"]+|buffer|child_process|crypto|events|fs|http|https|net|os|path|stream|tls|url|util|worker_threads)['"]/;
        expect(relativeFilesWithMatch(this.agentUiSrc, forbiddenImport)).toEqual([]);
    }

    @Test('console component source does not import Node modules directly')
    async consoleImportsRemainPlatformNeutral() {
        const nodeImport = /(?:from\s*|import\s*\(|require\s*\()\s*['"](?:node:[^'"]+|buffer|child_process|crypto|events|fs|http|https|net|os|path|stream|tls|url|util|worker_threads)['"]/;
        expect(relativeFilesWithMatch(this.consoleSrc, nodeImport)).toEqual([]);
        expect(relativeFilesWithMatch(this.consoleSrc, /\brequire\s*\(/)).toEqual([]);
        expect(relativeFilesWithMatch(this.consoleSrc, /globalThis\s+as\s+any/)).toEqual([]);
    }

    @Test('HTML and console renderers remain independent platform adapters')
    async renderersDoNotImportEachOther() {
        expect(relativeFilesWithMatch(this.consoleSrc, /@tsdi\/components\/html|components\/html/)).toEqual([]);
        expect(relativeFilesWithMatch(this.htmlSrc, /@tsdi\/components\/console|components\/console/)).toEqual([]);
        expect(relativeFilesWithMatch(this.commonSrc, /@tsdi\/components\/(?:html|console)|components\/(?:html|console)/)).toEqual([]);
        expect(relativeFilesWithMatch(this.consoleAdapter, /@tsdi\/components\/html|@tsdi\/agent-ui\/web-console/)).toEqual([]);
        expect(relativeFilesWithMatch(this.webAdapter, /@tsdi\/components\/console|@tsdi\/agent-ui\/console/)).toEqual([]);
    }

    @Test('only the console platform clock owns interval-driven animation')
    async animationClockRemainsPlatformOwned() {
        expect(relativeFilesWithMatch(this.componentsSrc, /\bsetInterval\s*\(/)).toEqual([]);
        expect(relativeFilesWithMatch(this.agentUiSrc, /\bsetInterval\s*\(/)).toEqual([]);
        expect(relativeFilesWithMatch(this.consoleSrc, /\bsetInterval\s*\(/)).toEqual(['animation-clock.ts']);
        expect(relativeFilesWithMatch(this.htmlSrc, /\brequestAnimationFrame\s*\(/)).toEqual(['animation-clock.ts']);
    }

    @Test('shared directory picker is renderer-neutral and composed by web routes')
    async sharedDirectoryPickerReusedByWebRoute() {
        const picker = fs.readFileSync(path.join(this.agentUiSrc, 'DirectoryPickerComponent.ts'), 'utf8');
        expect(picker).toContain("selector: 'agent-directory-picker'");
        expect(picker).toContain('DIRECTORY_BROWSER');
        expect(/(?:document|window)\./.test(picker)).toEqual(false);
        expect(/@tsdi\/components\/(?:html|console)/.test(picker)).toEqual(false);
        const home = fs.readFileSync(path.join(this.agentUiSrc, 'HomeComponent.ts'), 'utf8');
        expect(home).toContain('DirectoryPickerComponent');
        expect(home).toContain('<agent-directory-picker');
        const page = fs.readFileSync(path.resolve(__dirname, '../web/pages/home.page.ts'), 'utf8');
        expect(page).toContain('HomeComponent');
        expect(page).toContain('<agent-home');
        expect(page).toContain('HomeAdapter');
        expect(page.includes('../directory-picker')).toEqual(false);
        const routes = fs.readFileSync(path.resolve(__dirname, '../web/shell-route-providers.ts'), 'utf8');
        expect(routes).toContain('DIRECTORY_BROWSER');
        expect(routes).toContain('useExisting: WebWorkspaceService');
        const moduleSource = fs.readFileSync(path.join(this.agentUiSrc, 'agent-ui.module.ts'), 'utf8');
        expect(moduleSource).toContain('DirectoryPickerComponent');
    }

    @Test('web workbench resize and tab strip are framework components, not helper modules')
    async workbenchResizeAndTabsAreComponents() {
        expect(fs.existsSync(path.resolve(__dirname, '../web/session-workbench-resize.ts'))).toEqual(false);
        expect(fs.existsSync(path.resolve(__dirname, '../web/session-workbench-tabs.ts'))).toEqual(false);
        const tabBar = fs.readFileSync(path.join(this.agentUiSrc, 'WorkbenchTabBarComponent.ts'), 'utf8');
        expect(tabBar).toContain("selector: 'agent-workbench-tab-bar'");
        expect(tabBar).toContain('@Component');
        expect(/\b(?:document|window)\./.test(tabBar)).toEqual(false);
        const resize = fs.readFileSync(path.resolve(__dirname, '../web-console/workbench-resize.ts'), 'utf8');
        expect(resize).toContain('@Directive');
        expect(resize).toContain('agent-web-workbench-resize');
        const session = fs.readFileSync(path.resolve(__dirname, '../web/pages/session.page.ts'), 'utf8');
        expect(session).toContain('WorkbenchTabBarComponent');
        expect(session).toContain('<agent-workbench-tab-bar');
        expect(session).toContain('WebWorkbenchResizeDirective');
        expect(session).toContain('agent-web-workbench-resize');
        expect(session.includes('session-workbench-')).toEqual(false);
        const moduleSource = fs.readFileSync(path.join(this.agentUiSrc, 'agent-ui.module.ts'), 'utf8');
        expect(moduleSource).toContain('WorkbenchTabBarComponent');
    }

    @Test('review panel tabs and toolbar are framework components, not a mixin')
    async reviewPanelUsesComponents() {
        expect(fs.existsSync(path.resolve(__dirname, '../web/review-panel-tabs.ts'))).toEqual(false);
        const review = fs.readFileSync(path.resolve(__dirname, '../web/review-panel.ts'), 'utf8');
        expect(review.includes('extends ReviewPanelTabs')).toEqual(false);
        expect(review.includes('ReviewToolbarComponent')).toEqual(true);
        expect(review.includes('<agent-review-toolbar')).toEqual(true);
        const toolbar = fs.readFileSync(path.join(this.agentUiSrc, 'ReviewToolbarComponent.ts'), 'utf8');
        expect(toolbar).toContain("selector: 'agent-review-toolbar'");
        expect(toolbar).toContain('@Component');
        expect(/\b(?:document|window)\./.test(toolbar)).toEqual(false);
    }

    @Test('web teams route composes the shared Teams component through its adapter')
    async teamsRouteUsesSharedComponent() {
        const component = fs.readFileSync(path.join(this.agentUiSrc, 'TeamsComponent.ts'), 'utf8');
        expect(component).toContain("selector: 'agent-teams'");
        expect(component).toContain('@Component');
        expect(/\b(?:document|window)\./.test(component)).toEqual(false);
        const adapter = fs.readFileSync(path.join(this.agentUiSrc, 'TeamsAdapter.ts'), 'utf8');
        expect(adapter).toContain('AGENT_TEAMS_ADAPTER');
        const page = fs.readFileSync(path.resolve(__dirname, '../web/pages/teams.page.ts'), 'utf8');
        expect(page).toContain('TeamsComponent');
        expect(page).toContain('<agent-teams');
        expect(page).toContain('AGENT_TEAMS_ADAPTER');
        const moduleSource = fs.readFileSync(path.join(this.agentUiSrc, 'agent-ui.module.ts'), 'utf8');
        expect(moduleSource).toContain('TeamsComponent');
    }

    @Test('web automations route composes the shared Automations component through its adapter')
    async automationsRouteUsesSharedComponent() {
        const component = fs.readFileSync(path.join(this.agentUiSrc, 'AutomationsComponent.ts'), 'utf8');
        expect(component).toContain("selector: 'agent-automations'");
        expect(component).toContain('@Component');
        expect(/\b(?:document|window)\./.test(component)).toEqual(false);
        const adapter = fs.readFileSync(path.join(this.agentUiSrc, 'AutomationsAdapter.ts'), 'utf8');
        expect(adapter).toContain('AGENT_AUTOMATIONS_ADAPTER');
        const page = fs.readFileSync(path.resolve(__dirname, '../web/pages/automations.page.ts'), 'utf8');
        expect(page).toContain('AutomationsComponent');
        expect(page).toContain('<agent-automations');
        expect(page).toContain('AGENT_AUTOMATIONS_ADAPTER');
        expect(fs.existsSync(path.resolve(__dirname, '../web-console/automations-create.ts'))).toEqual(false);
        const moduleSource = fs.readFileSync(path.join(this.agentUiSrc, 'agent-ui.module.ts'), 'utf8');
        expect(moduleSource).toContain('AutomationsComponent');
    }

    @Test('web shell composes the shared command palette component')
    async shellPaletteUsesSharedComponent() {
        expect(fs.existsSync(path.resolve(__dirname, '../web/shell-palette.ts'))).toEqual(false);
        expect(fs.existsSync(path.resolve(__dirname, '../web/palette-panel.ts'))).toEqual(false);
        expect(fs.existsSync(path.resolve(__dirname, '../web/palette.ts'))).toEqual(false);
        const component = fs.readFileSync(path.join(this.agentUiSrc, 'CommandPaletteComponent.ts'), 'utf8');
        expect(component).toContain("selector: 'agent-command-palette'");
        expect(component).toContain('@Component');
        expect(/\b(?:document|window)\./.test(component)).toEqual(false);
        const adapter = fs.readFileSync(path.join(this.agentUiSrc, 'CommandPaletteAdapter.ts'), 'utf8');
        expect(adapter).toContain('CommandPaletteAdapter');
        const shell = fs.readFileSync(path.resolve(__dirname, '../web/shell.ts'), 'utf8');
        expect(shell).toContain('CommandPaletteComponent');
        expect(shell).toContain('<agent-command-palette');
        expect(shell.includes('shell-palette')).toEqual(false);
    }

    @Test('web home route composes the shared Home component through its adapter')
    async homeRouteUsesSharedComponent() {
        const component = fs.readFileSync(path.join(this.agentUiSrc, 'HomeComponent.ts'), 'utf8');
        expect(component).toContain("selector: 'agent-home'");
        expect(component).toContain('@Component');
        expect(/\b(?:document|window)\./.test(component)).toEqual(false);
        const adapter = fs.readFileSync(path.join(this.agentUiSrc, 'HomeAdapter.ts'), 'utf8');
        expect(adapter).toContain('HomeAdapter');
        const moduleSource = fs.readFileSync(path.join(this.agentUiSrc, 'agent-ui.module.ts'), 'utf8');
        expect(moduleSource).toContain('HomeComponent');
    }

    @Test('web review and workspace DOM helpers live in framework components/directives')
    async reviewAndWorkspaceHelpersAreComponents() {
        expect(fs.existsSync(path.resolve(__dirname, '../web/review-window.ts'))).toEqual(false);
        expect(fs.existsSync(path.resolve(__dirname, '../web/workspace-symbols.ts'))).toEqual(false);
        const review = fs.readFileSync(path.resolve(__dirname, '../web/review-panel.ts'), 'utf8');
        expect(review).toContain('WebReviewRevealDirective');
        expect(review).toContain('agent-web-review-reveal');
        const reveal = fs.readFileSync(path.resolve(__dirname, '../web-console/review-reveal.ts'), 'utf8');
        expect(reveal).toContain('@Directive');
        expect(reveal).toContain('agent-web-review-reveal');
        const preview = fs.readFileSync(path.resolve(__dirname, '../web/workspace-code-preview.ts'), 'utf8');
        expect(preview).toContain('scrollToLineWhenReady');
        const model = fs.readFileSync(path.resolve(__dirname, '../src/WorkspaceFilesModel.ts'), 'utf8');
        expect(model).toContain('extractAgentWorkspaceSymbols');
        expect(model).not.toContain('querySelector');
    }

    @Test('browser console key/wheel routing lives on the chrome component')
    async chromeOwnsBrowserInputRouting() {
        expect(fs.existsSync(path.resolve(__dirname, '../web-console/key-routing.ts'))).toEqual(false);
        expect(fs.existsSync(path.resolve(__dirname, '../web-console/wheel-routing.ts'))).toEqual(false);
        expect(fs.existsSync(path.resolve(__dirname, '../web-console/history-keys.ts'))).toEqual(false);
        const chrome = fs.readFileSync(path.resolve(__dirname, '../web-console/chrome.ts'), 'utf8');
        expect(chrome).toContain('handleWheel(');
        expect(chrome).toContain('handleHistoryKey(');
        expect(chrome).toContain('routeFocusKey(');
        const consoleSource = fs.readFileSync(path.resolve(__dirname, '../web-console/web-console.ts'), 'utf8');
        expect(consoleSource).toContain('chrome?.handleWheel');
        expect(consoleSource).toContain('chrome?.handleHistoryKey');
    }

    @Test('session menu/copy projections are shared and browser clipboard is a platform adapter')
    async shellMenuHelpersAreSharedModels() {
        expect(fs.existsSync(path.resolve(__dirname, '../web/header-actions.ts'))).toEqual(false);
        expect(fs.existsSync(path.resolve(__dirname, '../web/shell-extensions.ts'))).toEqual(false);
        expect(fs.existsSync(path.resolve(__dirname, '../web/session-copy.ts'))).toEqual(false);
        expect(fs.existsSync(path.resolve(__dirname, '../web-console/workspace-sync.ts'))).toEqual(false);
        const menu = fs.readFileSync(path.join(this.agentUiSrc, 'SessionMenuModel.ts'), 'utf8');
        expect(menu).toContain('buildWebExtensionItems');
        expect(menu).toContain('buildReviewActionItems');
        const copy = fs.readFileSync(path.join(this.agentUiSrc, 'SessionCopyModel.ts'), 'utf8');
        expect(copy).toContain('buildWebSessionCopyItems');
        expect(/\b(?:document|window)\./.test(copy)).toEqual(false);
        const clipboard = fs.readFileSync(path.resolve(__dirname, '../web-console/clipboard.ts'), 'utf8');
        expect(clipboard).toContain('writeWebClipboard');
        expect(clipboard).toContain('copyWebSessionItem');
        const worktree = fs.readFileSync(path.resolve(__dirname, '../web-console/worktree.ts'), 'utf8');
        expect(worktree).toContain('bindWebWorkspaceSync');
        expect(worktree).toContain('updateWebSessionWorkspace');
    }

    @Test('project picker menu is a shared component composed by the web shell')
    async projectMenuIsSharedComponent() {
        const component = fs.readFileSync(path.join(this.agentUiSrc, 'ProjectMenuComponent.ts'), 'utf8');
        expect(component).toContain("selector: 'agent-project-menu'");
        expect(component).toContain('@Component');
        expect(/\b(?:document|window)\./.test(component)).toEqual(false);
        const model = fs.readFileSync(path.join(this.agentUiSrc, 'ProjectMenuModel.ts'), 'utf8');
        expect(model).toContain('buildWebProjectMenu');
        expect(model).toContain('loadWebProjectOverview');
        expect(/\b(?:document|window)\./.test(model)).toEqual(false);
        const shell = fs.readFileSync(path.resolve(__dirname, '../web/shell.ts'), 'utf8');
        expect(shell).toContain('ProjectMenuComponent');
        expect(shell).toContain('<agent-project-menu');
        expect(shell.includes('agent-web-project-current')).toEqual(false);
        const moduleSource = fs.readFileSync(path.join(this.agentUiSrc, 'agent-ui.module.ts'), 'utf8');
        expect(moduleSource).toContain('ProjectMenuComponent');
    }

    @Test('session state does not restore manual subscription notification APIs')
    async sharedStateUsesReactiveProxyBroadcasting() {
        const state = fs.readFileSync(path.join(this.agentUiSrc, 'AgentSessionState.ts'), 'utf8');
        expect(/\b(?:subscribe|notify|batch)\s*\(/.test(state)).toEqual(false);
        expect(/\b(?:private|protected|public)\s+(?:readonly\s+)?listeners\b/.test(state)).toEqual(false);
    }

    @Test('Observable data sources drive reactive bindings without manual subscriptions')
    async observableDataSourcesDriveBindings() {
        const client = fs.readFileSync(path.resolve(__dirname, '../web-console/agent-web-client.ts'), 'utf8');
        expect(client).toContain('observeWebRpc');
        const catalog = fs.readFileSync(path.resolve(__dirname, '../web-console/session-catalog.ts'), 'utf8');
        expect(catalog).toContain('list$(');
        expect(catalog).toContain('pendingApprovals$(');
        expect(catalog).toContain('observeRpc(');
        const workspace = fs.readFileSync(path.resolve(__dirname, '../web-console/workspace-service.ts'), 'utf8');
        expect(workspace).toContain('info$(');
        expect(workspace).toContain('projectMetadata$(');
        const adapter = fs.readFileSync(path.join(this.agentUiSrc, 'HomeAdapter.ts'), 'utf8');
        expect(adapter).toContain('observeHome?(): Observable<HomeViewData>');
        const home = fs.readFileSync(path.join(this.agentUiSrc, 'HomeComponent.ts'), 'utf8');
        expect(home).toContain('bindObservableHome(');
        expect(home).toContain('isObservable');
        expect(home.includes('.subscribe(')).toEqual(false);
        const homePage = fs.readFileSync(path.resolve(__dirname, '../web/pages/home.page.ts'), 'utf8');
        expect(homePage).toContain('observeHome:');
        expect(homePage).toContain('list$');
        expect(homePage).toContain('pendingApprovals$');
        expect(homePage.includes('.subscribe(')).toEqual(false);
        const shell = fs.readFileSync(path.resolve(__dirname, '../web/shell.ts'), 'utf8');
        expect(shell).toContain('observeWebProjectInfo');
        expect(shell).toContain('isObservable');
        const rpc = fs.readFileSync(path.resolve(__dirname, '../src/HttpAgentConsoleAppRpc.ts'), 'utf8');
        expect(rpc).toContain('request$(');
        const reactive = fs.readFileSync(path.join(this.componentsSrc, 'reactive.ts'), 'utf8');
        expect(reactive).toContain('instanceof Observable');
        expect(reactive).toContain('readObservable');
        const effect = fs.readFileSync(path.join(this.componentsSrc, 'effect.ts'), 'utf8');
        expect(effect).toContain('readObservable');
    }

    @Test('workspace files feature is a shared component composed by the web route')
    async workspaceFilesIsSharedComponent() {
        for (const helper of ['workspace-files.ts', 'workspace-files-model.ts', 'workspace-files-operations.ts', 'workspace-files-keyboard.ts', 'workspace-files-menu.ts', 'workspace-files-editor-tabs.ts', 'workspace-files-tree.ts', 'workspace-diff-model.ts']) {
            expect(fs.existsSync(path.resolve(__dirname, '../web', helper))).toEqual(false);
        }
        const component = fs.readFileSync(path.join(this.agentUiSrc, 'WorkspaceFilesComponent.ts'), 'utf8');
        expect(component).toContain('WorkspaceFilesComponent');
        expect(component).toContain('WORKSPACE_FILES_ADAPTER');
        expect(/@tsdi\/components\/(?:html|console)/.test(component)).toEqual(false);
        expect(/from '\.\.\/web-/.test(component)).toEqual(false);
        const adapter = fs.readFileSync(path.join(this.agentUiSrc, 'WorkspaceFilesAdapter.ts'), 'utf8');
        expect(adapter).toContain('WORKSPACE_FILES_ADAPTER');
        for (const file of ['WorkspaceFilesAdapter.ts', 'WorkspaceFilesModel.ts', 'WorkspaceFilesComponent.ts', 'WorkspaceFilesOperations.ts', 'WorkspaceFilesKeyboard.ts', 'WorkspaceFilesMenu.ts', 'WorkspaceFilesEditorTabs.ts', 'WorkspaceFilesTree.ts', 'WorkspaceFileViews.ts', 'WorkspaceDiffModel.ts']) {
            const source = fs.readFileSync(path.join(this.agentUiSrc, file), 'utf8');
            expect(/from '\.\.\/web/.test(source)).toEqual(false);
            expect(/@tsdi\/components\/(?:html|console)/.test(source)).toEqual(false);
            expect(/\b(?:document|window)\./.test(source)).toEqual(false);
        }
        const session = fs.readFileSync(path.resolve(__dirname, '../web/pages/session.page.ts'), 'utf8');
        expect(session).toContain('WorkspaceFilesComponent');
        expect(session).toContain('<agent-workspace-files');
        expect(session).toContain('WORKSPACE_FILES_ADAPTER');
        const moduleSource = fs.readFileSync(path.join(this.agentUiSrc, 'agent-ui.module.ts'), 'utf8');
        expect(moduleSource).toContain('WorkspaceFilesComponent');
        const index = fs.readFileSync(path.join(this.agentUiSrc, 'index.ts'), 'utf8');
        expect(index).toContain('WorkspaceFilesComponent');
    }
}
