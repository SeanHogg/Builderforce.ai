/**
 * Which stages are drawing inside a World shell. Every `Stage` (bar the empty lot's own) registers while it is mounted; the
 * shell shows its empty lot only when none has. Registration is the shell's alone and never depends on agent activity:
 * a host with no run (the web Canvas with no world state) still has its code city counted, so the lot never covers it.
 */

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';

export interface StageRegistry {
    /** A stage is drawing; the returned function is its unregister. */
    register(): () => void;
}

/** Null outside a World shell: a stage there registers with no one. */
export const StageRegistryContext = createContext<StageRegistry | null>(null);

/**
 * Counts the caller as a stage while it is mounted and `active`, from its first commit (a layout effect). A stage host calls it
 * for its whole life, so its renderer still being made and its List fallback are never covered by the lot either.
 */
export function useRegisterStage(active: boolean): void {
    const registry = useContext(StageRegistryContext);
    useLayoutEffect(() => (active ? registry?.register() : undefined), [active, registry]);
}

/** The shell's registry, and whether it needs its empty lot: checked once, and no stage registered. */
export function useStageRegistry(): { registry: StageRegistry; needsLot: boolean } {
    const [count, setCount] = useState(0);
    const [checked, setChecked] = useState(false);
    // A stage (or its host) mounted on the shell's first commit registers in its layout effect, before this passive effect.
    useEffect(() => setChecked(true), []);
    const register = useCallback(() => {
        setCount(value => value + 1);
        return () => setCount(value => value - 1);
    }, []);
    const registry = useMemo(() => ({ register }), [register]);
    return { registry, needsLot: checked && count === 0 };
}
