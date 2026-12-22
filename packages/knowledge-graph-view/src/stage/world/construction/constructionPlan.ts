/**
 * One plan of everything the construction layer draws this frame, from the stage's own inputs (see `constructionModel`).
 * Pure: `ConstructionLayer` reads the contexts and the stage bus, calls this once per change and draws the result, so
 * every behaviour (ghosts while scanning, scenery cleared when ready, changed-file outlines) is testable without WebGL.
 */

import type { SiteSignState } from '../../../viewSpec/agentWorldTypes';
import type { Placement } from '../../types';
import {
    buildingSlotsOf, crateCount, farDistrictsOf, ghostBuildings, scanFraction, sceneryFor, siteLayoutOf, slotIndexOf, streetPairs, workSites,
    type FarDistrict, type Scenery, type SiteBuilding, type SiteDistrict, type WorkSite,
} from './constructionModel';
import { capabilityLots, type CapabilityLot } from './capabilityLots';

export interface ConstructionInputs {
    site: SiteSignState | null;
    placement: Pick<Placement, 'level' | 'position' | 'bounds' | 'worldEntries'> | null;
    /** The stage's live keys and the MarkSet's slot facts (null before the marks arrive). */
    keys: readonly string[];
    marks: { slotKind: ArrayLike<number>; parentStation: ArrayLike<number> } | null;
    /** The world scale (`U`) and the extrude multiplier (Flat lowers the roofs). */
    unit: number;
    lift: number;
    /** Paths changed since the review (the Changes port's set), and whether there is a review to compare with. */
    changed: readonly string[];
    reviewed: boolean;
    /** What the reading agents are at (their `focus`: a path, ref or key). */
    reading: readonly string[];
    incident: { of(slot: number): ArrayLike<number> } | null | undefined;
    upload: { running: boolean; failed: boolean } | undefined;
    /** The Server Depot landmark's anchor (world units); null when the site has no depot: no courier, no crates. */
    depot: readonly [number, number, number] | null;
    /** The missing fundamentals the asked question stands as ghosts on empty lots (`AskedGhostsContext`: "What am I missing?"); absent ⇒ none. */
    missing?: readonly { id: string; target?: string | undefined }[];
}

export interface ConstructionPlan {
    scenery: Scenery;
    plots: readonly SiteBuilding[];
    ghosts: readonly SiteBuilding[];
    /** The missing fundamentals' lots, each also in `ghosts` (its shell), here for its caption. */
    lots: readonly CapabilityLot[];
    flags: readonly SiteDistrict[];
    cranes: readonly WorkSite[];
    scaffolds: readonly SiteBuilding[];
    streets: readonly (readonly [SiteBuilding, SiteBuilding])[];
    outlines: readonly SiteBuilding[];
    far: readonly FarDistrict[];
    courier: boolean;
    crates: number;
}

export function planConstruction(input: ConstructionInputs): ConstructionPlan {
    const scenery = sceneryFor(input.site);
    const layout = siteLayoutOf(input.placement, input.unit, input.lift);
    const fraction = scanFraction(input.site);
    const missing = scenery.city === 'full' ? input.missing ?? [] : [];
    const needsOwners = (scenery.works === 'reading' && input.reading.length > 0) || (scenery.outlines && input.reviewed && input.changed.length > 0)
        || missing.some((m) => m.target);
    const owners = needsOwners
        ? { index: slotIndexOf(input.keys), parentStation: input.marks?.parentStation ?? null, worldEntries: input.placement?.worldEntries }
        : null;
    const reading = owners && scenery.works === 'reading' ? buildingSlotsOf(input.reading, owners, layout.buildings) : new Set<number>();
    const cranes = workSites(layout, scenery, fraction, reading);
    const changed = owners && scenery.outlines && input.reviewed ? buildingSlotsOf(input.changed, owners, layout.buildings) : new Set<number>();
    // The missing fundamentals stand on empty lots beside the city (a finished city only), each in front of the building
    // holding the file it targets when there is one, drawn with the scan's ghosts.
    const lots = capabilityLots(layout, missing.map((m) => {
        const slot = owners && m.target ? [...buildingSlotsOf([m.target], owners, layout.buildings)][0] : undefined;
        const at = slot === undefined ? undefined : layout.buildings.find((b) => b.slot === slot)?.x;
        return at === undefined ? { id: m.id } : { id: m.id, at };
    }));
    const scanGhosts = ghostBuildings(layout, scenery, fraction);
    const ghosts = lots.length ? [...scanGhosts, ...lots] : scanGhosts;
    const bounds = input.placement
        ? { maxX: input.placement.bounds.max[0] / input.unit, minZ: input.placement.bounds.min[2] / input.unit }
        : { maxX: 0, minZ: 0 };
    return {
        scenery,
        plots: scenery.plots ? layout.buildings : [],
        ghosts,
        lots,
        flags: scenery.flags ? layout.districts : [],
        cranes,
        scaffolds: cranes.flatMap((site) => (site.building ? [site.building] : [])),
        streets: scenery.streets ? streetPairs(layout, input.incident) : [],
        outlines: layout.buildings.filter((b) => changed.has(b.slot)),
        far: scenery.far && layout.buildings.length ? farDistrictsOf(input.marks && { keys: input.keys, slotKind: input.marks.slotKind }, layout, bounds) : [],
        courier: scenery.courier && !!input.depot,
        crates: input.depot ? crateCount(input.upload) : 0,
    };
}
