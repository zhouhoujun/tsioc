export type AgentWebLocale = 'en' | 'zh-CN';

const WEB_COPY: Record<AgentWebLocale, Record<string, string>> = {
    en: {
        home: 'Home',
        searchSessions: 'Search sessions',
        newSession: 'New session',
        closeTab: 'Close tab',
        sessions: 'Sessions',
        projects: 'Projects',
        allProjects: 'All projects',
        settings: 'Settings',
        teams: 'Teams',
        searchPlaceholder: 'Search sessions',
        noSessions: 'No sessions match this view.',
        today: 'Today',
        yesterday: 'Yesterday',
        previous7Days: 'Previous 7 days',
        older: 'Older',
        session: 'session',
        sessionsCount: 'sessions',
        searchShortcut: 'Ctrl K to search',
        refresh: 'Refresh',
        messagesScanned: '{messages} messages · {sessions} sessions scanned',
        noTeamMessages: 'No cross-session messages yet.',
        loading: 'Loading…',
        retry: 'Retry',
        loadFailed: 'Unable to load sessions.'
    },
    'zh-CN': {
        home: '首页',
        searchSessions: '搜索会话',
        newSession: '新建会话',
        closeTab: '关闭标签页',
        sessions: '会话',
        projects: '项目',
        allProjects: '全部项目',
        settings: '设置',
        teams: '协作',
        searchPlaceholder: '搜索会话',
        noSessions: '没有匹配的会话。',
        today: '今天',
        yesterday: '昨天',
        previous7Days: '最近 7 天',
        older: '更早',
        session: '个会话',
        sessionsCount: '个会话',
        searchShortcut: 'Ctrl K 搜索',
        refresh: '刷新',
        messagesScanned: '{messages} 条消息 · 扫描 {sessions} 个会话',
        noTeamMessages: '暂时没有跨会话消息。',
        loading: '加载中…',
        retry: '重试',
        loadFailed: '会话加载失败。'
    }
};

export interface AgentWebTranslator {
    locale: AgentWebLocale;
    text(key: string, params?: Record<string, unknown>): string;
    relativeTime(timestamp: number): string;
}

export function resolveAgentWebLocale(requested?: string): AgentWebLocale {
    const value = String(requested || (typeof navigator !== 'undefined' ? navigator.language : '')).toLowerCase();
    return value.startsWith('zh') ? 'zh-CN' : 'en';
}

export function createAgentWebTranslator(requested?: string): AgentWebTranslator {
    const locale = resolveAgentWebLocale(requested);
    return {
        locale,
        text(key: string, params?: Record<string, unknown>): string {
            let value = WEB_COPY[locale][key] || WEB_COPY.en[key] || key;
            for (const [name, replacement] of Object.entries(params || {})) {
                value = value.replace(new RegExp(`\\{${name}\\}`, 'g'), String(replacement));
            }
            return value;
        },
        relativeTime(timestamp: number): string {
            const minutes = Math.floor(Math.max(0, Date.now() - Number(timestamp || 0)) / 60000);
            if (locale === 'zh-CN') {
                if (minutes < 1) return '刚刚';
                if (minutes < 60) return `${minutes} 分钟前`;
                const hours = Math.floor(minutes / 60);
                if (hours < 24) return `${hours} 小时前`;
                return `${Math.floor(hours / 24)} 天前`;
            }
            if (minutes < 1) return '<1m';
            if (minutes < 60) return `${minutes}m`;
            const hours = Math.floor(minutes / 60);
            if (hours < 24) return `${hours}h`;
            return `${Math.floor(hours / 24)}d`;
        }
    };
}

export function webGroupLabel(translator: AgentWebTranslator, key: string): string {
    return translator.text(key);
}
