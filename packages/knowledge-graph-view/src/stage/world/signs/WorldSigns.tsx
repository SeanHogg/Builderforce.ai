/**
 * The world's signs layer (WP-F, registered in `worldLayers.ts`): DOM cards projected every frame onto the stage.
 *
 * - The site sign's gate anchor (`aw-sign-anchor`): published through `WorldGraph.publishSiteSign`, so the shell portals its
 *   ONE `SiteSign` into it; null on unmount puts the sign back in the stage's corner. Far away it is one line (`data-far`).
 * - Each landmark's `PlacePlate` (its rows' buttons) pinned at the landmark's label anchor (WP-C1's `landmarkAnchors`); the
 *   site sign stands on the city gate's.
 * - Each website lot's `LotSign`, kept on the stage and off the other signs (`keepOnStage`); on a phone only when close,
 *   its files / agents line only when closer (`data-near`). Its folders' storey labels when close.
 * - A running lot's `RunningBadge` where its sign is too far to read.
 *
 * The layer lives inside the canvas (it reads the canvas's contexts there) and draws through drei's `Html`, filling the
 * canvas with a click-through layer; `SignsOverlay` is the plain DOM part.
 */

import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ContextType, type CSSProperties } from 'react';
import { Html } from '@react-three/drei';
import type { LayerAgent } from '@builderforce/agent-world/stage';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../hq/siteContext';
import { WorldGraphContext } from '../../../viewSpec/worldGraph';
import { WorldActivityContext } from '../../../viewSpec/worldActivity';
import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';
import type { AgentWorldCopy, AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { WorldLayerProps } from '../worldLayers';
import { DRAWER_STRIP_PX, keepOnStage, nearness, PHONE_STAGE_PX, ZOOM_BANDS, type KeepOptions, type PlacedSign } from './keepOnStage';
import { agentsOnLot, lotAnchors, lotFiles, type LotState, type WorldPoint } from './lotAnchors';
import { busyAnchorIds, gateAnchor, landmarkAnchors, type LandmarkAnchor } from '../landmarks';
import { PlacePlate } from './PlacePlate';
import { LotSign, StoreyLabel } from './LotSign';
import { RunningBadge } from './RunningBadge';
import { applySignWrites, signElements, SignSizes, type SignElements, type SignWrite } from './signFrame';
import { sizeWatch } from '../../sizeWatch';
import '../worldOverlays.css';

export interface SignsOverlayProps {
    bus: StageBus;
    places: readonly AgentWorldRow[];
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
const gatePoint = (anchors: readonly LandmarkAnchor[]): WorldPoint => pointOf(gateAnchor(anchors).label);
/** Every sign keeps clear of the World drawer's collapsed strip over the stage's left edge (`DRAWER_STRIP_PX`). */
const CLEAR_DRAWER: KeepOptions = { left: DRAWER_STRIP_PX };
/** Storey labels show from this near (mockup rig.r < 62), in `nearness` px. */
const STOREY_NEAR = 18;

/** The signs' DOM: the gate anchor, then a sign, storey labels and a badge per website lot, placed on every stage frame. */
export function SignsOverlay({ bus, places, lots: state, copy, agents, openPlace, runPlace, openId, focusPanel, publishSiteSign }: SignsOverlayProps) {
    const panel = { ...(openId ? { openId } : {}), ...(focusPanel ? { onFocus: focusPanel } : {}) };
    const root = useRef<HTMLDivElement>(null);
    const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
    useEffect(() => {
        if (!publishSiteSign) return undefined;
        publishSiteSign(anchor);
        return () => publishSiteSign(null);
    }, [publishSiteSign, anchor]);
    const lots = useMemo(() => lotAnchors(places, state), [places, state]);
    const landmarks = useMemo(() => landmarkAnchors(places), [places]);
    const busy = useMemo(() => busyAnchorIds(landmarks, agents), [landmarks, agents]);
    // The signs' sizes, measured only when they can have changed (see `signFrame`), and their DOM, found once per commit.
    const [sizes] = useState(() => new SignSizes());
    // A sign that changed size is re-measured on a frame it asks for (the stage draws on demand).
    const [watch] = useState(() => sizeWatch((changed) => { for (const el of changed) sizes.invalidate(el); bus.invalidate(); }));
    useEffect(() => () => watch.stop(), [watch]);
    const els = useRef<SignElements | null>(null);
    // Every commit (declared before the placement, so it runs first): the signs' content or set may have changed.
    useLayoutEffect(() => {
        const el = root.current;
        els.current = el ? signElements(el) : null;
        sizes.clear();
        if (el) watch.watch([...(anchor ? [anchor] : []), ...els.current!.plates.values(), ...els.current!.signs.values()]);
    });
    const move = useCallback(() => {
        const projector = bus.projector, found = els.current;
        if (!projector || !found) return;
        const xy = new Float64Array(2);
        const project = (p: WorldPoint) => { const ok = projector.project(p.x, p.y, p.z, xy); return { ok, x: xy[0]!, y: xy[1]! }; };
        const near = nearness(projector.pxPerWorld), placed: PlacedSign[] = [], writes: SignWrite[] = [];
        // The read pass: every placement reads its sign's size from the cache (a measure only when stale), writing nothing.
        if (anchor) {
            const at = keepOnStage(project(gatePoint(landmarks)), sizes.get(anchor), projector.width, placed, { ...CLEAR_DRAWER, bottom: projector.height });
            writes.push({ el: anchor, hidden: !at, at, flag: { name: 'far', on: near < ZOOM_BANDS.far } });
        }
        for (const landmark of landmarks) {
            const plate = found.plates.get(landmark.id);
            if (!plate) continue;
            const at = keepOnStage(project(pointOf(landmark.label)), sizes.get(plate), projector.width, placed, CLEAR_DRAWER);
            writes.push({ el: plate, hidden: !at, at });
        }
        const readable = near >= (projector.width < PHONE_STAGE_PX ? ZOOM_BANDS.lotSignPhone : ZOOM_BANDS.lotSign);
        for (const lot of lots) {
            const sign = found.signs.get(lot.row.id), badge = found.badges.get(lot.row.id);
            let shown = false;
            if (sign) {
                const at = readable ? keepOnStage(project(lot.sign), sizes.get(sign), projector.width, placed, CLEAR_DRAWER) : null;
                shown = !!at;
                writes.push({ el: sign, hidden: !shown, at, flag: { name: 'near', on: near >= ZOOM_BANDS.lotDetail } });
            }
            if (badge) {
                const at = shown ? null : project(lot.badge);
                writes.push({ el: badge, hidden: !at?.ok, at: at?.ok ? at : null });
            }
            for (const folder of lot.folders) {
                const label = found.storeys.get(`${lot.row.id}|${folder.name}`);
                if (!label) continue;
                const at = near >= STOREY_NEAR ? project(folder.at) : null;
                writes.push({ el: label, hidden: !at?.ok, at: at?.ok ? at : null });
            }
        }
        // The write pass: after every read of the frame. A sign it resized (shown again, a flag flipped) is re-placed next frame.
        if (applySignWrites(writes, sizes)) bus.invalidate();
    }, [bus, anchor, lots, landmarks, sizes]);
    useLayoutEffect(() => { move(); return bus.onFrame(move); }, [move, bus]);
    return <div ref={root} className="aw-world-signs">
        <div ref={setAnchor} className="aw-sign-anchor" data-testid="agent-world-sign-anchor" />
        {landmarks.map(landmark => <PlacePlate key={landmark.id} anchor={landmark} busy={busy.has(landmark.id)} copy={copy} {...panel} {...(openPlace ? { onOpen: openPlace } : {})} />)}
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
    // The site context's run map and folder trees (WP-C2) are read where the context carries them.
    const site = useContext(WorkspaceSiteContext) as (NonNullable<ContextType<typeof WorkspaceSiteContext>> & LotState) | null;
    const graph = useContext(WorldGraphContext);
    const activity = useContext(WorldActivityContext);
    const lots = useMemo<LotState>(() => ({ ...(site?.run ? { run: site.run } : {}), ...(site?.folders ? { folders: site.folders } : {}) }), [site?.run, site?.folders]);
    if (!bus) return null;
    return <Html fullscreen calculatePosition={fillCanvas} style={CLICK_THROUGH} zIndexRange={[2, 0]}>
        <SignsOverlay bus={bus} places={site?.places ?? NONE} lots={lots} copy={graph?.copy ?? activity?.copy ?? AGENT_WORLD_COPY_EN}
            agents={activity?.agents ?? NONE} {...(site ? siteSignPorts(site) : {})} {...(graph ? { publishSiteSign: graph.publishSiteSign } : {})} />
    </Html>;
}
