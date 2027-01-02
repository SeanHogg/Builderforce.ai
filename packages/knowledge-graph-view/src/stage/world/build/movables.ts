/** All that a person may move, by name: what "Move here" lists in the host's bar. Pure. */

import { worldThingKind } from '@builderforce/creation-canvas-contract';
import { fillTemplate } from '../../../template';
import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';
import type { BuildMovable, BuildPiece } from '../../../viewSpec/build/worldBuild';
import { systemNameOf, systemsOf } from '../../../viewSpec/systems/worldSystems';
import type { FieldObjects } from '../field/fieldObjects';
import type { SceneryPiece } from '../terrain/sceneryPlan';
import { isFixedPiece, pieceKind } from './buildCheck';
import type { BuildHand } from './buildGrabs';

/** What a System is called, as the Systems panel has it: the name people gave it, else it is named after its first object. */
export function systemTitle(ids: readonly string[], objects: FieldObjects, copy: Pick<AgentWorldCopy, 'systemNamed'>): string {
    const rows = new Map(ids.flatMap((id) => { const object = objects.get(id); return object ? [[id, object.row] as const] : []; }));
    return systemNameOf(ids, rows).given ?? fillTemplate(copy.systemNamed, { name: rows.get(ids[0] ?? '')?.title });
}

const pieceRow = (name: string, piece: BuildPiece): BuildMovable => ({ key: `${piece.part}:${piece.id}`, name, group: 'landscape', carry: { kind: 'piece', piece } });
/** What people put down first, by name, then the island's own as it was planted, in the same order each time. What is fixed is not offered. */
const landscapeOf = ({ decor }: BuildHand['layout'], pieces: readonly SceneryPiece[]): BuildMovable[] => [
    ...Object.keys(decor).sort().map((id) => pieceRow(decor[id]!.kind, { part: 'decor', id })),
    ...pieces.filter(({ id }) => !isFixedPiece(id)).map(({ id }) => pieceRow(pieceKind(id), { part: 'scenery', id })),
];

type Offered = Pick<BuildHand, 'places' | 'things' | 'objects' | 'editing' | 'canLayout' | 'copy' | 'layout'>;

/** A code building is moved by hand where it stands: a repository has thousands, and no list of them is of use. */
export function movablesOf({ places, things, objects, editing, canLayout, copy, layout }: Offered, pieces: readonly SceneryPiece[]): BuildMovable[] {
    const fixed = canLayout ? things.filter(({ id }) => worldThingKind(id) !== 'building') : [];
    const landmarks = [
        ...fixed.map(({ id, name }): BuildMovable => ({ key: `thing:${id}`, name, group: 'landmark', carry: { kind: 'row', id } })),
        ...(canLayout ? landscapeOf(layout, pieces) : []),
    ];
    if (!editing?.editable) return landmarks;
    const systems = systemsOf(places, editing.edges).systems
        .map(({ id, ids }): BuildMovable => ({ key: `system:${id}`, name: systemTitle(ids, objects, copy), group: 'system', carry: { kind: 'system', ids } }));
    return [...landmarks, ...systems, ...[...objects.values()].map(({ row }): BuildMovable => ({ key: `object:${row.id}`, name: row.title, group: 'object', carry: { kind: 'row', id: row.id } }))];
}
