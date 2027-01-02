/**
 * The World map, in the World's left panel: the sessions, the towns, the objects and the ground the camera shows, from straight above.
 * A press flies there. The objects are marks for a pointer only; every one of them has a named row in Systems (`SystemsPanel`).
 */
import { sessionTone } from '@builderforce/creation-canvas-contract';
import { useMemo, useRef, type CSSProperties } from 'react';
import { fillTemplate } from '../../template';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import type { AgentWorldRow } from '../agentWorldTypes';
import type { WorldSessions } from '../sessions/worldSessions';
import type { GroundRect } from '../worldEditing';
import type { RigChrome } from '../worldGraph';
import { townGround } from '../worldTowns';
import type { Flight } from './useFlight';
import { mapBoxOf, placeNames, worldMapOf, type MapBox } from './worldMap';
import './groundTools.css';

export interface WorldMapPanelProps {
    copy: AgentWorldCopy;
    places: readonly AgentWorldRow[];
    sessions: WorldSessions | undefined;
    /** Where the camera rests; absent while it moves, and then the last place it rested at stays marked. */
    rest: RigChrome['rest'];
    /** Absent ⇒ no camera can fly: the map only shows. */
    fly: Flight | undefined;
}

const placed = ({ left, top, width, height }: MapBox): CSSProperties => ({ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` });
const centred = ({ left, top, width, height }: MapBox, shift = 0): CSSProperties => ({ left: `${left + width / 2}%`, top: `${top + height / 2 + shift}%` });

export function WorldMapPanel({ copy, places, sessions, rest, fly }: WorldMapPanelProps) {
    const map = useMemo(() => worldMapOf(places, sessions), [places, sessions]);
    const { written, shifts } = useMemo(() => placeNames(map), [map]);
    /** Its name would lie over another one: it is a dot until it is pointed at or has the keyboard. */
    const dot = (id: string) => (written.has(id) ? undefined : '');
    const last = useRef(rest);
    if (rest) last.current = rest;
    const at = last.current;
    const box = (ground: GroundRect) => mapBoxOf(ground, map.ground);
    const aim = (name: string, ground: () => GroundRect) => ({
        type: 'button' as const, disabled: !fly, title: fillTemplate(copy.groundFly, { name }), onClick: () => fly?.(ground()),
    });
    if (!map.sessions.length && !map.towns.length && !map.objects.length) return <p className="aw-empty">{copy.emptyMap}</p>;
    return <div className="aw-map" data-testid="agent-world-map">
        <div className="aw-map__ground" role="group" aria-label={copy.tabMap} style={{ aspectRatio: map.ground.width / map.ground.depth }}>
            {map.taken.map((ground, i) => <i key={i} className="aw-map__area" aria-hidden="true" style={placed(box(ground))} />)}
            {map.sessions.map(({ id, ground, hue }) => <i key={id} className="aw-map__area" aria-hidden="true" style={{ ...placed(box(ground)), '--session-tone': sessionTone(hue) } as CSSProperties} />)}
            {map.objects.map(({ id, name, ground }) => <button key={id} {...aim(name, () => ground)} className="aw-map__dot" data-map-object={id} tabIndex={-1} aria-hidden="true" style={centred(box(ground))} />)}
            {at ? <span className="aw-map__here" role="img" aria-label={copy.mapHere} title={copy.mapHere} data-testid="agent-world-map-here"
                style={{ ...centred(box({ x: at.x, z: at.z, width: 0, depth: 0 })), width: `${Math.min(100, (at.width / map.ground.width) * 100)}%` }} /> : null}
            {map.towns.map(({ id, name, town, ground }) => <button key={id} {...aim(name, () => townGround(town, places) ?? ground)} className="aw-map__chip" data-map-town={town} style={centred(box(ground), shifts.get(id))}><span>{name}</span></button>)}
            {map.sessions.map(({ id, name, ground, hue, here }) => <button key={id} {...aim(name, () => ground)} className="aw-map__chip" data-map-session={id} data-dot={dot(id)} aria-current={here ? 'true' : undefined}
                style={{ ...centred(box(ground)), '--session-tone': sessionTone(hue) } as CSSProperties}><i aria-hidden="true" /><span>{name}</span></button>)}
        </div>
        <p className="aw-empty">{fly ? copy.mapHint : copy.noWebgl}</p>
    </div>;
}
