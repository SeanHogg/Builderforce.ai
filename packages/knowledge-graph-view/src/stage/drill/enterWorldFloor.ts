import type { StageBus } from '../anchor/stageBus';
import type { Placement } from '../types';
import type { StageMap } from './useStageMap';
import type { DrillModel } from '../../surface/transit/useDrill';
import { focusOf, rigOf } from '@builderforce/stage3d/kit';

/** The elevator and semantic zoom enter the same floor frame. Aim at a room to select its floor. */
export function enterWorldFloor(p: Placement, bus: StageBus, map: StageMap, drill: DrillModel, preferred: string | null): boolean {
    const elevator = p.worldFloors;
    if (!elevator || drill.stack.at(-1)?.level !== 'package' || !drill.selectFloor) return false;
    const layers = map.stations.byId;
    const candidates = map.stations.stations.filter((room) => !drill.view?.leaves.has(room.id));
    let room = preferred ? map.stationOfKey(preferred) ?? layers.get(preferred) : undefined;
    const projector = bus.projector;
    if (!room && projector) {
        const slots = candidates.map((candidate) => bus.slotOf(map.keyOfStation(candidate)));
        const point = rigOf(bus)?.focusPoint ?? [projector.width / 2, projector.height / 2] as const;
        const nearest = focusOf(p, projector, slots, point, Number.POSITIVE_INFINITY);
        if (nearest) room = candidates[slots.indexOf(nearest.slot)];
    }
    const floor = elevator.floors.find((candidate) => candidate.layerId === room?.layer)
        ?? elevator.floors.at(-1);
    if (!floor) return false;
    drill.selectFloor(elevator.buildingId, floor.layerId, floor.label);
    return true;
}
