/**
 * The world's signs layer (WP-F, registered in `worldLayers.ts`): DOM cards projected every frame onto the stage.
 *
 * - The site sign's gate anchor (`aw-sign-anchor`): published through `WorldGraph.publishSiteSign`, so the shell portals its
 *   ONE `SiteSign` into it; null on unmount puts the sign back in the stage's corner. Far away it is one line (`data-far`).
 * - Each place's `PlacePlate` (its rows' buttons) pinned at its label anchor (`PlaceAnchor.label`): every landmark, the HQ
 *   room, the board's pad and each kiosk (`usePlaceAnchors`), hidden while its object is off the stage (`pinOnStage`).
 *   The site sign stands on the city gate's. On a phone the towns are named first, and any other name without room hides.
 * - Each website lot's `LotSign`, kept on the stage and off the other signs (`keepOnStage`); on a phone only when close,
 *   its files / agents line only when closer (`data-near`). Its folders' storey labels when close.
 * - A running lot's `RunningBadge` where its sign is too far to read.
 *
 * The layer lives inside the canvas (it reads the canvas's contexts there) and draws through drei's `Html`, filling the
 * canvas with a click-through layer; `SignsOverlay` is the plain DOM part.
 */

import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Html } from '@react-three/drei';
import type { LayerAgent } from '@builderforce/agent-world/stage';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../hq/siteContext';
import { WorldGraphContext } from '../../../viewSpec/worldGraph';
import { WorldActivityContext } from '../../../viewSpec/worldActivity';
import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';
import type { AgentWorldCopy, AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { WorldLayerProps } from '../worldLayers';
import { cameraDistance, DRAWER_STRIP_PX, keepOnStage, PHONE_STAGE_PX, pinOnStage, ZOOM_BANDS, type KeepOptions, type PlacedSign } from './keepOnStage';
import { ChromeRectCache, measureChrome } from '../../agents/chromeRects';
import { worldPointedOf } from '../../interaction/worldPointed';
import { setPlateHeights } from './plateHeights';
import { setPlacedSigns } from './placedSigns';
import { agentsOnLot, lotAnchors, lotFiles, type LotState, type WorldPoint } from './lotAnchors';
import { gateAnchor } from '../landmarks';
import { placeAnchors, useBusyPlaceIds, usePlaceAnchors, type PlaceAnchor } from '../placeAnchors';
import { PlacePlate } from './PlacePlate';
import { LotSign, StoreyLabel } from './LotSign';
import { RunningBadge } from './RunningBadge';
import { applySignWrites, signElements, SignSizes, type SignElements, type SignWrite } from './signFrame';
import { sizeWatch } from '../../sizeWatch';
import '../worldOverlays.css';

export interface SignsOverlayProps {
    bus: StageBus;
    places: readonly AgentWorldRow[];
    /** Every place object's anchor (`usePlaceAnchors`): one plate each. Absent ⇒ the places' anchors (`placeAnchors`). */
    anchors?: readonly PlaceAnchor[];
    /** The anchors an agent on the stage is at (`useBusyPlaceIds`, the ONE busy source); absent ⇒ none. */
    busy?: ReadonlySet<string>;
    /** The lots' run map and folder trees; absent ⇒ every lot is stopped, its files unknown. */
    lots?: LotState;
    copy: AgentWorldCopy;
    agents: readonly LayerAgent[];
    openPlace?: (id: string) => void;
    /** Opens and runs a lot (the site's `placeAction`); absent ⇒ Expand and run only opens it. */
    runPlace?: (id: string) => void;
    /** The place the object panel shows now, and how to bring that panel forward. */
    openId?: string;
    focusPanel?: () => void;
    publishSiteSign?: (anchor: HTMLElement | null) => void;
}

const pointOf = ([x, y, z]: readonly [number, number, number]): WorldPoint => ({ x, y, z });
/** The site sign's spot: the city gate's plate anchor, or (no gate place) where the gate stands in the design. */
const gatePoint = (anchors: readonly PlaceAnchor[]): WorldPoint => pointOf(gateAnchor(anchors).label);
/** Every sign keeps clear of the World drawer's collapsed strip over the stage's left edge (`DRAWER_STRIP_PX`). */
const CLEAR_DRAWER: KeepOptions = { left: DRAWER_STRIP_PX };
const NOT_BUSY: ReadonlySet<string> = new Set();

/** On a phone there is no room for every name: the towns' are placed first, so they are the ones that show. */
const townsFirst = (anchors: readonly PlaceAnchor[]): PlaceAnchor[] =>
    [...anchors.filter(({ group }) => group === 'town'), ...anchors.filter(({ group }) => group !== 'town')];

/** The pointer or the keyboard is on the place, or on its sign once that shows: a far place is named for as long as it is. */
const askedFor = (place: PlaceAnchor, plate: HTMLElement, pointed: string | null): boolean =>
    (pointed !== null && place.rows.some(({ id }) => id === pointed)) || (!plate.hidden && (plate.contains(document.activeElement) || plate.matches(':hover')));

/** A wrapped switch is an obstacle for captions, measured in the same coordinates as their anchors. */
function modesAsPlaced(cache: ChromeRectCache, root: HTMLElement | null, view: { width: number; key: string }): PlacedSign[] {
    if (!root || view.width > 760) return [];
    return cache.get(root, view.key).map(({ x0, x1, y0, y1 }) => ({ x: (x0 + x1) / 2, y: y1, h: y1 - y0, half: (x1 - x0) / 2 }));
}

/** The signs' DOM: the gate anchor, a plate per place, then a sign, storey labels and a badge per website lot, placed every stage frame. */
export function SignsOverlay({ bus, places, anchors: given, busy = NOT_BUSY, lots: state, copy, agents, openPlace, runPlace, openId, focusPanel, publishSiteSign }: SignsOverlayProps) {
    const anchors = useMemo(() => given ?? placeAnchors(places), [given, places]);
    const phoneOrder = useMemo(() => townsFirst(anchors), [anchors]);
    const panel = { ...(openId ? { openId } : {}), ...(focusPanel ? { onFocus: focusPanel } : {}) };
    const root = useRef<HTMLDivElement>(null);
    const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
    useEffect(() => {
        if (!publishSiteSign) return undefined;
        publishSiteSign(anchor);
        return () => publishSiteSign(null);
    }, [publishSiteSign, anchor]);
    const lots = useMemo(() => lotAnchors(places, state), [places, state]);
    // The signs' sizes, measured only when they can have changed (see `signFrame`), and their DOM, found once per commit.
    const [sizes] = useState(() => new SignSizes());
    const [modes] = useState(() => new ChromeRectCache(el => measureChrome(el, '.aw-modes')));
    useEffect(() => () => modes.dispose(), [modes]);
    useLayoutEffect(() => modes.invalidate());
    // A sign that changed size is re-measured on a frame it asks for (the stage draws on demand).
    const [watch] = useState(() => sizeWatch((changed) => { for (const el of changed) sizes.invalidate(el); bus.invalidate(); }));
    useEffect(() => () => watch.stop(), [watch]);
    const els = useRef<SignElements | null>(null);
    // Every commit (declared before the placement, so it runs first): the signs' content or set may have changed.
    useLayoutEffect(() => {
        const el = root.current;
        const found = els.current = el ? signElements(el) : null;
        const sized = found ? [...(anchor ? [anchor] : []), ...found.plates.values(), ...found.signs.values()] : [];
        sizes.refresh(sized);
        watch.watch(sized);
    });
    useLayoutEffect(() => () => { setPlateHeights(bus, new Map()); setPlacedSigns(bus, []); }, [bus]);
    const move = useCallback(() => {
        const projector = bus.projector, found = els.current;
        if (!projector || !found) return;
        const xy = new Float64Array(2);
        const project = (p: WorldPoint) => { const ok = projector.project(p.x, p.y, p.z, xy); return { ok, x: xy[0]!, y: xy[1]! }; };
        const distance = cameraDistance(projector), placed: PlacedSign[] = [], writes: SignWrite[] = [], heights = new Map<string, number>();
        // The read pass: every placement reads its sign's size from the cache (a measure only when stale), writing nothing.
        if (anchor) {
            const at = keepOnStage(project(gatePoint(anchors)), sizes.get(anchor), projector.width, placed, { ...CLEAR_DRAWER, bottom: projector.height });
            writes.push({ el: anchor, hidden: !at, at, flag: { name: 'far', on: distance > ZOOM_BANDS.far } });
        }
        const controls = modesAsPlaced(modes, root.current, projector);
        placed.push(...controls);
        // A plate stands on its object: pinned at its label anchor, hidden while that is off the free stage (never edge-clamped).
        const phone = projector.width < PHONE_STAGE_PX, near = distance < (phone ? ZOOM_BANDS.buildingPhone : ZOOM_BANDS.building), pointed = worldPointedOf(bus);
        for (const place of phone ? phoneOrder : anchors) {
            const plate = found.plates.get(place.id);
            if (!plate) continue;
            const size = sizes.get(plate);
            if (size.height > 0) heights.set(place.id, size.height);
            // A town's building, and on a phone every place but a town, is named on its own spot or not at all, unless it is asked for.
            const slide = phone && place.group === 'town';
            const still = !slide && (phone || !!place.nearOnly) && !askedFor(place, plate, pointed);
            const at = still && place.nearOnly && !near ? null : pinOnStage(project(pointOf(place.label)), size, projector, placed, { ...CLEAR_DRAWER, still, slide, controls });
            writes.push({ el: plate, hidden: !at, at });
        }
        const readable = distance < (phone ? ZOOM_BANDS.lotSignPhone : ZOOM_BANDS.lotSign);
        for (const lot of lots) {
            const sign = found.signs.get(lot.row.id), badge = found.badges.get(lot.row.id);
            let shown = false;
            if (sign) {
                const at = readable ? keepOnStage(project(lot.sign), sizes.get(sign), projector.width, placed, CLEAR_DRAWER) : null;
                shown = !!at;
                writes.push({ el: sign, hidden: !shown, at, flag: { name: 'near', on: distance <= ZOOM_BANDS.lotDetail } });
            }
            if (badge) {
                const at = shown ? null : project(lot.badge);
                writes.push({ el: badge, hidden: !at?.ok, at: at?.ok ? at : null });
            }
            for (const folder of lot.folders) {
                const label = found.storeys.get(`${lot.row.id}|${folder.name}`);
                if (!label) continue;
                const at = distance < ZOOM_BANDS.storey ? project(folder.at) : null;
                writes.push({ el: label, hidden: !at?.ok, at: at?.ok ? at : null });
            }
        }
        // The write pass: after every read of the frame. A sign it resized (shown again, a flag flipped) is re-placed next frame.
        // So is a badge standing over a plate whose height changed (`plateHeights`).
        const resized = applySignWrites(writes, sizes), taller = setPlateHeights(bus, heights);
        // The sessions' signs keep off these (`placedSigns`).
        const moved = setPlacedSigns(bus, placed);
        if (resized || taller || moved) bus.invalidate();
    }, [bus, anchor, lots, anchors, phoneOrder, sizes, modes]);
    useLayoutEffect(() => { move(); return bus.onFrame(move); }, [move, bus]);
    // A far place's sign goes once the pointer and the keyboard have left it (`askedFor`), on a frame that is asked for.
    const left = () => bus.invalidate();
    return <div ref={root} className="aw-world-signs" onPointerOut={left} onBlur={left}>
        <div ref={setAnchor} className="aw-sign-anchor" data-testid="agent-world-sign-anchor" />
        {anchors.map(place => <PlacePlate key={place.id} anchor={place} busy={busy.has(place.id)} copy={copy} {...panel} {...(openPlace ? { onOpen: openPlace } : {})} />)}
        {lots.map(({ row, folders }) => {
            const run = state?.run?.[row.id], files = lotFiles(state ?? {}, row.id);
            return <div key={row.id} className="aw-lot">
                <LotSign row={row} copy={copy} agentsHere={agentsOnLot(row, agents)} {...(run ? { run } : {})} {...(files !== undefined ? { files } : {})}
                    {...(openPlace ? { onOpen: openPlace } : {})} {...(runPlace ? { onRun: runPlace } : {})} open={row.id === openId} {...(focusPanel ? { onFocus: focusPanel } : {})} />
                {folders.map(folder => <StoreyLabel key={folder.name} lot={row.id} name={folder.name} files={folder.files} />)}
                {run === 'running' ? <RunningBadge id={row.id} copy={copy} /> : null}
            </div>;
        })}
    </div>;
}

/** The site context's ports the signs use: open a place, run one (the panel's Play), and the panel's open object. */
export function siteSignPorts(site: Pick<WorkspaceSiteValue, 'openPlace' | 'placeAction' | 'openId' | 'focusPanel'>): Pick<SignsOverlayProps, 'openPlace' | 'runPlace' | 'openId' | 'focusPanel'> {
    const act = site.placeAction;
    return {
        openPlace: site.openPlace,
        ...(act ? { runPlace: (id: string) => act(id, 'run') } : {}),
        ...(site.openId ? { openId: site.openId } : {}),
        ...(site.focusPanel ? { focusPanel: site.focusPanel } : {}),
    };
}

/** drei `Html` holds the overlay still over the whole canvas (its projected point is the canvas centre, every frame). */
const fillCanvas = (_object: unknown, _camera: unknown, size: { width: number; height: number }) => [size.width / 2, size.height / 2];
const CLICK_THROUGH: CSSProperties = { pointerEvents: 'none' };
const NONE: readonly never[] = [];

/** The layer `WorldScene` mounts at the world level (see `worldLayers.ts`). */
export function WorldSigns(_props: WorldLayerProps) {
    const bus = useContext(StageBusContext);
    const site = useContext(WorkspaceSiteContext);
    const anchors = usePlaceAnchors();
    const busy = useBusyPlaceIds(anchors);
    const graph = useContext(WorldGraphContext);
    const activity = useContext(WorldActivityContext);
    const lots = useMemo<LotState>(() => ({ ...(site?.run ? { run: site.run } : {}), ...(site?.folders ? { folders: site.folders } : {}) }), [site?.run, site?.folders]);
    if (!bus) return null;
    return <Html fullscreen calculatePosition={fillCanvas} style={CLICK_THROUGH} zIndexRange={[2, 0]}>
        <SignsOverlay bus={bus} places={site?.places ?? NONE} anchors={anchors} busy={busy} lots={lots} copy={graph?.copy ?? activity?.copy ?? AGENT_WORLD_COPY_EN}
            agents={activity?.agents ?? NONE} {...(site ? siteSignPorts(site) : {})} {...(graph ? { publishSiteSign: graph.publishSiteSign } : {})} />
    </Html>;
}
