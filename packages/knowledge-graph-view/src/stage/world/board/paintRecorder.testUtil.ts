/** A 2D context that records what a painter does (every fill with the colour it used), for the world's texture painters' tests. */

import type { Paint2D } from './canvasTexture';

export interface PaintCall {
    op: 'fillRect' | 'strokeRect' | 'fillText';
    style: string;
    alpha: number;
    text?: string;
    rect?: readonly [number, number, number, number];
}

export interface PaintRecorder extends Paint2D {
    calls: PaintCall[];
    texts(): string[];
}

/** Each character measures 10 px, so `fitText` cuts predictably. */
export function paintRecorder(): PaintRecorder {
    const calls: PaintCall[] = [];
    const stack: number[] = [];
    const ctx = {
        calls,
        fillStyle: '' as string | CanvasGradient | CanvasPattern,
        strokeStyle: '' as string | CanvasGradient | CanvasPattern,
        lineWidth: 1,
        font: '',
        textAlign: 'left' as CanvasTextAlign,
        globalAlpha: 1,
        fillRect(x: number, y: number, w: number, h: number) { calls.push({ op: 'fillRect', style: String(ctx.fillStyle), alpha: ctx.globalAlpha, rect: [x, y, w, h] }); },
        strokeRect(x: number, y: number, w: number, h: number) { calls.push({ op: 'strokeRect', style: String(ctx.strokeStyle), alpha: ctx.globalAlpha, rect: [x, y, w, h] }); },
        fillText(text: string) { calls.push({ op: 'fillText', style: String(ctx.fillStyle), alpha: ctx.globalAlpha, text }); },
        measureText(text: string) { return { width: text.length * 10 } as TextMetrics; },
        save() { stack.push(ctx.globalAlpha); },
        restore() { ctx.globalAlpha = stack.pop() ?? 1; },
        beginPath() {},
        rect() {},
        clip() {},
        translate() {},
        scale() {},
        texts() { return calls.filter((call) => call.op === 'fillText').map((call) => call.text!); },
    };
    return ctx as unknown as PaintRecorder;
}
