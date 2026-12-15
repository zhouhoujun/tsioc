import type { Routes } from '@tsdi/components/router';

/**
 * Browser route table. Each page is a lazy chunk; the session console graph is
 * only loaded on the session/settings routes, never on Home.
 */
export const AGENT_WEB_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () => import('./pages/home.page').then(module => module.AgentWebHomePageComponent)
    },
    {
        path: 'home',
        loadComponent: () => import('./pages/home.page').then(module => module.AgentWebHomePageComponent)
    },
    {
        path: 'teams',
        loadComponent: () => import('./pages/teams.page').then(module => module.AgentWebTeamsPageComponent)
    },
    {
        path: 'automations',
        loadComponent: () => import('./pages/automations.page').then(module => module.AgentWebAutomationsPageComponent)
    },
    {
        path: 'settings',
        loadComponent: () => import('./pages/settings.page').then(module => module.AgentWebSettingsPageComponent)
    },
    {
        path: 'settings/project',
        loadComponent: () => import('./pages/project-settings.page').then(module => module.AgentWebProjectSettingsPageComponent)
    },
    {
        path: 'server/:projectId/session/:sessionId',
        data: { surface: 'session', reuseParams: ['sessionId'] },
        loadComponent: () => import('./pages/session.page').then(module => module.AgentWebSessionPageComponent)
    }
];
