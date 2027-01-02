/**
 * In the World the 3D stage is the ground's, and a project's city only stands on it: while the next project's graph is read, or where
 * it has none, the stage that is up draws on over no city (`EMPTY_GRAPH`), with the towns, the sessions and the camera as they were.
 * Before any graph was drawn there is no stage to keep: the shell's empty lot stands there.
 */
import { useLayoutEffect, useRef } from 'react';

/** `onStage`: the view on show is drawn by the 3D stage, and it did not fall back. */
export function useKeptStage(inWorld: boolean, hasGraph: boolean, onStage: boolean): boolean {
    const up = useRef(false);
    const kept = inWorld && !hasGraph && onStage && up.current;
    useLayoutEffect(() => { up.current = onStage && (hasGraph || kept); }, [hasGraph, kept, onStage]);
    return kept;
}
