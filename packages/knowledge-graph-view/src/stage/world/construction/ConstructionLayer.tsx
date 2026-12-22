/**
 * WP-J, scanning is construction (fidelity inventory §14): the site's scenery at the world level — survey plots, district
 * flags, cranes and scaffolding on the buildings being read, streets between buildings that call each other, the courier
 * and the depot's crates, far districts, changed-file outlines, ghost buildings while a scan is in progress, and a named
 * ghost building on an empty lot per missing fundamental while "What am I missing?" is asked (`AskedGhostsContext`).
 *
 * It reads only state that already exists: the folded site state (`useSiteState`, the shell's `effectiveSite`), the world
 * placement and the incident index on the stage bus, the Changes port's set, the Retry upload state, the crowd's reading
 * agents and the landmarks' anchors (the depot and the site office, WP-C1). `planConstruction` decides; this draws, in
 * mockup units under one `U` scale.
 */

import { useContext, useEffect, useMemo, useState } from 'react';
import { AskedGhostsContext } from '../../../surface/askedGhosts';
import { ChangesPanelContext } from '../../../surface/changes/changesContext';
import { RetryUploadContext } from '../../../surface/run/useRetryUpload';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { StageBusContext } from '../../anchor/stageBus';
import type { Placement } from '../../types';
import type { WorldLayerProps } from '../worldLayers';
import { usePlaceAnchors } from '../placeAnchors';
import { useSiteState } from './constructionSite';
import { planConstruction } from './constructionPlan';
import { OUTLINE_DASH, writeOutline } from './ChangedOutlines';
import { Courier } from './Courier';
import { Cranes } from './Cranes';
import { DistrictFlags } from './DistrictFlags';
import { FarDistricts } from './FarDistricts';
import { GHOST_DASH, GHOST_SURFACE, ghostBoxes, writeGhostEdges } from './Ghosts';
import { InstancedBoxes } from './InstancedBoxes';
import { MissingGhostCaptions } from './MissingGhostCaptions';
import { writeScaffold } from './Scaffolding';
import { SegmentLines } from './SegmentLines';
import { STREET_SURFACE, streetBoxes } from './Streets';
import { SurveyPlots } from './SurveyPlots';

const NONE: readonly string[] = [];

/** The bus's placement and incident index, re-read when the bus says they moved. */
function useStageInputs() {
    const bus = useContext(StageBusContext);
    const [placement, setPlacement] = useState<Placement | null>(bus?.placement ?? null);
    const [incident, setIncident] = useState(bus?.options.incident ?? null);
    useEffect(() => {
        if (!bus) return undefined;
        setPlacement(bus.placement);
        setIncident(bus.options.incident ?? null);
        const offPlacement = bus.onPlacement(setPlacement);
        const offOptions = bus.onOptions(() => setIncident(bus.options.incident ?? null));
        return () => { offPlacement(); offOptions(); };
    }, [bus]);
    return { bus, placement, incident };
}

export function ConstructionLayer({ colors, crowd, reducedMotion }: WorldLayerProps) {
    const site = useSiteState();
    const changes = useContext(ChangesPanelContext);
    const upload = useContext(RetryUploadContext);
    const asked = useContext(AskedGhostsContext);
    const missing = useMemo(() => asked.ghosts.map((ghost) => ({ id: ghost.id, target: ghost.target })), [asked.ghosts]);
    const anchors = usePlaceAnchors();
    const depot = anchors.find((anchor) => anchor.kind === 'depot')?.position ?? null;
    const office = anchors.find((anchor) => anchor.kind === 'office')?.position ?? null;
    const { bus, placement, incident } = useStageInputs();
    const changed = useMemo(() => changes?.set?.files.map((file) => file.path) ?? NONE, [changes?.set]);
    const reading = useMemo(() => crowd?.shown.flatMap((agent) => (agent.work === 'reading' && agent.focus ? [agent.focus] : [])) ?? NONE, [crowd]);
    const lift = bus?.extrudeScale() ?? 1;
    const plan = useMemo(() => planConstruction({
        site, placement, keys: bus?.keys ?? NONE, marks: bus?.source?.marks ?? null, unit: U, lift, changed, reviewed: !!changes?.reviewed,
        reading, incident, upload: upload && { running: upload.running, failed: upload.failed }, depot, missing,
    }), [site, placement, bus, lift, changed, changes?.reviewed, reading, incident, upload, depot, missing]);
    const streets = useMemo(() => streetBoxes(plan.streets), [plan.streets]);
    const ghosts = useMemo(() => ghostBoxes(plan.ghosts), [plan.ghosts]);
    if (!placement) return null;
    return <group name="construction" scale={U}>
        <InstancedBoxes boxes={streets} color={colors.road} name="construction-streets" surface={STREET_SURFACE} />
        {plan.plots.length > 0 && <SurveyPlots buildings={plan.plots} colors={colors} />}
        {plan.far.length > 0 && <FarDistricts districts={plan.far} colors={colors} />}
        <SegmentLines items={plan.outlines} write={writeOutline} color={colors.warnTop} dash={OUTLINE_DASH} name="construction-changed-outlines" />
        <InstancedBoxes boxes={ghosts} color={colors.worldAccent} name="construction-ghosts" surface={GHOST_SURFACE} />
        <SegmentLines items={plan.lots} write={writeGhostEdges} color={colors.worldAccent} dash={GHOST_DASH} name="construction-ghost-edges" />
        {plan.lots.length > 0 && <MissingGhostCaptions lots={plan.lots} asked={asked} />}
        {plan.flags.length > 0 && <DistrictFlags districts={plan.flags} colors={colors} />}
        <SegmentLines items={plan.scaffolds} write={writeScaffold} color={colors.warnTop} dash={0} name="construction-scaffolding" />
        {plan.cranes.length > 0 && <Cranes sites={plan.cranes} colors={colors} reducedMotion={reducedMotion} />}
        {depot && (plan.courier || plan.crates > 0) && <Courier depot={depot} office={office} unit={U} moving={plan.courier}
            crates={plan.crates} colors={colors} reducedMotion={reducedMotion} />}
    </group>;
}
