/**
 * One card lying flat on the board (M:1567-1574), painted with its band, title and lines (`drawCard`), repainted only when
 * its words or its tones change. A pure visual: the layer (`BoardLayer`) derives its slot, words and tones and wraps it in
 * the card's interaction tag; it reads no context. The cards share one plane geometry (`CARD_PLANE`); each owns its
 * texture and material, disposed with it.
 */

import { useEffect, useMemo } from 'react';
import type { BufferGeometry } from 'three';
import { worldMaterial } from '../worldMaterial';
import type { Shape } from '../worldShapes';
import { BOARD, type Slot } from './boardLayout';
import { useCanvasTexture } from './canvasTexture';
import { drawCard, type CardTones } from './cardTexture';
import { cardFaceSize, type CardSize } from './cardFace';

const CARD_SURFACE = { roughness: 0.9 } as const;

/** The one plane every card of the board lies on (the layer asks `useShapeGeometry` for it once, disposed with the board). */
export const CARD_PLANE: Shape = ['plane', BOARD.cardWidth, BOARD.cardDepth];

export interface BoardCardProps {
    slot: Slot;
    size: CardSize;
    /** The share of full sharpness the face is painted at (`cardSharpness`). */
    sharpness: number;
    title: string;
    lines: readonly string[];
    tones: CardTones;
    /** The board's shared card plane (`CARD_PLANE`). */
    plane: BufferGeometry;
}

export function BoardCard({ slot, size, sharpness, title, lines, tones, plane }: BoardCardProps) {
    const key = [title, lines.join('\n'), Object.values(tones).join('|')].join('¦');
    const face = cardFaceSize(size);
    const texture = useCanvasTexture(Math.round(face.width * sharpness), Math.round(face.height * sharpness), (ctx) => {
        ctx.save();
        ctx.scale(sharpness, sharpness);
        drawCard(ctx, face.width, face.height, { title, lines }, tones);
        ctx.restore();
    }, key);
    const material = useMemo(() => worldMaterial(undefined, { ...CARD_SURFACE, map: texture }), [texture]);
    useEffect(() => () => material.dispose(), [material]);
    return <mesh geometry={plane} material={material} position={[slot.x, BOARD.cardY, slot.z]} rotation-x={-Math.PI / 2}
        scale={[size.width / BOARD.cardWidth, size.depth / BOARD.cardDepth, 1]} receiveShadow />;
}
