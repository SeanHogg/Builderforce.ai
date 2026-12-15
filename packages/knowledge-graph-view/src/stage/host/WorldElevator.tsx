import { fillTemplate } from '../../labels';
import type { SceneLabels } from '../../labels/surface.scene';
import { cssVar } from '../../scene/themeColors';
import type { Placement } from '../types';

interface ElevatorProps {
    elevator: NonNullable<Placement['worldFloors']>;
    zoom: SceneLabels['zoom'];
    narrow: boolean;
    onFloor(buildingId: string, layerId: string, label: string): void;
    /** The world shell's "Leave the building" row (mockup `#elevator`); absent ⇒ no row. */
    onLeave?: () => void;
    leaveLabel?: string;
}

export function WorldElevator({ elevator, zoom, narrow, onFloor, onLeave, leaveLabel }: ElevatorProps) {
    const choose = (id: string) => {
        const floor = elevator.floors.find((f) => f.layerId === id);
        if (floor) onFloor(elevator.buildingId, id, floor.label);
    };
    const title = (floor: ElevatorProps['elevator']['floors'][number]) =>
        fillTemplate(zoom.floorNumber, { number: String(floor.number), name: floor.label });
    if (narrow) return (
        <select data-world-elevator className="ds-btn" aria-label={zoom.elevator} style={{ pointerEvents: 'auto', maxWidth: 'min(44vw, 180px)' }}
            value={elevator.floors.find((floor) => floor.selected)?.layerId ?? ''} onChange={(e) => choose(e.currentTarget.value)}>
            <option value="" disabled>{zoom.elevator}</option>
            {elevator.floors.map((floor) => <option key={floor.layerId} value={floor.layerId}>{title(floor)}</option>)}
        </select>
    );
    return (
        <div aria-label={zoom.elevator} role="group" data-world-elevator style={{
            display: 'grid', pointerEvents: 'auto', maxHeight: '30vh', overflowY: 'auto',
            background: cssVar('panel'), border: `1px solid ${cssVar('border')}`, borderRadius: 4,
        }}>
            <strong style={{ padding: '4px 8px' }}>{zoom.elevator}</strong>
            {elevator.floors.map((floor) => (
                <button className="ds-btn" key={floor.layerId} type="button" aria-pressed={floor.selected}
                    onClick={() => choose(floor.layerId)}>{title(floor)}</button>
            ))}
            {onLeave && leaveLabel ? <button className="ds-btn" type="button" data-world-elevator-leave onClick={onLeave}>{leaveLabel}</button> : null}
        </div>
    );
}
