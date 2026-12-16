/**
 * The board behind the HQ (M:1566-1574): a low pad, and on it every card lying flat, painted with its band, title and lines,
 * repainted only when its words or the theme change. The cards share one plane geometry; each owns its texture and
 * material, disposed with it. Each card's group carries its interaction tag, so its badge and action bar open it.
 */

import { useEffect, useMemo } from 'react';
import { Html } from '@react-three/drei';
import { PlaneGeometry } from 'three';
import type { ThemeColors, WorldColors } from '../../../scene/themeTokens';
import type { AgentWorldCopy, AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { useWorldMaterial, worldMaterial } from '../worldMaterial';
import { BOARD, BOARD_CAPTION_Z, boardPad, cardSlots, placeHandle, sharedPlaceHandle, type Slot } from '../hq/hqLayout';
import { useCanvasTexture } from './canvasTexture';
import { CARD_TEXTURE, cardBand, cardLines, cardTones, drawCard, type CardTones } from './cardTexture';

const CARD_SURFACE = { roughness: 0.9 } as const;
const PAD_HEIGHT = 0.06;

export interface BoardCardsProps {
    rows: readonly AgentWorldRow[];
    colors: ThemeColors;
    world: WorldColors | null;
    copy: AgentWorldCopy;
    /** The pad's own tag (the board's Board / Ideas places, `sharedPlaceHandle`). Present ⇒ the pad is drawn even with no card. */
    tag?: ReturnType<typeof sharedPlaceHandle>;
}

function Card({ row, slot, plane, tones }: { row: AgentWorldRow; slot: Slot; plane: PlaneGeometry; tones: CardTones }) {
    const lines = cardLines(row.detail);
    const key = [row.title, lines.join('\n'), Object.values(tones).join('|')].join('¦');
    const texture = useCanvasTexture(CARD_TEXTURE.width, CARD_TEXTURE.height, (ctx, w, h) => drawCard(ctx, w, h, { title: row.title, lines }, tones), key);
    const material = useMemo(() => worldMaterial(undefined, { ...CARD_SURFACE, map: texture }), [texture]);
    useEffect(() => () => material.dispose(), [material]);
    return <group position={[slot.x, BOARD.cardY, slot.z]} userData={placeHandle(row)}>
        <mesh geometry={plane} material={material} rotation-x={-Math.PI / 2} receiveShadow />
    </group>;
}

export function BoardCards({ rows, colors, world, copy, tag }: BoardCardsProps) {
    const plane = useMemo(() => new PlaneGeometry(BOARD.cardWidth, BOARD.cardDepth), []);
    useEffect(() => () => plane.dispose(), [plane]);
    const padMaterial = useWorldMaterial(colors.plaza);
    const slots = useMemo(() => cardSlots(rows.length), [rows.length]);
    const pad = boardPad(tag ? Math.max(rows.length, 1) : rows.length);
    if (!pad) return null;
    return <group>
        {/* The pad takes the sun's shadow; a 6 cm slab casts none worth drawing. Its group carries the board's own tag. */}
        <group userData={tag}>
            <mesh material={padMaterial} position={[pad.x, PAD_HEIGHT / 2, pad.z]} receiveShadow>
                <boxGeometry args={[pad.width, PAD_HEIGHT, pad.depth]} />
            </mesh>
        </group>
        {rows.map((row, i) => <Card key={row.id} row={row} slot={slots[i]!} plane={plane}
            tones={cardTones(colors, world ? cardBand(i, world) : colors.accent)} />)}
        <Html center position={[0, 0.2, BOARD_CAPTION_Z]} zIndexRange={[4, 1]}><span className="aw-site-label">{copy.board}</span></Html>
    </group>;
}

