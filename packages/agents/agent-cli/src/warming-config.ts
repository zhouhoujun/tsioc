import * as fs from 'fs';
import * as path from 'path';
import type { AgentWarmingOptions } from '@tsdi/agent';

const UNIT_MS: Record<string, number> = {
    ms: 1,
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000
};

const UNIT_ALIASES: Record<string, string> = {
    millisecond: 'ms', milliseconds: 'ms',
    second: 's', seconds: 's', sec: 's', secs: 's',
    minute: 'm', minutes: 'm', min: 'm', mins: 'm',
    hour: 'h', hours: 'h', hr: 'h', hrs: 'h',
    day: 'd', days: 'd'
};

/** Parse `"5 minutes"`, `"90s"`, `"2h"` or milliseconds into ms. */
export function parseWarmingDuration(value: unknown): number | undefined {
    if (typeof value === 'number') {
        return Number.isFinite(value) && value > 0 ? Math.floor(value) : undefined;
    }
    const text = String(value ?? '').trim().toLowerCase();
    if (!text || text === 'auto') {
        return undefined;
    }
    const match = /^(\d+(?:\.\d+)?)\s*([a-z]+)?$/.exec(text);
    if (!match) {
        return undefined;
    }
    const unit = UNIT_ALIASES[match[2] || 'ms'] || match[2] || 'ms';
    const factor = UNIT_MS[unit];
    if (!factor) {
        return undefined;
    }
    const ms = Math.floor(Number(match[1]) * factor);
    return ms > 0 ? ms : undefined;
}

/** Read `warming` from `<root>/settings.json`; absent/false keeps warming off. */
export function resolveWarmingConfig(root: string): AgentWarmingOptions | undefined {
    const file = path.join(path.resolve(String(root || '').trim() || process.cwd()), 'settings.json');
    let raw: any;
    try {
        raw = JSON.parse(fs.readFileSync(file, 'utf8')).warming;
    } catch {
        return undefined;
    }
    if (raw === true) {
        return {};
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return undefined;
    }
    const prompt = String(raw.prompt || '').trim();
    const intervalMs = parseWarmingDuration(raw.interval);
    const durationMs = parseWarmingDuration(raw.duration);
    return {
        ...(prompt ? { prompt } : {}),
        ...(intervalMs ? { intervalMs } : {}),
        ...(durationMs ? { durationMs } : {})
    };
}
