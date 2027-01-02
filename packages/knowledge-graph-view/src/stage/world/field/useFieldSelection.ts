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

export function useFieldSelection(bus: StageBus, editing: WorldEditing, objects: FieldObjects): void {
    const latest = useRef({ editing, objects });
    latest.current = { editing, objects };
    const applying = useRef(false);

    useEffect(() => {
        const stop = watchWorldSelected(bus, (key) => {
            const now = latest.current;
            if (applying.current) return;
            if (key !== null && now.objects.has(key)) {
                if (now.editing.selected.length !== 1 || now.editing.selected[0] !== key) now.editing.select([key], 'only');
            } else if (now.editing.selected.length === 1) now.editing.select([], 'only');
        });
        return () => {
            stop();
            // The field goes and the stage stays (another session is entered): its pick goes with it, and the host keeps its selection.
            const picked = worldSelectedOf(bus);
            if (picked !== null && latest.current.objects.has(picked)) setWorldSelected(bus, null);
        };
    }, [bus]);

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
