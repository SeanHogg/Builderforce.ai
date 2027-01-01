import { floorChanges, floorOccupants, type WorldChanges } from '@builderforce/agent-world/placement';
import { prefersReducedMotion } from '../../environment';
import { fillTemplate } from '../../labels';
import type { SceneLabels } from '../../labels/surface.scene';
import { cssVar, worldCssVar } from '../../scene/themeColors';
import { AGENT_SLOT_TONES, type AgentSlotTone, type ThemeTone } from '../../scene/themeTokens';
import type { Placement } from '../types';

/** Somebody on a floor: one coloured dot in the elevator (mockup `#elevator .dots`), in the agent's own colour (`figureTone`). */
export interface ElevatorAgent { id: string; label: string; tone: AgentSlotTone | ThemeTone }

/** A dot's colour: an agent's tone from the World palette, any other tone from the view's. */
const dotColour = (tone: ElevatorAgent['tone']): string =>
    ((AGENT_SLOT_TONES as readonly string[]).includes(tone) ? worldCssVar(tone as AgentSlotTone) : cssVar(tone as ThemeTone));

/** What the host knows about the building's files right now: change counts and who is at each, by file ref. */
export interface ElevatorActivity {
    changes?: ReadonlyMap<string, WorldChanges>;
    agents?: ReadonlyMap<string, readonly ElevatorAgent[]>;
}

interface ElevatorProps {
    elevator: NonNullable<Placement['worldFloors']>;
    zoom: SceneLabels['zoom'];
    narrow: boolean;
    onFloor(buildingId: string, layerId: string, label: string): void;
    /** The world shell's "Leave the building" row (mockup `#elevator`); absent ⇒ no row. */
    onLeave?: () => void;
    leaveLabel?: string;
    /** The floors' `±N` and agent dots; absent ⇒ neither. */
    activity?: ElevatorActivity;
}

/** The compact list's "leave" row: no floor has this id. */
const LEAVE = '@leave';

/** One elevator row: the floor, its `±N` and who is there (mockup M:4145-4155). */
export function elevatorRows(elevator: ElevatorProps['elevator'], activity?: ElevatorActivity) {
    return elevator.floors.map((floor) => ({
        ...floor,
        changes: floorChanges(floor.files ?? [], activity?.changes),
        agents: floorOccupants(floor.files ?? [], activity?.agents),
    }));
}

/** The selected row's highlight eases in (mockup `.fl` hover / pressed); reduced motion switches it at once. */
const rowMotion = (): string | undefined => (prefersReducedMotion() ? undefined : 'background-color 180ms ease-out, box-shadow 180ms ease-out');

export function WorldElevator({ elevator, zoom, narrow, onFloor, onLeave, leaveLabel, activity }: ElevatorProps) {
    const choose = (id: string) => {
        const floor = elevator.floors.find((f) => f.layerId === id);
        if (floor) onFloor(elevator.buildingId, id, floor.label);
    };
    const title = (floor: ElevatorProps['elevator']['floors'][number]) =>
        fillTemplate(zoom.floorNumber, { number: String(floor.number), name: floor.label });
    if (narrow) return (
        <select data-world-elevator className="ds-btn" aria-label={zoom.elevator} style={{ pointerEvents: 'auto', maxWidth: 'min(44vw, 180px)' }}
            value={elevator.floors.find((floor) => floor.selected)?.layerId ?? ''} onChange={(e) => (e.currentTarget.value === LEAVE ? onLeave?.() : choose(e.currentTarget.value))}>
            <option value="" disabled>{zoom.elevator}</option>
            {elevator.floors.map((floor) => <option key={floor.layerId} value={floor.layerId}>{title(floor)}</option>)}
            {onLeave && leaveLabel ? <option value={LEAVE}>{leaveLabel}</option> : null}
        </select>
    );
    const transition = rowMotion();
    return (
        <div aria-label={zoom.elevator} role="group" data-world-elevator style={{
            display: 'grid', pointerEvents: 'auto', maxHeight: '30vh', overflowY: 'auto',
            background: cssVar('panel'), border: `1px solid ${cssVar('border')}`, borderRadius: 4,
        }}>
            <strong style={{ padding: '4px 8px' }}>{zoom.elevator}</strong>
            {elevatorRows(elevator, activity).map((floor) => (
                <button className="ds-btn" key={floor.layerId} type="button" aria-pressed={floor.selected} aria-label={title(floor)}
                    data-world-floor={floor.layerId} onClick={() => choose(floor.layerId)}
                    style={{
                        display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 6, alignItems: 'center', textAlign: 'start', transition,
                        ...(floor.selected ? { boxShadow: `inset 3px 0 0 ${cssVar('worldAccent')}` } : {}),
                    }}>
                    <span>{title(floor)}</span>
                    {floor.changes ? <span data-floor-changes style={{ color: cssVar('diffAdded') }}>±{floor.changes}</span> : <span />}
                    <span data-floor-agents style={{ display: 'flex', gap: 3 }}>
                        {floor.agents.map((agent) => (
                            <i key={agent.id} title={agent.label} style={{ width: 8, height: 8, borderRadius: 2, background: dotColour(agent.tone) }} />
                        ))}
                    </span>
                </button>
            ))}
            {onLeave && leaveLabel ? <button className="ds-btn" type="button" data-world-elevator-leave onClick={onLeave}>{leaveLabel}</button> : null}
        </div>
    );
}
