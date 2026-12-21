import { formatContextTokens, type AgentWebContextAddedMode, type AgentWebContextView } from './context-panel-model';
import type { AgentWebContextBreakdownSegment } from './context-panel-stats';
import { resolveAgentWebContextTheme, type AgentWebContextTheme } from './context-panel-theme';

export interface AgentWebContextMapRow {
    id: string;
    label: string;
    tokens: number;
    color: string;
}

export interface AgentWebContextChartOptionsContext {
    theme?: AgentWebContextTheme;
    selectedId?: string | null;
    categoryLabels?: Record<string, string>;
}

function escapeHtml(value: unknown): string {
    return String(value ?? '').replace(/[&<>"']/g, ch => (
        ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;'
    ));
}

function formatPercent(value: number): string {
    const rounded = Math.round(value * 10) / 10;
    return (Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)) + '%';
}

function tooltipHtml(title: string, value: string, meta?: string): string {
    return '<div class="agent-web-context-tooltip-title">' + escapeHtml(title) + '</div>'
        + '<div class="agent-web-context-tooltip-row">'
        + '<span class="agent-web-context-tooltip-value">' + escapeHtml(value) + '</span>'
        + (meta ? '<span class="agent-web-context-tooltip-meta">' + escapeHtml(meta) + '</span>' : '')
        + '</div>';
}

function tooltipOption(
    theme: AgentWebContextTheme,
    trigger: 'item' | 'axis',
    formatter: (params: any) => string
): any {
    return {
        trigger,
        renderMode: 'html',
        appendTo: 'body',
        confine: false,
        transitionDuration: 0,
        className: 'agent-web-context-tooltip',
        backgroundColor: theme.tooltipBackground,
        borderColor: theme.tooltipBorder,
        borderWidth: 1,
        padding: [7, 10],
        textStyle: { color: theme.text, fontSize: 11.5, fontFamily: theme.fontFamily },
        extraCssText: 'box-shadow: ' + theme.tooltipShadow + '; border-radius: 9px;',
        formatter
    };
}

export function buildAgentWebContextUsedChartOptions(
    view: AgentWebContextView,
    rows: Array<{ id?: string; name: string; value: number; color: string }>,
    context: AgentWebContextChartOptionsContext = {}
): any {
    const theme = context.theme || resolveAgentWebContextTheme();
    const selectedId = context.selectedId || null;
    const total = rows.reduce((sum, row) => sum + row.value, 0) || 1;
    const windowTokens = view.windowTokens > 0 ? view.windowTokens : 0;
    const max = Math.max(total, windowTokens);
    const threshold = windowTokens > 0 ? windowTokens * 0.85 : 0;
    const series = rows.map((row, index) => {
        const dimmed = !!selectedId && !!row.id && row.id !== selectedId;
        return {
            name: row.name,
            type: 'bar',
            stack: 'context',
            data: [{ value: row.value, categoryId: row.id || row.name, name: row.name }],
            barWidth: 26,
            emphasis: { disabled: true },
            itemStyle: { color: row.color, borderRadius: 2, opacity: dimmed ? 0.24 : 1 },
            ...(index === 0 && threshold > 0 ? {
                markLine: {
                    silent: true,
                    symbol: 'none',
                    lineStyle: { color: theme.warning, type: 'dashed', width: 1, opacity: 0.85 },
                    label: { formatter: '85%', color: theme.warning, fontSize: 9, position: 'insideEndTop' },
                    data: [{ xAxis: threshold }]
                }
            } : {})
        };
    });
    return {
        animation: false,
        grid: { left: 0, right: 0, top: 4, bottom: 4 },
        tooltip: tooltipOption(theme, 'item', (params: any) => {
            const value = Number(params?.value?.value ?? params?.value ?? 0);
            return tooltipHtml(
                String(params?.seriesName || params?.name || ''),
                formatContextTokens(value),
                formatPercent(value / total * 100)
            );
        }),
        xAxis: { type: 'value', max, show: false },
        yAxis: { type: 'category', data: ['context'], show: false },
        series
    };
}

export function buildAgentWebContextBreakdownChartOptions(
    rows: AgentWebContextBreakdownSegment[],
    context: AgentWebContextChartOptionsContext = {}
): any {
    const theme = context.theme || resolveAgentWebContextTheme();
    const selectedId = context.selectedId || null;
    const total = rows.reduce((sum, row) => sum + row.tokens, 0) || 1;
    return {
        animation: false,
        tooltip: tooltipOption(theme, 'item', (params: any) => {
            const value = Number(params?.value || 0);
            const percent = Number(params?.percent || (value / total * 100));
            return tooltipHtml(String(params?.name || ''), formatContextTokens(value), formatPercent(percent));
        }),
        series: [{
            type: 'pie',
            radius: ['58%', '82%'],
            center: ['50%', '50%'],
            avoidLabelOverlap: false,
            selectedMode: false,
            label: { show: false },
            labelLine: { show: false },
            itemStyle: { borderWidth: 0 },
            emphasis: { scale: false, itemStyle: { opacity: 1 } },
            data: rows.map(row => ({
                name: row.label,
                value: row.tokens,
                categoryId: row.id,
                percent: row.percent,
                itemStyle: {
                    color: row.color,
                    opacity: selectedId && row.id !== selectedId ? 0.24 : 1
                }
            }))
        }]
    };
}

