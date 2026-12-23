import { agentUiChinese, agentUiEnglish } from '../src/agent-ui.i18n';
import type { UiTranslator } from '../src/agent-ui.i18n';
import { WEB_APP_TITLE, formatWebDocumentTitle } from '../web-console/document-title';
export { WEB_APP_TITLE };

export type WebLocale = 'en' | 'zh-CN';

type Bundle = typeof agentUiEnglish;

function bundleFor(locale: WebLocale): Bundle {
    return (locale === 'zh-CN' ? agentUiChinese : agentUiEnglish) as Bundle;
}

function lookup(bundle: Bundle, key: string): string | undefined {
    return String(key).split('.').reduce<any>((value, part) => value?.[part], bundle.messages)?.toString();
}

export interface WebTranslator {
    readonly state: WebLocaleState;
    readonly locale: WebLocale;
    text(key: string, params?: Record<string, unknown>): string;
    relativeTime(timestamp: number): string;
}

export function resolveWebLocale(requested?: string): WebLocale {
    const value = String(requested || (typeof navigator !== 'undefined' ? navigator.language : '')).toLowerCase();
    return value.startsWith('zh') ? 'zh-CN' : 'en';
}

export interface WebLocaleState { locale: string; }

export function createWebTranslator(requested?: string | WebLocaleState): WebTranslator {
    const state = typeof requested === 'object' ? requested : { locale: resolveWebLocale(requested) };
    return {
        state,
        get locale() { return resolveWebLocale(this.state.locale); },
        text(key: string, params?: Record<string, unknown>): string {
            let value = lookup(bundleFor(this.locale), `agent.web.${key}`) || lookup(bundleFor('en'), `agent.web.${key}`) || key;
            for (const [name, replacement] of Object.entries(params || {})) {
                value = value.replace(new RegExp(`\\{${name}\\}`, 'g'), String(replacement));
            }
            return value;
        },
        relativeTime(timestamp: number): string {
            const minutes = Math.floor(Math.max(0, Date.now() - Number(timestamp || 0)) / 60000);
            if (minutes < 1) return lookup(bundleFor(this.locale), 'agent.web.lessThanMinute') || '<1m';
            if (minutes < 60) return this.text('minutesAgo', { count: minutes });
            const hours = Math.floor(minutes / 60);
            if (hours < 24) return this.text('hoursAgo', { count: hours });
            return this.text('daysAgo', { count: Math.floor(hours / 24) });
        }
    };
}

/**
 * Translator over the shared agent-ui panel catalogue (e.g. the `/jobs`
 * schedule wording) for web pages that reuse panel formatters. Missing keys
 * return undefined so `formatAgentPanelLabel` can use its English fallback.
 */
export function createWebPanelTranslator(locale: WebLocale): UiTranslator {
    const bundle = bundleFor(locale);
    return {
        currentLocale: locale,
        translate(key: string, params?: Record<string, any>): string | undefined {
            const value = lookup(bundle, key);
            if (!value) {
                return undefined;
            }
            return value.replace(/\{(\w+)\}/g, (_match, name: string) => String(params?.[name] ?? ''));
        }
    };
}

/**
 * Set the browser tab title for a routed page (`Home · TSDI Agent`).
 *
 * The session console writes a richer dynamic title through its surface; the
 * top-level pages own the document title so tabs are distinguishable.
 */
export function setWebDocumentTitle(translator: WebTranslator, key: string): void {
    const doc = (globalThis as { document?: { title?: string } }).document;
    if (!doc) {
        return;
    }
    doc.title = formatWebDocumentTitle(translator.text(key));
}
