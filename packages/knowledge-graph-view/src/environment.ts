/**
 * What the host can draw: WebGL, motion preference, and the container's size. The 2D graph
 * is the default view everywhere; the 3D chunk loads only when WebGL exists (PRD 38 §5.6).
 * Reduced motion does not hide 3D, it only turns off the camera fly.
 */

import { useEffect, useState, type RefObject } from 'react';

/** The names of the drawers that have no graphics card behind them: the processor paints every pixel. */
const SOFTWARE_DRAWER = /swiftshader|llvmpipe|softpipe|software|basic render/i;
let software = false;

function drawerName(context: WebGL2RenderingContext): string {
    const own = context.getExtension?.('WEBGL_debug_renderer_info');
    return String(context.getParameter?.(own ? own.UNMASKED_RENDERER_WEBGL : context.RENDERER) ?? '');
}

/**
 * Whether 3D is drawn without a graphics card here, as `hasWebGL` last found it (it is asked before any stage is made; false until
 * then). Every frame then takes the page's own time, so the World takes its weak-device path: see `prefersReducedMotion` and `devicePower`.
 */
export const drawsInSoftware = (): boolean => software;

export function hasWebGL(): boolean {
    if (typeof document === 'undefined') return false;
    try {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
        if (!context) return false;
        software = SOFTWARE_DRAWER.test(drawerName(context));
        // A context that cannot hand out extensions (a stub, a partial implementation) is still a drawing context.
        context.getExtension?.('WEBGL_lose_context')?.loseContext();
        return true;
    } catch {
        return false;
    }
}

/** The person asked for less motion, or every frame of it would keep the page busy (`drawsInSoftware`): then a still World draws nothing. */
export function prefersReducedMotion(): boolean {
    return software || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export interface RenderEnvironment {
    webgl: boolean;
    reducedMotion: boolean;
    /** False until the after-mount read: `webgl: false` before it means "not known yet", not "missing". */
    checked?: boolean;
}

/** What the host can draw, read once after mount (never during SSR). Reduced motion only stills the camera; it never hides 3D. */
export function useRenderEnvironment(): RenderEnvironment {
    const [env, setEnv] = useState<RenderEnvironment>({ webgl: false, reducedMotion: false });
    useEffect(() => { setEnv({ webgl: hasWebGL(), reducedMotion: prefersReducedMotion(), checked: true }); }, []);
    return env;
}

export interface ContainerSize {
    width: number;
    height: number;
}

/** The element's size, tracked with a ResizeObserver; 0×0 before it measures. */
export function useContainerSize(ref: RefObject<HTMLElement | null>): ContainerSize {
    const [size, setSize] = useState<ContainerSize>({ width: 0, height: 0 });
    useEffect(() => {
        const el = ref.current;
        if (!el) return undefined;
        const set = (width: number, height: number) => setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
        const rect = el.getBoundingClientRect();
        set(rect.width, rect.height);
        if (typeof ResizeObserver === 'undefined') return undefined;
        const observer = new ResizeObserver((entries) => {
            const box = entries[0]?.contentRect;
            if (box) set(box.width, box.height);
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, [ref]);
    return size;
}

/** The element's width, tracked with a ResizeObserver; 0 before it measures. */
export function useContainerWidth(ref: RefObject<HTMLElement | null>): number {
    return useContainerSize(ref).width;
}
