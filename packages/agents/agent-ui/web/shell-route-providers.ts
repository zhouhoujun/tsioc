import { AgentWebSessionCatalogService } from '../web-console/session-catalog';
import { AgentWebTeamsService } from '../web-console/teams-data';
import { AgentWebWorkspaceService } from '../web-console/workspace-service';
import { AgentWebConsoleHostService } from '../web-console/console-host';
import { AgentWebAutomationsService } from '../web-console/automations-data';
import { AGENT_DIRECTORY_BROWSER } from '../src/AgentDirectoryBrowser';

/**
 * Data services shared by the routed shell pages.
 *
 * Kept in their own module so `shell.ts` stays inside the source-size budget;
 * pages resolve these through DI (Teams, Automations, workspace drawers).
 */
export const AGENT_WEB_ROUTE_PROVIDERS = [
    AgentWebSessionCatalogService,
    AgentWebTeamsService,
    AgentWebWorkspaceService,
    AgentWebConsoleHostService,
    AgentWebAutomationsService,
    { provide: AGENT_DIRECTORY_BROWSER, useExisting: AgentWebWorkspaceService }
];
