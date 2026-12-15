import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { agentUiChinese, agentUiEnglish } from '../src/agent-ui.i18n';
import { buildSelectedScheduledTaskCopyText, formatScheduledTimestamp } from '../src/AgentConsoleSessionNavigation';
import {
    describeScheduledTaskCron,
    describeScheduledTaskSchedule,
    formatScheduledTaskDetailLines,
    formatScheduledTaskDuration,
    formatScheduledTaskTimestamp
} from '../src/AgentConsoleScheduledTaskFormat';

function translateFrom(bundle: typeof agentUiEnglish) {
    return (key: string, params?: Record<string, any>) => {
        const parts = key.split('.');
        let current: any = (bundle as any).messages;
        for (const part of parts) {
            if (current && typeof current === 'object' && part in current) {
                current = current[part];
            } else {
                return key;
            }
        }
        if (typeof current !== 'string') {
            return key;
        }
        return current.replace(/\{(\w+)\}/g, (_m, name: string) => String(params?.[name] ?? ''));
    };
}

const en = { translate: translateFrom(agentUiEnglish as any) } as any;
const zh = { translate: translateFrom(agentUiChinese as any) } as any;

function localStamp(value: number): string {
    const date = new Date(value);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

@Suite('scheduled task schedule formatting')
export class ScheduledTaskFormatTest {

    @Test('interval descriptions read like the schedule, not the schedule type')
    interval() {
        expect(describeScheduledTaskSchedule({ intervalMs: 30_000 }, en)).toEqual('every 30s');
        expect(describeScheduledTaskSchedule({ intervalMs: 5 * 60_000 }, en)).toEqual('every 5m');
        expect(describeScheduledTaskSchedule({ intervalMs: 90 * 60_000 }, en)).toEqual('every 1h30m');
        expect(describeScheduledTaskSchedule({ intervalMs: 2 * 86_400_000 }, en)).toEqual('every 2d');
        expect(formatScheduledTaskDuration(0)).toEqual('0ms');
        expect(formatScheduledTaskDuration(1_500)).toEqual('2s');
    }

    @Test('one-shot jobs show a local wall-clock time')
    oneShot() {
        const runAt = new Date(2026, 11, 13, 9, 5, 0).getTime();
        expect(describeScheduledTaskSchedule({ runAt }, en)).toEqual(`once at ${localStamp(runAt)}`);
        expect(formatScheduledTaskTimestamp(runAt)).toEqual(localStamp(runAt));
        // A stamp is the user's clock, not UTC.
        expect(formatScheduledTaskTimestamp(runAt)).not.toEqual(new Date(runAt).toISOString());
    }

    @Test('cron minute lists inside the hour stay exact')
    minuteLists() {
        expect(describeScheduledTaskCron('5,35 * * * *', en)).toEqual('at minute 5, 35 of every hour');
        expect(describeScheduledTaskCron('5 * * * *', en)).toEqual('at minute 5 of every hour');
        expect(describeScheduledTaskCron('0 5,35 * * * *', en)).toEqual('at minute 5, 35 of every hour');
    }

    @Test('cron every-N, daily, weekday, weekend and monthly shapes')
    commonShapes() {
        expect(describeScheduledTaskCron('* * * * *', en)).toEqual('every minute');
        expect(describeScheduledTaskCron('*/15 * * * *', en)).toEqual('every 15 minutes');
        expect(describeScheduledTaskCron('0 0 */2 * * *', en)).toEqual('every 2 hours');
        expect(describeScheduledTaskCron('0 9 * * *', en)).toEqual('every day at 09:00');
        expect(describeScheduledTaskCron('0 0 9 * * *', en)).toEqual('every day at 09:00');
        expect(describeScheduledTaskCron('0 9 * * 1-5', en)).toEqual('weekdays at 09:00');
        expect(describeScheduledTaskCron('30 8 * * 0,6', en)).toEqual('weekends at 08:30');
        expect(describeScheduledTaskCron('0 9 1 * *', en)).toEqual('day 1 of every month at 09:00');
    }

    @Test('unrecognized cron expressions keep the raw expression')
    fallback() {
        expect(describeScheduledTaskCron('bogus', en)).toEqual('cron bogus');
        expect(describeScheduledTaskCron('0 9 1 6 *', en)).toEqual('cron 0 9 1 6 *');
        // Seconds-level cadence has no human form here; it must stay readable.
        expect(describeScheduledTaskCron('*/5 * * * * *', en)).toEqual('cron */5 * * * * *');
    }

    @Test('detail rows localize the schedule and keep the raw cron expression')
    detailRows() {
        const nextRunAt = new Date(2026, 11, 13, 9, 30, 0).getTime();
        const lines = formatScheduledTaskDetailLines({
            sessionId: 's1',
            prompt: 'tick',
            cronExpr: '5,35 * * * *',
            scheduleType: 'cron',
            nextRunAt
        }, en);
        expect(lines).toContain('schedule at minute 5, 35 of every hour');
        expect(lines).toContain('cron 5,35 * * * *');
        expect(lines).toContain(`nextRunAt ${localStamp(nextRunAt)}`);

        const titled = formatScheduledTaskDetailLines({ sessionId: 's1', cronExpr: '5,35 * * * *' }, en, 'My scheduled session');
        expect(titled).toContain('session My scheduled session (s1)');
        const zhTitled = formatScheduledTaskDetailLines({ sessionId: 's1', intervalMs: 300_000 }, zh, '每日同步');
        expect(zhTitled).toContain('会话 每日同步（s1）');

        const zhLines = formatScheduledTaskDetailLines({ sessionId: 's1', intervalMs: 300_000, prompt: 'tick' }, zh);
        expect(zhLines).toContain('调度 每 5m');
        const named = formatScheduledTaskDetailLines({ sessionId: 's1', name: 'Nightly ping', prompt: 'tick' }, en);
        expect(named).toContain('name Nightly ping');
        const zhNamed = formatScheduledTaskDetailLines({ sessionId: 's1', name: '夜间同步', prompt: 'tick' }, zh);
        expect(zhNamed).toContain('名称 夜间同步');
    }

    @Test('copied job text keeps raw timing fields and local stamps')
    copyText() {
        const nextRunAt = new Date(2026, 11, 13, 10, 35, 0).getTime();
        const state: any = {
            selectedScheduledTask: {
                id: 'j1', sessionId: 's1', prompt: 'ping', scheduleType: 'cron',
                cronExpr: '5,35 * * * *', nextRunAt, runCount: 2
            }
        };
        const text = buildSelectedScheduledTaskCopyText(state);
        expect(text).toContain('cronExpr=5,35 * * * *');
        expect(text).toContain(`nextRunAt=${localStamp(nextRunAt)}`);
        expect(text).toContain('runCount=2');
        // The panel shows local time; the copied stamp must match it, not UTC ISO.
        expect(text).not.toContain('.000Z');
        expect(formatScheduledTimestamp(nextRunAt)).toEqual(localStamp(nextRunAt));

        const intervalState: any = {
            selectedScheduledTask: { id: 'j2', sessionId: 's1', prompt: 'tick', scheduleType: 'interval', intervalMs: 300_000 }
        };
        expect(buildSelectedScheduledTaskCopyText(intervalState)).toContain('intervalMs=300000');
        const namedState: any = {
            selectedScheduledTask: { id: 'j3', sessionId: 's1', name: 'Nightly ping', prompt: 'tick', scheduleType: 'once', runAt: nextRunAt }
        };
        expect(buildSelectedScheduledTaskCopyText(namedState)).toContain('name=Nightly ping');
    }

    @Test('Chinese descriptions follow the same shapes')
    chinese() {
        expect(describeScheduledTaskSchedule({ intervalMs: 300_000 }, zh)).toEqual('每 5m');
        expect(describeScheduledTaskCron('5,35 * * * *', zh)).toEqual('每小时第 5, 35 分');
        expect(describeScheduledTaskCron('0 9 * * 1-5', zh)).toEqual('工作日 09:00');
        expect(describeScheduledTaskSchedule({ runAt: new Date(2026, 11, 13, 9, 5, 0).getTime() }, zh))
            .toEqual('2026-12-13 09:05:00 执行一次');
    }
}
