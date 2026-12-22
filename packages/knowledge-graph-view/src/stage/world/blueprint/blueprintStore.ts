/**
 * The diagram on show in the world, per stage (keyed by its bus): the stage host sets it, the world's blueprint sheet
 * (`BlueprintSheet`) reads it. A diagram in the world is a flat blueprint on the ground (mockup spec 4.5 A, M:2315), never
 * a second scene in place of the city.
 */
import { useEffect, useState } from 'react';
import type { Diagram } from '../../../surface/diagrams/model';
import type { DiagramId } from '../../../surface/diagrams/catalog';
import type { BlueprintKind } from '../../../surface/diagrams/families';
import type { StageBus } from '../../anchor/stageBus';

export interface BlueprintState {
    id: DiagramId;
    /** How the sheet is drawn (its painter). */
    kind: BlueprintKind;
    /** The sheet's title block, localized by the host: the family and name, then the district it lies on. */
    title: string;
    subtitle: string;
    /** The localized "+N more" when the painter caps the nodes (`blueprintHidden`); absent when every node is drawn. */
    more?: string | undefined;
    model: Diagram;
    /** The mark key it lies beside (the pick); null ⇒ the centre of what is placed. */
    anchor: string | null;
}

interface Entry { value: BlueprintState | null; fns: Set<(value: BlueprintState | null) => void> }
const STORE = new WeakMap<StageBus, Entry>();

const entryOf = (bus: StageBus): Entry => {
    let entry = STORE.get(bus);
    if (!entry) { entry = { value: null, fns: new Set() }; STORE.set(bus, entry); }
    return entry;
};

export function setBlueprint(bus: StageBus, value: BlueprintState | null): void {
    const entry = entryOf(bus);
    if (entry.value === value) return;
    entry.value = value;
    for (const fn of entry.fns) fn(value);
    bus.invalidate();
}

export function getBlueprint(bus: StageBus): BlueprintState | null {
    return STORE.get(bus)?.value ?? null;
}

/** The blueprint on show on `bus`, following its changes; null without a bus. */
export function useBlueprint(bus: StageBus | null): BlueprintState | null {
    const [value, setValue] = useState<BlueprintState | null>(() => (bus ? getBlueprint(bus) : null));
    useEffect(() => {
        if (!bus) { setValue(null); return undefined; }
        const entry = entryOf(bus);
        setValue(entry.value);
        entry.fns.add(setValue);
        return () => { entry.fns.delete(setValue); };
    }, [bus]);
    return value;
}
