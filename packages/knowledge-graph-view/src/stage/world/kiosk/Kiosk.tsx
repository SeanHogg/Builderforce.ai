/**
 * The kiosks in front of the HQ (M:1580-1591): a lit body on a post, a live screen on both faces so it reads from either side
 * (unlit, `toneMapped: false`, as the design's), and the place's name as a button above it. One box geometry and one screen
 * plane serve every kiosk; each kiosk owns only its screen texture and material, disposed with it. Its group carries its
 * interaction tag (the badge and action bar open it); the name above it is the design's caption.
 */

import { useEffect, useMemo, useState } from 'react';
import { Html } from '@react-three/drei';
import { BoxGeometry, MeshBasicMaterial, PlaneGeometry, type Texture } from 'three';
import type { LayerAgent } from '@builderforce/agent-world/stage';
import type { ThemeColors } from '../../../scene/themeTokens';
import type { AgentWorldCopy, AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { SHADOWED, useWorldMaterial } from '../worldMaterial';
import { useIdleLoop } from '../landmarks/idleLoop';
import { useCanvasTexture } from '../board/canvasTexture';
import { KIOSK, kioskSlots, placeHandle, screenKind, type KioskSlot } from '../hq/hqLayout';
import { placeActions, type PlaceRun, type WorkspaceSiteValue } from '../hq/siteContext';
import { SCREEN_TEXTURE, drawApp, drawDoor, drawInsights, drawTerminal, insightBars, screenTones, terminalLines, type ScreenTones } from './screens';

export interface KiosksProps {
    rows: readonly AgentWorldRow[];
    colors: ThemeColors;
    agents: readonly LayerAgent[];
    run: Readonly<Record<string, PlaceRun>> | undefined;
    copy: AgentWorldCopy;
    reducedMotion: boolean;
    /** The site's place-action port: the object's Run / Publish chips run through it (`placeActions`). */
    placeAction?: WorkspaceSiteValue['placeAction'];
}

interface Shared {
    box: BoxGeometry;
    screen: PlaneGeometry;
    body: ReturnType<typeof useWorldMaterial>;
    post: ReturnType<typeof useWorldMaterial>;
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

function useScreen(row: AgentWorldRow, props: KiosksProps, tones: ScreenTones): Texture | null {
    const kind = screenKind(row);
    const run = props.run?.[row.id];
    const lines = kind === 'terminal' ? terminalLines(props.agents) : [];
    const cursor = useBlink(kind === 'terminal' && lines.length > 0, props.reducedMotion);
    const bars = kind === 'insights' ? insightBars(props.agents) : [];
    const words = { running: props.copy.signRunning, starting: props.copy.startingVeil, stopped: props.copy.notRunning };
    const key = [kind, row.title, row.detail ?? '', run ?? '', lines.join('\n'), String(cursor), bars.join(','), Object.values(tones).join('|'), Object.values(words).join('|')].join('¦');
    return useCanvasTexture(SCREEN_TEXTURE.width, SCREEN_TEXTURE.height, (ctx, w, h) => {
        if (kind === 'app') drawApp(ctx, w, h, { title: row.title, ...(row.detail ? { detail: row.detail } : {}), run, words }, tones);
        else if (kind === 'insights') drawInsights(ctx, w, h, row.title, bars, tones);
        else if (kind === 'terminal') drawTerminal(ctx, w, h, lines, cursor, tones);
        else drawDoor(ctx, w, h, row.title, row.detail, tones);
    }, key);
}

function Kiosk({ row, slot, shared, tones, props }: { row: AgentWorldRow; slot: KioskSlot; shared: Shared; tones: ScreenTones; props: KiosksProps }) {
    const texture = useScreen(row, props, tones);
    const screen = useMemo(() => new MeshBasicMaterial({ map: texture, toneMapped: false }), [texture]);
    useEffect(() => () => screen.dispose(), [screen]);
    return <group position={[slot.x, 0, slot.z]} rotation-y={slot.yaw} userData={placeHandle(row, screenKind(row) === 'app' ? props.run?.[row.id] === 'running' : undefined, { actions: placeActions(props, row.id) })}>
        <mesh geometry={shared.box} material={shared.body} position-y={KIOSK.bodyY} scale={[KIOSK.width, KIOSK.height, KIOSK.depth]} {...SHADOWED} />
        <mesh geometry={shared.box} material={shared.post} position-y={KIOSK.postHeight / 2} scale={[KIOSK.post, KIOSK.postHeight, KIOSK.post]} {...SHADOWED} />
        {[1, -1].map((side) => <mesh key={side} geometry={shared.screen} material={screen}
            position={[0, KIOSK.bodyY, (KIOSK.depth / 2 + 0.01) * side]} rotation-y={side < 0 ? Math.PI : 0} />)}
        <Html center position={[0, KIOSK.captionY, 0]} zIndexRange={[4, 1]}>
            <span className="aw-site-label">{row.title}</span>
        </Html>
    </group>;
}

export function Kiosks(props: KiosksProps) {
    const { rows, colors } = props;
    const box = useMemo(() => new BoxGeometry(1, 1, 1), []);
    const screen = useMemo(() => new PlaneGeometry(KIOSK.screenWidth, KIOSK.screenHeight), []);
    useEffect(() => () => { box.dispose(); screen.dispose(); }, [box, screen]);
    const body = useWorldMaterial(colors.worldWall);
    const post = useWorldMaterial(colors.towerSide);
    const tones = useMemo(() => screenTones(colors), [colors]);
    const slots = useMemo(() => kioskSlots(rows.length), [rows.length]);
    const shared: Shared = { box, screen, body, post };
    return <>{rows.map((row, i) => <Kiosk key={row.id} row={row} slot={slots[i]!} shared={shared} tones={tones} props={props} />)}</>;
}
