/**
 * What the website-lot layer hands each lot's visual: its shape (`lotShape`), its Running look (`lotLook`), its colours from
 * the theme and world tones, and the interaction tag the layer puts on the lot's group (`placeHandle` with the site's own Run /
 * Publish, `placeActions`). Pure, so a lot's per-site data is tested without a canvas; the visual reads none of it from context.
 */

import type { ThemeColors, WorldColors } from '../../../scene/themeTokens';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { placeActions, type WorkspaceSiteValue } from '../hq/siteContext';
import { placeHandle } from '../placeHandle';
import { lotLook, lotRoofColour, lotShape, lotStands, type LotLook, type LotShape, type LotState } from './lotLayout';

/** A lot's paint: its pad, its storeys' body, its roof (the site's own colour) and its beacon. */
export interface LotColours {
    pad: string;
    body: string;
    roof: string;
    beacon: string;
}

/** The theme tones a lot paints with. */
export type LotThemeColors = Pick<ThemeColors, 'district' | 'envelope' | 'worldAccent' | 'diffAdded'>;

/** The `index`th lot's colours: the per-site roof once the world tones are read, the theme accent until then. */
export function lotColours(index: number, colors: LotThemeColors, world: WorldColors | null): LotColours {
    return {
        pad: colors.district,
        body: world?.buildingBody ?? colors.envelope,
        roof: world ? lotRoofColour(index, world) : colors.worldAccent,
        beacon: colors.diffAdded,
    };
}

/** One lot as the layer draws it. */
export interface LotView {
    row: AgentWorldRow;
    shape: LotShape;
    look: LotLook;
    colours: LotColours;
    /** The interaction tag for the lot's group `userData`. */
    handle: ReturnType<typeof placeHandle>;
}

/** The site-context fields the lots read: the run map, the folder trees and the place-action port. */
export type LotSite = LotState & Pick<WorkspaceSiteValue, 'placeAction'>;

/** Every lot's view, in the host's order of its sites (the order `lotAnchors` anchors their signs in). */
export function lotViews(rows: readonly AgentWorldRow[], site: LotSite, colors: LotThemeColors, world: WorldColors | null): LotView[] {
    const stands = lotStands(rows);
    return rows.map((row, index) => {
        const look = lotLook(site.run?.[row.id]);
        return {
            row,
            shape: lotShape(index, site.folders?.[row.id], stands[index]),
            look,
            colours: lotColours(index, colors, world),
            handle: placeHandle(row, look.running, { actions: placeActions(site, row.id) }),
        };
    });
}
