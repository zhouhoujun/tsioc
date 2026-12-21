import { formatContextTokens, type AgentWebContextAddedMode, type AgentWebContextView } from './context-panel-model';
import type { AgentWebContextBreakdownSegment } from './context-panel-stats';

export interface AgentWebContextMapRow {
    id: string;
    label: string;
    tokens: number;
    color: string;
}

export function buildAgentWebContextUsedChartOptions(
    view: AgentWebContextView,
    rows: Array<{ name: string; value: number; color: string }>
): any {
    const total = rows.reduce((sum, row) => sum + row.value, 0) || 1;
    const windowTokens = view.windowTokens > 0 ? view.windowTokens : 0;
    const max = Math.max(total, windowTokens);
    const threshold = windowTokens > 0 ? windowTokens * 0.85 : 0;
    const series = rows.map((row, index) => ({
        name: row.name,
        type: 'bar',
        stack: 'context',
        data: [row.value],
        barWidth: 26,
        itemStyle: { color: row.color, borderRadius: 2 },
        ...(index === 0 && threshold > 0 ? {
            markLine: {
                silent: true,
                symbol: 'none',
                lineStyle: { color: '#c98a5a', type: 'dashed', width: 1 },
                label: { formatter: '85%', color: '#c98a5a', fontSize: 9, position: 'insideEndTop' },
                data: [{ xAxis: threshold }]
            }
        } : {})
    }));
    return {
        animation: false,
        grid: { left: 0, right: 0, top: 4, bottom: 4 },
        tooltip: {
            trigger: 'item',
            formatter: (params: any) => `${params?.seriesName || ''}: ${formatContextTokens(Number(params?.value || 0))}`
        },
        xAxis: { type: 'value', max, show: false },
        yAxis: { type: 'category', data: ['context'], show: false },
        series
    };
}

export function buildAgentWebContextBreakdownChartOptions(rows: AgentWebContextBreakdownSegment[]): any {
    return {
        animation: false,
        tooltip: {
            trigger: 'item',
            formatter: (params: any) => {
                const value = Number(params?.value || 0);
                const percent = Number(params?.percent || 0);
                return `${params?.name || ''}: ${formatContextTokens(value)} (${String(Math.round(percent * 10) / 10)}%)`;
            }
        },
        series: [{
            type: 'pie',
            radius: ['58%', '82%'],
            center: ['50%', '50%'],
            avoidLabelOverlap: false,
            label: { show: false },
            labelLine: { show: false },
            itemStyle: { borderWidth: 0 },
            emphasis: { scale: false },
            data: rows.map(row => ({
                name: row.label,
                value: row.tokens,
                itemStyle: { color: row.color }
            }))
        }]
    };
}

export function buildAgentWebContextAddedChartOptions(view: AgentWebContextView, mode: AgentWebContextAddedMode): any {
    const points = view.history;
    const values = points.map(point => mode === 'total' ? point.total : mode === 'cache' ? (point.cachePct ?? 0) : point.added);
    const color = mode === 'cache' ? '#7f9fc9' : mode === 'total' ? '#c49a5a' : '#7fb89a';
    return {
        animation: false,
        grid: { left: 2, right: 2, top: 8, bottom: 20 },
        tooltip: {
            trigger: 'axis',
            formatter: (params: any) => {
                const entry = Array.isArray(params) ? params[0] : params;
                const value = Number(entry?.value || 0);
                const label = entry?.axisValue || '';
                return mode === 'cache'
                    ? `${label}: ${String(Math.round(value * 100) / 100)}%`
                    : `${label}: ${formatContextTokens(value)}`;
            }
        },
        xAxis: {
            type: 'category',
            data: points.map(point => `#${point.index}`),
            axisLine: { lineStyle: { color: '#343434' } },
            axisTick: { show: false },
            axisLabel: {
                color: '#8a8a8a',
                fontSize: 10,
                interval: points.length > 6 ? Math.floor(points.length / 4) : 0
            }
        },
        yAxis: { type: 'value', show: false, max: mode === 'cache' ? 100 : undefined },
        series: [{
            type: 'bar',
            data: values,
            barMaxWidth: 10,
            itemStyle: { color, borderRadius: [2, 2, 0, 0] }
        }]
    };
}

export function buildAgentWebContextMapChartOptions(rows: AgentWebContextMapRow[]): any {
    const data = rows
        .filter(row => row.tokens > 0)
        .map(row => ({
            name: row.label,
            value: row.tokens,
            itemStyle: { color: row.color }
        }));
    const total = data.reduce((sum, item) => sum + item.value, 0) || 1;
    return {
        animation: false,
        tooltip: {
            trigger: 'item',
            formatter: (params: any) => {
                const value = Number(params?.value || 0);
                const percent = Math.round(value / total * 1000) / 10;
                return `${params?.name || ''}: ${formatContextTokens(value)} (${String(percent)}%)`;
            }
        },
        series: [{
            type: 'treemap',
            roam: false,
            nodeClick: false,
            breadcrumb: { show: false },
            label: {
                show: true,
                color: '#f2f2f2',
                fontSize: 10,
                overflow: 'truncate',
                formatter: (params: any) => {
                    const value = Number(params?.value || 0);
                    const percent = Math.round(value / total * 100);
                    return percent >= 4 ? `${params?.name || ''}\n${percent}%` : `${params?.name || ''}`;
                }
            },
            upperLabel: { show: false },
            itemStyle: { borderColor: '#1b1b1b', borderWidth: 1, gapWidth: 1 },
            data
        }]
    };
}