export function buildAgentWebContextAddedChartOptions(
    view: AgentWebContextView,
    mode: AgentWebContextAddedMode,
    context: AgentWebContextChartOptionsContext = {}
): any {
    const theme = context.theme || resolveAgentWebContextTheme();
    const selectedId = context.selectedId || null;
    const points = view.history;
    const labels = context.categoryLabels || {};
    const fallbackColor = mode === 'cache' ? theme.success : mode === 'total' ? theme.warning : theme.accent;
    const values = points.map(point => mode === 'total' ? point.total : mode === 'cache' ? (point.cachePct ?? 0) : point.added);
    const data = points.map((point, index) => {
        const primary = point.primaryCategory || '';
        const color = mode === 'added' && primary ? (theme.categoryColors[primary] || fallbackColor) : fallbackColor;
        const dimmed = mode === 'added' && !!selectedId && primary !== selectedId;
        return {
            value: values[index],
            categoryId: primary,
            categoryLabel: primary ? (labels[primary] || primary) : '',
            itemStyle: { color, borderRadius: [2, 2, 0, 0], opacity: dimmed ? 0.24 : 1 }
        };
    });
    return {
        animation: false,
        grid: { left: 2, right: 2, top: 8, bottom: 20 },
        tooltip: tooltipOption(theme, 'axis', (params: any) => {
            const entry = Array.isArray(params) ? params[0] : params;
            const value = Number(entry?.value ?? entry?.value?.value ?? 0);
            const label = String(entry?.axisValue || '');
            const categoryLabel = String(entry?.data?.categoryLabel || '');
            return tooltipHtml(
                label,
                mode === 'cache' ? formatPercent(value) : formatContextTokens(value),
                categoryLabel
            );
        }),
        axisPointer: {
            type: 'shadow',
            shadowStyle: { color: theme.hover, opacity: 0.65 },
            lineStyle: { color: theme.border }
        },
        xAxis: {
            type: 'category',
            data: points.map(point => '#' + point.index),
            axisLine: { lineStyle: { color: theme.border } },
            axisTick: { show: false },
            axisLabel: {
                color: theme.muted,
                fontSize: 10,
                fontFamily: theme.fontFamily,
                interval: points.length > 6 ? Math.floor(points.length / 4) : 0
            }
        },
        yAxis: { type: 'value', show: false, max: mode === 'cache' ? 100 : undefined },
        series: [{
            type: 'bar',
            data,
            barMaxWidth: 10
        }]
    };
}

export function buildAgentWebContextMapChartOptions(
    rows: AgentWebContextMapRow[],
    context: AgentWebContextChartOptionsContext = {}
): any {
    const theme = context.theme || resolveAgentWebContextTheme();
    const selectedId = context.selectedId || null;
    const filtered = rows.filter(row => row.tokens > 0);
    const total = filtered.reduce((sum, row) => sum + row.tokens, 0) || 1;
    const labelColor = theme.name === 'high-contrast' ? '#000000' : '#ffffff';
    const data = filtered.map(row => {
        const dimmed = !!selectedId && row.id !== selectedId;
        return {
            name: row.label,
            value: row.tokens,
            categoryId: row.id,
            itemStyle: {
                color: row.color,
                borderColor: theme.panel,
                borderWidth: 1,
                gapWidth: 1,
                opacity: dimmed ? 0.24 : 1
            },
            label: {
                color: labelColor,
                opacity: dimmed ? 0.55 : 1
            }
        };
    });
    return {
        animation: false,
        tooltip: tooltipOption(theme, 'item', (params: any) => {
            const value = Number(params?.value || 0);
            return tooltipHtml(
                String(params?.name || ''),
                formatContextTokens(value),
                formatPercent(value / total * 100)
            );
        }),
        series: [{
            type: 'treemap',
            roam: false,
            nodeClick: false,
            breadcrumb: { show: false },
            label: {
                show: true,
                color: labelColor,
                fontSize: 10,
                fontFamily: theme.fontFamily,
                overflow: 'truncate',
                formatter: (params: any) => {
                    const value = Number(params?.value || 0);
                    const percent = Math.round(value / total * 100);
                    return percent >= 4 ? (params?.name || '') + '\n' + percent + '%' : (params?.name || '');
                }
            },
            upperLabel: { show: false },
            emphasis: { itemStyle: { opacity: 1 } },
            itemStyle: { borderColor: theme.panel, borderWidth: 1, gapWidth: 1 },
            data
        }]
    };
}
