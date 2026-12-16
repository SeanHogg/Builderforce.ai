/**
 * The world's painted surfaces (the design's `textTexture`, M:1514): a 2D canvas behind a `CanvasTexture`, sRGB and
 * anisotropic, repainted only when its `key` changes and disposed with its mesh. Board cards, the HQ diorama and the kiosk
 * screens all paint through it. The painters themselves are pure functions of a 2D context (`cardTexture.ts`,
 * `../kiosk/screens.ts`), so they are tested with a recording context.
 */

import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { CanvasTexture, SRGBColorSpace } from 'three';

/** The subset of a 2D context the painters use: a real `CanvasRenderingContext2D`, or a test's recorder. */
export type Paint2D = Pick<CanvasRenderingContext2D,
    'fillStyle' | 'strokeStyle' | 'lineWidth' | 'font' | 'textAlign' | 'globalAlpha'
    | 'fillRect' | 'strokeRect' | 'fillText' | 'measureText' | 'save' | 'restore' | 'beginPath' | 'rect' | 'clip' | 'translate' | 'scale'>;

export type Painter = (ctx: Paint2D, width: number, height: number) => void;

export const TEXTURE_ANISOTROPY = 4;

/** `text` cut to fit `max` pixels at the context's current font, with an ellipsis when cut. */
export function fitText(ctx: Pick<Paint2D, 'measureText'>, text: string, max: number): string {
    if (ctx.measureText(text).width <= max) return text;
    let end = text.length;
    while (end > 0 && ctx.measureText(text.slice(0, end) + '…').width > max) end -= 1;
    return end > 0 ? text.slice(0, end) + '…' : '';
}

/**
 * A texture `width` × `height` painted by `paint`, repainted when `key` changes. Null where there is no document (a server
 * render) or the canvas has no 2D context; a paint that throws is reported and leaves the last good frame.
 */
export function useCanvasTexture(width: number, height: number, paint: Painter, key: string): CanvasTexture | null {
    const texture = useMemo(() => {
        if (typeof document === 'undefined') return null;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const tex = new CanvasTexture(canvas);
        tex.colorSpace = SRGBColorSpace;
        tex.anisotropy = TEXTURE_ANISOTROPY;
        return tex;
    }, [width, height]);
    // The stage draws on demand: a repaint asks for a frame, or the old picture stays until something else draws.
    const invalidate = useThree((state) => state.invalidate);
    useEffect(() => () => texture?.dispose(), [texture]);
    useEffect(() => {
        const canvas = texture?.image as HTMLCanvasElement | undefined;
        const ctx = canvas?.getContext?.('2d');
        if (!texture || !ctx) return;
        try {
            paint(ctx, width, height);
            texture.needsUpdate = true;
            invalidate();
        } catch (error) {
            console.error('[agent-world] painting a world texture failed', error);
        }
        // `paint` is a fresh closure each render; `key` is what says the picture changed.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [texture, key]);
    return texture;
}
