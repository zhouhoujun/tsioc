import { InjectToken } from '@tsdi/ioc';

/** Gateway connection supplied to every routed web page. */
export interface AgentWebConfig {
    baseUrl: string;
    token?: string;
    workspace?: string;
    sessionId?: string;
    /** Initial browser UI locale; normalized to en or zh-CN by the web shell. */
    locale?: string;
    /** Shared plain state, proxied independently by each mounted application. */
    localeState?: { locale: string };
}

export const AGENT_WEB_CONFIG = new InjectToken<AgentWebConfig>('AGENT_WEB_CONFIG');
