/**
 * The others at work on the field (`WorldEditing.people`): each one's pointer over the spot it points at, with their name, and a
 * ring in their colour round what they have selected. Only these two read the people, so a pointer's move renders nothing else.
 */

import { useRef, useSyncExternalStore } from 'react';
import type { WorldPeople, WorldPerson } from '../../../viewSpec/worldEditing';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { StageBus } from '../../anchor/stageBus';
import { screenOf, useStageFrame } from '../../interaction/project';
import type { FieldObjects } from './fieldObjects';
import { outlineObjects } from './FieldLines';
import type { FieldPreview } from './fieldPreview';
import { GROUND_ORDER } from './groundOrder';
import { toneOf } from './ribbons';
import { useRibbonMesh } from './useRibbonMesh';

const usePeople = (people: WorldPeople): readonly WorldPerson[] => useSyncExternalStore(people.subscribe, people.read, people.read);

export function PeopleCursors({ bus, people }: { bus: StageBus; people: WorldPeople }) {
    const pointing = usePeople(people).filter((person) => person.at);
    const els = useRef(new Map<string, HTMLDivElement>());
    useStageFrame(bus, (projector) => {
        for (const { id, at } of pointing) {
            const el = els.current.get(id), spot = at && screenOf(projector, [at.x * U, 0, at.z * U]);
            if (!el) continue;
            el.hidden = !spot;
            if (spot) el.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px)`;
        }
    });
    return <>{pointing.map(({ id, name, colour }) => <div key={id} className="aw-field-person" data-person={id} aria-hidden="true" hidden style={{ color: colour }}
        ref={(el) => { if (el) els.current.set(id, el); else els.current.delete(id); }}><i /><b>{name}</b></div>)}</>;
}

export function PeopleSelections({ people, objects, preview }: { people: WorldPeople; objects: FieldObjects; preview: FieldPreview }) {
    const all = usePeople(people);
    // What is ringed changes far less often than where somebody points.
    const key = JSON.stringify(all.map(({ colour, selected }) => [colour, selected]));
    const mesh = useRibbonMesh((ribbons) => {
        for (const { colour, selected } of all) outlineObjects(ribbons, selected, objects, preview.state, toneOf(colour));
    }, [key, objects], GROUND_ORDER.person, preview);
    return <primitive object={mesh} />;
}
