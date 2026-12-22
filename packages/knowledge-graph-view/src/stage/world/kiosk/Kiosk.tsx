/**
 * One kiosk in front of the HQ (M:1580-1591): a lit body on a post and a live screen on both faces so it reads from either
 * side (unlit, `toneMapped: false`, as the design's). A pure visual over narrow props: its spot, what its screen paints
 * (`ScreenInput`), the screen tones, motion, and the parts every kiosk shares (`useKioskParts`: the world's unit box, one
 * screen plane, the body and post materials). It reads no context; the layer tags it and the signs layer names it.
 * Each kiosk owns only its screen texture and material, disposed with it.
 */

import { useEffect, useMemo, useState } from 'react';
import { MeshBasicMaterial, type BufferGeometry, type MeshStandardMaterial } from 'three';
import type { KioskTones } from '../landmarks/landmarkTones';
import { SHADOWED, useWorldMaterial } from '../worldMaterial';
import { useIdleLoop } from '../idleLoop';
import { UNIT_BOX, useShapeGeometry, type Shape } from '../worldShapes';
import { useCanvasTexture } from '../board/canvasTexture';
import { KIOSK, type KioskSlot } from './kioskLayout';
import { SCREEN_PAINTERS, SCREEN_TEXTURE, screenKey, type ScreenInput, type ScreenTones } from './screens';

const SCREEN_PLANE: Shape = ['plane', KIOSK.screenWidth, KIOSK.screenHeight];

/** The parts every kiosk of a layer draws with. */
export interface KioskParts {
    /** The world's unit box (`UNIT_BOX`), scaled to the body and the post. */
    box: BufferGeometry;
    screen: BufferGeometry;
    body: MeshStandardMaterial;
    post: MeshStandardMaterial;
}

/**
 * The kiosks' shared parts, disposed with the component that asks for them. The body and post colours are the layer's
 * (`kioskTones`: the design's `kiosk` role, the building envelope, on its grey post).
 */
export function useKioskParts(tones: KioskTones): KioskParts {
    const box = useShapeGeometry(UNIT_BOX);
    const screen = useShapeGeometry(SCREEN_PLANE);
    const body = useWorldMaterial(tones.body);
    const post = useWorldMaterial(tones.post);
    return useMemo(() => ({ box, screen, body, post }), [box, screen, body, post]);
}

/** The cursor is lit in the first half of each half second. */
export function blinkLit(now: number): boolean {
    return Math.floor(now * 2) % 2 === 0;
}

/** The terminal cursor blinks twice a second while an agent runs something (M:3624-3625); still under reduced motion. */
function useBlink(on: boolean, reducedMotion: boolean): boolean {
    const [lit, setLit] = useState(true);
    // The stage draws on demand: the blink asks for its own frames (the decorative idle loop) while it runs.
    useIdleLoop(on && !reducedMotion ? (now) => { const next = blinkLit(now); if (next !== lit) setLit(next); } : null);
    return on && (reducedMotion || lit);
}

export interface KioskProps {
    slot: KioskSlot;
    screen: ScreenInput;
    tones: ScreenTones;
    reducedMotion: boolean;
    parts: KioskParts;
}

export function Kiosk({ slot, screen, tones, reducedMotion, parts }: KioskProps) {
    // Only a screen that lists commands (the Terminal's feed) has a cursor.
    const cursor = useBlink(screen.lines.length > 0, reducedMotion);
    const texture = useCanvasTexture(SCREEN_TEXTURE.width, SCREEN_TEXTURE.height,
        (ctx, w, h) => SCREEN_PAINTERS[screen.kind](ctx, w, h, screen, cursor, tones), screenKey(screen, cursor, tones));
    const face = useMemo(() => new MeshBasicMaterial({ map: texture, toneMapped: false }), [texture]);
    useEffect(() => () => face.dispose(), [face]);
    return <group position={[slot.x, 0, slot.z]} rotation-y={slot.yaw}>
        <mesh geometry={parts.box} material={parts.body} position-y={KIOSK.bodyY} scale={[KIOSK.width, KIOSK.height, KIOSK.depth]} {...SHADOWED} />
        <mesh geometry={parts.box} material={parts.post} position-y={KIOSK.postHeight / 2} scale={[KIOSK.post, KIOSK.postHeight, KIOSK.post]} {...SHADOWED} />
        {[1, -1].map((side) => <mesh key={side} geometry={parts.screen} material={face}
            position={[0, KIOSK.bodyY, (KIOSK.depth / 2 + 0.01) * side]} rotation-y={side < 0 ? Math.PI : 0} />)}
    </group>;
}
