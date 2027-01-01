/**
 * ONE selection, two readers: the host's (`WorldEditing.selected`, what its board, outline and shortcuts act on) and the stage's
 * pick (`worldSelection`, whose object has the action bar). One selected object is the stage's pick; several have no pick (the
 * host's own bar acts on them together); picking an object on the field selects it, and letting go lets the host's go too.
 */

import { useEffect, useRef } from 'react';
import type { WorldEditing } from '../../../viewSpec/worldEditing';
import type { StageBus } from '../../anchor/stageBus';
import { setWorldSelected, watchWorldSelected, worldSelectedOf } from '../../interaction/worldSelection';
import type { FieldObjects } from './fieldObjects';

/** `take`: a pick another gesture is waiting for (a connection's other end); true ⇒ it was taken and selects nothing. */
export function useFieldSelection(bus: StageBus, editing: WorldEditing, objects: FieldObjects, take: (id: string) => boolean): void {
    const latest = useRef({ editing, objects, take });
    latest.current = { editing, objects, take };
    const applying = useRef(false);

    useEffect(() => watchWorldSelected(bus, (key) => {
        const now = latest.current;
        if (applying.current) return;
        if (key !== null && now.objects.has(key)) {
            if (now.take(key)) return;
            if (now.editing.selected.length !== 1 || now.editing.selected[0] !== key) now.editing.select([key], 'only');
        } else if (now.editing.selected.length === 1) now.editing.select([], 'only');
    }), [bus]);

    const { selected } = editing;
    useEffect(() => {
        const one = selected.length === 1 && latest.current.objects.has(selected[0]!) ? selected[0]! : null;
        const picked = worldSelectedOf(bus);
        // Nothing of the field's is selected: a pick of something else (a building, an agent) is not the field's to drop.
        if (!one && (picked === null || !latest.current.objects.has(picked))) return;
        applying.current = true;
        setWorldSelected(bus, one);
        applying.current = false;
    }, [bus, selected]);
}
