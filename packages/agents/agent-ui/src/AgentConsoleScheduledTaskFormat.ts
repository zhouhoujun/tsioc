import { formatAgentPanelLabel, type AgentUiTranslator } from './agent-ui.i18n';

interface ScheduledTaskLike {
    sessionId?: string;
    name?: string;
    scheduleType?: string;
    cancelled?: boolean;
    running?: boolean;
    paused?: boolean;
    prompt?: string;
    runAt?: number;
    intervalMs?: number;
    cronExpr?: string;
    nextRunAt?: number;
    lastRunAt?: number;
    runCount?: number;
    failureCount?: number;
    manualRecoveryRequired?: boolean;
    alertOnFailure?: boolean;
    lastError?: string;
}

function pad(value: number, width = 2): string {
    return String(value).padStart(width, '0');
}

/** Local wall-clock stamp: a job runs on the user's clock, not in UTC. */
export function formatScheduledTaskTimestamp(value?: number): string {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return '';
    }
    const date = new Date(value);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
        + `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Compact duration shared by interval and cron descriptions (`45s`, `5m`, `1h30m`). */
export function formatScheduledTaskDuration(ms?: number): string {
    const value = Math.max(0, Math.round(Number(ms) || 0));
    if (value < 1000) {
        return `${value}ms`;
    }
    const seconds = Math.round(value / 1000);
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const rest = seconds % 60;
    const parts: string[] = [];
    if (days) parts.push(`${days}d`);
    if (hours) parts.push(`${hours}h`);
    if (minutes) parts.push(`${minutes}m`);
    if (rest && !days) parts.push(`${rest}s`);
    return parts.join('') || '0s';
}

interface CronFields {
    sec: string;
    min: string;
    hour: string;
    dom: string;
    mon: string;
    dow: string;
}

function splitCron(expr: string): CronFields | undefined {
    const parts = String(expr || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 5) {
        return { sec: '0', min: parts[0], hour: parts[1], dom: parts[2], mon: parts[3], dow: parts[4] };
    }
    if (parts.length === 6) {
        return { sec: parts[0], min: parts[1], hour: parts[2], dom: parts[3], mon: parts[4], dow: parts[5] };
    }
    return undefined;
}

function clock(hour: string, minute: string): string {
    return `${pad(Number(hour))}:${pad(Number(minute))}`;
}

function everyN(field: string): number | undefined {
    const match = /^\*\/(\d+)$/.exec(field);
    const step = match ? Number(match[1]) : 0;
    return step > 0 ? step : undefined;
}

/** Minute list such as `5,35`; keeps a plain minute as a one-item list. */
function minuteList(field: string): string[] | undefined {
    const parts = field.split(',');
    return parts.every(part => /^\d+$/.test(part)) ? parts.map(part => String(Number(part))) : undefined;
}

/**
 * Human description of a cron expression, shared with the run-now/interval
 * wording. Covers the shapes schedulers actually create (every-N, minute
 * lists inside the hour, daily/weekday/weekend/monthly); anything else keeps
 * the raw expression so the panel never invents a schedule it cannot read.
 */
export function describeScheduledTaskCron(
    expr: string,
    translator?: AgentUiTranslator | null
): string {
    const label = (key: string, fallback: string, params?: Record<string, any>) =>
        formatAgentPanelLabel(translator, 'jobs', key, fallback, params);
    const fields = splitCron(expr);
    if (!fields) {
        return label('scheduleCronExpr', 'cron {expr}', { expr: String(expr || '').trim() });
    }
    const { sec, min, hour, dom, mon, dow } = fields;
    const secondsWildcard = sec === '0' || sec === '*';
    const everyMinutes = everyN(min);
    if (secondsWildcard && hour === '*' && dom === '*' && mon === '*' && dow === '*') {
        if (min === '*') {
            return label('scheduleEveryMinute', 'every minute');
        }
        if (everyMinutes) {
            return label('scheduleEveryMinutes', 'every {count} minutes', { count: everyMinutes });
        }
        const minutes = minuteList(min);
        if (minutes?.length) {
            return label('scheduleMinuteList', 'at minute {minutes} of every hour', { minutes: minutes.join(', ') });
        }
    }
    const everyHours = everyN(hour);
    if (secondsWildcard && everyHours && /^\d+$/.test(min) && dom === '*' && mon === '*' && dow === '*') {
        return label('scheduleEveryHours', 'every {count} hours', { count: everyHours });
    }
    if (secondsWildcard && /^\d+$/.test(min) && /^\d+$/.test(hour)) {
        const time = clock(hour, min);
        if (dom === '*' && mon === '*') {
            if (dow === '*') {
                return label('scheduleDailyAt', 'every day at {time}', { time });
            }
            if (dow === '1-5') {
                return label('scheduleWeekdaysAt', 'weekdays at {time}', { time });
            }
            if (dow === '0,6' || dow === '6,0') {
                return label('scheduleWeekendsAt', 'weekends at {time}', { time });
            }
        }
        if (/^\d+$/.test(dom) && mon === '*' && dow === '*') {
            return label('scheduleMonthlyAt', 'day {day} of every month at {time}', { day: dom, time });
        }
    }
    return label('scheduleCronExpr', 'cron {expr}', { expr: String(expr || '').trim() });
}

/** One-line schedule description shown in the jobs list and detail rows. */
export function describeScheduledTaskSchedule(
    task: ScheduledTaskLike,
    translator?: AgentUiTranslator | null
): string {
    const label = (key: string, fallback: string, params?: Record<string, any>) =>
        formatAgentPanelLabel(translator, 'jobs', key, fallback, params);
    if (task.cronExpr) {
        return describeScheduledTaskCron(task.cronExpr, translator);
    }
    const interval = Number(task.intervalMs);
    if (Number.isFinite(interval) && interval > 0) {
        return label('scheduleEvery', 'every {duration}', { duration: formatScheduledTaskDuration(interval) });
    }
    const runAt = Number(task.runAt);
    if (Number.isFinite(runAt) && runAt > 0) {
        return label('scheduleOnce', 'once at {time}', { time: formatScheduledTaskTimestamp(runAt) });
    }
    // A task with no timing fields (only its type) keeps the plain type word
    // instead of inventing a clock value.
    const type = String(task.scheduleType || '').trim();
    if (!type || type === 'once') {
        return label('statusOnce', 'once');
    }
    return type;
}

/**
 * Detail rows for the selected scheduled job. Lives in the presentation layer
 * (not `AgentConsoleSessionState`) so the session state keeps carrying data only
 * while the rows follow the host locale.
 */
export function formatScheduledTaskDetailLines(
    selected: ScheduledTaskLike,
    translator?: AgentUiTranslator | null,
    sessionTitle?: string
): string[] {
    const label = (key: string, fallback: string, params?: Record<string, any>) =>
        formatAgentPanelLabel(translator, 'jobs', key, fallback, params);
    const status = selected.cancelled ? 'statusCancelled'
        : selected.running ? 'statusRunning'
            : selected.paused ? 'statusPaused'
                : 'statusIdle';
    return [
        sessionTitle && sessionTitle !== selected.sessionId
            ? label('detailSessionTitle', 'session {title} ({id})', { title: sessionTitle, id: selected.sessionId })
            : label('detailSession', 'session {id}', { id: selected.sessionId }),
        label('detailSchedule', 'schedule {type}', { type: describeScheduledTaskSchedule(selected, translator) }),
        selected.cronExpr ? label('detailCronExpr', 'cron {expr}', { expr: selected.cronExpr }) : '',
        label('detailStatus', 'status {status}', { status: label(status, status.replace(/^status/, '').toLowerCase()) }),
        selected.name ? label('detailName', 'name {name}', { name: selected.name }) : '',
        selected.prompt ? label('detailPrompt', 'prompt {prompt}', { prompt: selected.prompt }) : '',
        selected.runAt ? `${label('detailRunAt', 'runAt')} ${formatScheduledTaskTimestamp(selected.runAt)}` : '',
        selected.nextRunAt ? `${label('detailNextRunAt', 'nextRunAt')} ${formatScheduledTaskTimestamp(selected.nextRunAt)}` : '',
        selected.lastRunAt ? `${label('detailLastRunAt', 'lastRunAt')} ${formatScheduledTaskTimestamp(selected.lastRunAt)}` : '',
        selected.runCount != null ? label('detailRunCount', 'runCount {count}', { count: selected.runCount }) : '',
        selected.failureCount != null ? label('detailFailureCount', 'failureCount {count}', { count: selected.failureCount }) : '',
        selected.manualRecoveryRequired ? label('detailManualRecovery', 'manual recovery required') : '',
        selected.alertOnFailure ? label('detailAlertOnFailure', 'alert on failure') : '',
        selected.lastError ? label('detailLastError', 'lastError {error}', { error: selected.lastError }) : ''
    ].filter(Boolean);
}
