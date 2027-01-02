/**
 * One kiosk in front of the HQ (M:1580-1591): its finished body (`kioskSolids.ts`) and a live screen on both faces so it reads from
 * either side (unlit, `toneMapped: false`, as the design's), its lights brighter while an agent is there. A pure visual over narrow
 * props: its spot, what its screen paints (`ScreenInput`), the screen tones, motion, and the parts every kiosk shares
 * (`useKioskParts`). It reads no context; the layer tags it and the signs layer names it. Three draws: the body, the lights and the
 * screens. Each kiosk owns only its screen texture and material, disposed with it.
 */

import { useEffect, useMemo, useState } from 'react';
import { MeshBasicMaterial, type BufferGeometry, type MeshStandardMaterial } from 'three';
import { SHADOWED, useWorldMaterial } from '../worldMaterial';
import { useIdleLoop } from '../idleLoop';
import { UNIT_BOX, useShapeGeometry } from '../worldShapes';
import { useCanvasTexture } from '../board/canvasTexture';
import type { Triple } from '../landmarks/landmarkSites';
import { VERTEX_COLOURS, useMerged } from '../solids/MergedSolids';
import { KIOSK, type KioskSlot } from './kioskLayout';
import { KIOSK_BODY, KIOSK_GLOW, KIOSK_LIGHTS, type KioskTone } from './kioskSolids';
import { SCREEN_PAINTERS, SCREEN_TEXTURE, screenKey, type ScreenInput, type ScreenTones } from './screens';

/** Both screens are the two faces of one box that stands just proud of the body, inside the frames. */
const SCREENS: Triple = [KIOSK.screenWidth, KIOSK.screenHeight, KIOSK.depth + 0.02];

/** The parts every kiosk of a layer draws with. */
export interface KioskParts {
    body: BufferGeometry;
    lights: BufferGeometry;
    screens: BufferGeometry;
    surface: MeshStandardMaterial;
    /** The lights at rest, and while an agent is at the kiosk. */
    idle: MeshStandardMaterial;
    busy: MeshStandardMaterial;
}

/** The kiosks' shared parts, disposed with the component that asks for them. Keep `tones` between renders. */
export function useKioskParts(tones: Readonly<Record<KioskTone, string>>): KioskParts {
    const body = useMerged({ solids: KIOSK_BODY, tones }), lights = useMerged({ solids: KIOSK_LIGHTS, tones });
    const screens = useShapeGeometry(UNIT_BOX);
    const surface = useWorldMaterial(undefined, VERTEX_COLOURS);
    const idle = useWorldMaterial(tones.light, { emissive: tones.light, emissiveIntensity: KIOSK_GLOW.idle });
    const busy = useWorldMaterial(tones.light, { emissive: tones.light, emissiveIntensity: KIOSK_GLOW.busy });
    return useMemo(() => ({ body, lights, screens, surface, idle, busy }), [body, lights, screens, surface, idle, busy]);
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
    /** An agent is at this kiosk. */
    busy: boolean;
}

export function Kiosk({ slot, screen, tones, reducedMotion, parts, busy }: KioskProps) {
    // Only a screen that lists commands (the Terminal's feed) has a cursor.
    const cursor = useBlink(screen.lines.length > 0, reducedMotion);
    const texture = useCanvasTexture(SCREEN_TEXTURE.width, SCREEN_TEXTURE.height,
        (ctx, w, h) => SCREEN_PAINTERS[screen.kind](ctx, w, h, screen, cursor, tones), screenKey(screen, cursor, tones));
    const face = useMemo(() => new MeshBasicMaterial({ map: texture, toneMapped: false }), [texture]);
    useEffect(() => () => face.dispose(), [face]);
    return <group position={[slot.x, 0, slot.z]} rotation-y={slot.yaw}>
        <mesh geometry={parts.body} material={parts.surface} {...SHADOWED} />
        <mesh geometry={parts.lights} material={busy ? parts.busy : parts.idle} />
        <mesh geometry={parts.screens} material={face} position-y={KIOSK.bodyY} scale={SCREENS} />
    </group>;
}
