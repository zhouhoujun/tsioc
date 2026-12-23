import { WebSessionCatalogService } from '../web-console/session-catalog';
import { WebTeamsService } from '../web-console/teams-data';
import { WebWorkspaceService } from '../web-console/workspace-service';
import { WebConsoleHostService } from '../web-console/console-host';
import { WebAutomationsService } from '../web-console/automations-data';
import { DIRECTORY_BROWSER } from '../src/DirectoryBrowser';

/**
 * Data services shared by the routed shell pages.
 *
 * Kept in their own module so `shell.ts` stays inside the source-size budget;
 * pages resolve these through DI (Teams, Automations, workspace drawers).
 */
export const AGENT_WEB_ROUTE_PROVIDERS = [
    WebSessionCatalogService,
    WebTeamsService,
    WebWorkspaceService,
    WebConsoleHostService,
    WebAutomationsService,
    { provide: DIRECTORY_BROWSER, useExisting: WebWorkspaceService }
];
