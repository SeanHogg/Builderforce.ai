/**
 * The kiosks' world layer (`worldLayers.ts`, id `kiosks`): the adapter that reads the shell's places, the crowd and the copy
 * (`usePlaceLayer`) and stands every kiosk place on the arcs in front of the HQ. It derives each row's screen (`screenInput`)
 * and wraps each kiosk in its interaction tag (`kioskTag`: the place handle with its Run / Publish), so the `Kiosk` visual
 * takes narrow props only. Its names are the signs layer's plates (`placeAnchors`, `kiosk:<row id>`). Everything it draws is
 * in design units, scaled by `U`.
 */

import { useMemo } from 'react';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { AFFORD } from '../../interaction/affordances';
import type { WorldLayerProps } from '../worldLayers';
import { usePlaceLayer } from '../usePlaceLayer';
import { kioskAnchorId, useBusyPlaceIds, usePlaceAnchors } from '../placeAnchors';
import { placeHandle } from '../placeHandle';
import { kindOfPlace } from '../placeRegistry';
import { placeActions, type WorkspaceSiteValue } from '../hq/siteContext';
import { kioskStands } from './kioskLayout';
import { screenInput, screenTones } from './screens';
import { Kiosk, useKioskParts } from './Kiosk';
import { kioskTones } from '../landmarks/landmarkTones';

/** A kiosk's interaction tag: its place handle, running only where its kind's bar has a Run chip, with the site's Run / Publish. */
export function kioskTag(row: AgentWorldRow, site: Pick<WorkspaceSiteValue, 'run' | 'placeAction'>): ReturnType<typeof placeHandle> {
    const runs = AFFORD[kindOfPlace(row)].bar.includes('run');
    const actions = placeActions(site, row.id);
    return placeHandle(row, runs ? site.run?.[row.id] === 'running' : undefined, actions ? { actions } : {});
}

const NO_ROWS: readonly AgentWorldRow[] = [];

export function KioskLayer({ colors, world, reducedMotion }: WorldLayerProps) {
    const layer = usePlaceLayer();
    const tones = useMemo(() => screenTones(colors, world), [colors, world]);
    const parts = useKioskParts(useMemo(() => ({ ...kioskTones(colors, world), light: colors.accent }), [colors, world]));
    // The one busy source the kiosks' plates read too, so a kiosk and its plate never disagree.
    const busy = useBusyPlaceIds(usePlaceAnchors());
    const rows = layer?.places.kiosks ?? NO_ROWS;
    const slots = useMemo(() => kioskStands(rows), [rows]);
    if (!layer) return null;
    const { site, agents, copy } = layer;
    const words = { running: copy.signRunning, starting: copy.startingVeil, stopped: copy.notRunning };
    return <group scale={U}>
        {rows.map((row, i) => <group key={row.id} userData={kioskTag(row, site)}>
            <Kiosk slot={slots[i]!} screen={screenInput(row, site.run?.[row.id], agents, words)} tones={tones}
                reducedMotion={reducedMotion} parts={parts} busy={busy.has(kioskAnchorId(row.id))} />
        </group>)}
    </group>;
}
