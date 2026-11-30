export interface WaapiAnimation {
    readonly playState?: string;
    readonly finished?: Promise<unknown>;
    cancel?(): void;
    finish?(): void;
    pause?(): void;
    play?(): void;
}

export interface WaapiElement {
    animate?(keyframes: any, options: any): WaapiAnimation;
}

export interface WaapiOptions {
    duration: number;
    easing?: string;
    delay?: number;
    iterations?: number;
    fill?: 'none' | 'forwards' | 'backwards' | 'both';
}

/** DOM WAAPI adapter; returns undefined in terminal/SSR hosts without `Element.animate`. */
export function animateWithWaapi(
    element: WaapiElement | null | undefined,
    keyframes: any,
    options: WaapiOptions
): WaapiAnimation | undefined {
    if (typeof element?.animate !== 'function') {
        return undefined;
    }
    try {
        return element.animate(keyframes, {
            duration: Math.max(0, Number(options?.duration) || 0),
            easing: options?.easing || 'linear',
            delay: Math.max(0, Number(options?.delay) || 0),
            iterations: options?.iterations ?? 1,
            fill: options?.fill || 'none'
        });
    } catch {
        return undefined;
    }
}

export function cancelWaapi(animation: WaapiAnimation | null | undefined): void {
    animation?.cancel?.();
}
