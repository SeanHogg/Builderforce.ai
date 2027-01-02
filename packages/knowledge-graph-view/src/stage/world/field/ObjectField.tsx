/**
 * The field's world layer (`worldLayers.ts`, id `object-field`): the ground a person arranges. It draws what stands on it beside
 * the kiosks and lots their own layers draw (the objects as their models, fenced areas, ink, streets, the selection) and, when the host lets objects
 * be edited (`WorldEditing`), mounts the gestures and grips (`FieldEditing`). Everything is in design units, scaled by `U`.
 */

import { useContext, useEffect, useMemo } from 'react';
import { rigOf } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { groundUse } from '../../interaction/groundUse';
import type { WorldLayerProps } from '../worldLayers';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../hq/siteContext';
import { rowsIn } from '../placeRegistry';
import { FieldFrame, FieldInk, FieldSheet, fieldSheet } from './FieldAreas';
import { FieldEditing } from './FieldEditing';
import { FieldEdges, FieldOutlines } from './FieldLines';
import { PeopleSelections } from './FieldPeople';
import { FieldVeils } from './FieldVeils';
import { FieldWaiting } from './FieldWaiting';
import { fieldObjects } from './fieldObjects';
import { fieldPreviewOf } from './fieldPreview';
import { ObjectModels } from './objects/ObjectModels';
import { ObjectNames } from './objects/ObjectNames';
import { boundsOf } from './placedSlots';
import { standsOnGround } from '../../../viewSpec/sessions/worldSessions';
import { groundRectOfArea } from '../sessions/sessionGround';

export function ObjectField(props: WorldLayerProps) {
    const bus = useContext(StageBusContext);
    const site = useContext(WorkspaceSiteContext);
    return bus && site ? <Field bus={bus} site={site} {...props} /> : null;
}

const NONE_SELECTED: readonly string[] = [];

function Field({ bus, site, colors, world, shadows }: WorldLayerProps & { bus: StageBus; site: WorkspaceSiteValue }) {
    const { places, editing, openPlace } = site;
    const objects = useMemo(() => fieldObjects(places), [places]);
    /** The ones that stand here as their models: every placed object that no other layer builds. */
    const standing = useMemo(() => rowsIn(places, 'card').flatMap((row) => objects.get(row.id) ?? []), [places, objects]);
    const waiting = useMemo(() => [...objects.values()].filter(({ at }) => at.waiting), [objects]);
    const bounds = useMemo(() => boundsOf([...objects.values()].map(({ at }) => at)), [objects]);
    const sheet = useMemo(() => fieldSheet(bounds), [bounds]);
    // A large board and the other sessions reach past the World's own places: the view can be carried to all of it.
    const sessions = site.sessions?.list;
    const reach = useMemo(() => boundsOf([...(bounds ? [bounds] : []), ...(sessions ?? []).filter(standsOnGround).map(({ stand }) => groundRectOfArea(stand.area))]), [bounds, sessions]);
    useEffect(() => {
        if (!reach) return undefined;
        const rig = rigOf(bus);
        rig?.setGroundExtent({ minX: (reach.x - reach.width / 2) * U, maxX: (reach.x + reach.width / 2) * U, minZ: (reach.z - reach.depth / 2) * U, maxZ: (reach.z + reach.depth / 2) * U });
        return () => rig?.setGroundExtent(null);
    }, [reach, bus]);
    const on = (group: 'frame' | 'ink') => rowsIn(places, group).flatMap((row) => objects.get(row.id) ?? []);
    const preview = fieldPreviewOf(bus);
    return <>
        <group scale={U}>
            {sheet && <FieldSheet bounds={sheet} colour={world?.ground ?? colors.plaza} />}
            {on('frame').map((object) => <FieldFrame key={object.row.id} object={object} colors={colors} world={world} />)}
            {on('ink').map((object) => <FieldInk key={object.row.id} object={object} />)}
            <FieldVeils objects={objects} colour={world?.ground ?? colors.plaza} />
            {world && <ObjectModels bus={bus} objects={standing} selected={editing?.selected ?? NONE_SELECTED} preview={preview} world={world} shadows={shadows} />}
            {editing && world && <FieldEdges edges={editing.edges} objects={objects} preview={preview} world={world} />}
            {editing?.people && <PeopleSelections people={editing.people} objects={objects} preview={preview} />}
            {editing && <FieldOutlines editing={editing} objects={objects} preview={preview} focus={world?.worldFocus ?? colors.worldAccent} blocked={colors.errorText} />}
        </group>
        {standing.length > 0 && <ObjectNames bus={bus} objects={standing} selected={editing?.selected ?? NONE_SELECTED} preview={preview} world={world} />}
        {waiting.length > 0 && <FieldWaiting bus={bus} waiting={waiting} preview={preview} open={openPlace} use={groundUse(editing)} />}
        {/* By the session: a gesture under way in one ends with it, and is never finished in another. */}
        {editing && <FieldEditing key={site.sessions?.entered ?? ''} bus={bus} editing={editing} objects={objects} preview={preview} />}
    </>;
}
