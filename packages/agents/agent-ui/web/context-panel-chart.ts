import { AfterViewInit, Attribute, Component, ElementRef, EventEmitter, OnDestroy, ViewChild, unwrapReactive } from '@tsdi/components';
import { init, use } from 'echarts/core';
import { BarChart, PieChart, TreemapChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';

use([BarChart, PieChart, TreemapChart, GridComponent, TooltipComponent, SVGRenderer]);

interface ContextChartRuntime {
    options: any;
    chart: any;
    ready: boolean;
    pending: boolean;
    destroyed: boolean;
    observer?: ResizeObserver;
    lastWidth: number;
    lastHeight: number;
}

const RUNTIMES = new WeakMap<object, ContextChartRuntime>();

function chartRuntime(instance: object): ContextChartRuntime {
    const raw = unwrapReactive(instance) as object;
    let runtime = RUNTIMES.get(raw);
    if (!runtime) {
        runtime = { options: null, chart: null, ready: false, pending: false, destroyed: false, lastWidth: 0, lastHeight: 0 };
        RUNTIMES.set(raw, runtime);
    }
    return runtime;
}

/**
 * ECharts wrapper for the Context workbench view.
 *
 * Options are computed by the parent from reactive console state; the setter
 * coalesces updates in a microtask and renders through the SVG renderer so the
 * chart stays testable in JSDOM and shipping without canvas fallbacks.
 */
@Component({
    selector: 'agent-web-context-chart',
    template: `<div class="agent-web-context-chart" role="img" [attr.aria-label]="ariaLabel" #surface></div>`
})
export class AgentWebContextChartComponent implements AfterViewInit, OnDestroy {
    @Attribute() ariaLabel = '';
    @Attribute() selectAction = new EventEmitter<string>();
    @ViewChild('surface', ElementRef) private surface?: ElementRef;

    @Attribute()
    set options(value: any) {
        chartRuntime(this).options = unwrapReactive(value);
        this.scheduleRender();
    }
    get options(): any {
        return chartRuntime(this).options;
    }

    onAfterViewInit(): void {
        const runtime = chartRuntime(this);
        runtime.ready = true;
        this.mount();
    }

    onDestroy(): void {
        const runtime = chartRuntime(this);
        runtime.destroyed = true;
        runtime.pending = false;
        try {
            runtime.observer?.disconnect();
        } catch {
            // The host document may already be tearing down.
        }
        runtime.observer = undefined;
        try {
            runtime.chart?.dispose?.();
        } catch {
            // The host document may already be tearing down.
        }
        runtime.chart = null;
        runtime.ready = false;
        RUNTIMES.delete(unwrapReactive(this) as object);
    }

    protected rawSurfaceElement(): HTMLElement | undefined {
        const ref = unwrapReactive(this.surface) as { nativeElement?: HTMLElement } | undefined;
        const element = ref?.nativeElement;
        return element ? unwrapReactive(element) as HTMLElement : undefined;
    }

    protected mount(): void {
        const runtime = chartRuntime(this);
        if (runtime.chart || !runtime.ready || runtime.destroyed) {
            return;
        }
        const element = this.rawSurfaceElement();
        if (!element) {
            return;
        }
        const size = this.fallbackSize(element);
        try {
            runtime.chart = init(element, undefined, { renderer: 'svg', width: size.width, height: size.height });
        } catch {
            runtime.chart = null;
            return;
        }
        runtime.chart.on?.('click', (params: any) => {
            const categoryId = params?.data?.categoryId ?? params?.data?.id ?? '';
            if (categoryId && typeof categoryId === 'string') {
                this.selectAction.emit(categoryId);
            }
        });
        runtime.lastWidth = size.width;
        runtime.lastHeight = size.height;
        this.observeResize(element);
        this.render();
    }

    protected observeResize(element: HTMLElement): void {
        const runtime = chartRuntime(this);
        const Observer = (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
        if (!Observer || runtime.observer) {
            return;
        }
        const observer = new Observer(() => this.resize());
        runtime.observer = observer;
        observer.observe(element);
    }

    protected fallbackSize(element: HTMLElement): { width: number; height: number } {
        const width = Math.max(0, Math.round(element.clientWidth || element.getBoundingClientRect?.().width || 0)) || 640;
        const height = Math.max(0, Math.round(element.clientHeight || element.getBoundingClientRect?.().height || 0)) || 150;
        return { width, height };
    }

    protected resize(): void {
        const runtime = chartRuntime(this);
        if (!runtime.chart || runtime.destroyed) {
            return;
        }
        const element = this.rawSurfaceElement();
        if (!element) {
            return;
        }
        const width = Math.round(element.clientWidth || 0);
        const height = Math.round(element.clientHeight || 0);
        if (!width || !height || (width === runtime.lastWidth && height === runtime.lastHeight)) {
            return;
        }
        runtime.lastWidth = width;
        runtime.lastHeight = height;
        try {
            runtime.chart.resize?.({ width, height });
        } catch {
            // A disposed host ignores late resize callbacks.
        }
    }

    protected scheduleRender(): void {
        const runtime = chartRuntime(this);
        if (!runtime.ready || runtime.pending || runtime.destroyed) {
            return;
        }
        runtime.pending = true;
        void Promise.resolve().then(() => {
            const current = chartRuntime(this);
            current.pending = false;
            if (!current.destroyed && current.ready) {
                this.render();
            }
        });
    }

    protected render(): void {
        const runtime = chartRuntime(this);
        if (!runtime.chart || !runtime.options || runtime.destroyed) {
            return;
        }
        try {
            runtime.chart.setOption(runtime.options, { notMerge: true });
        } catch {
            // Invalid or empty series should never break the workbench panel.
        }
    }
}
