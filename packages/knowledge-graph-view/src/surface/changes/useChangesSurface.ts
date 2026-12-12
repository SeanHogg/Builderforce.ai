/**
 * The Changes port, read once by the root: the set (re-read on every push), whether the sheet is the open panel, the picture's paint and the auto-open.
 * The chip, the sheet (through `ChangesPanelContext`) and the stage all read this one result, so they never disagree.
 *
 * The paint is the commit scrubber's own: a diff map `paintMarks` already understands (`changePaint`), held back while a comparison is open (its paint wins).
 */

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { DiffKind } from '../../compute/compare';
import { shouldAutoOpenChanges } from './autoOpen';
import { changePaint } from './changeModel';
import type { WorkingChange, WorkingChangeSet, WorkingChangesPort } from './types';

export const CHANGES_PANEL = 'changes';

export interface ChangesSurface {
    port: WorkingChangesPort;
    set: WorkingChangeSet | null;
    files: readonly WorkingChange[];
    /** The Changes sheet is the open tab. */
    open: boolean;
    /** The chip: opens the sheet, or returns to the Act tab when it is open. */
    toggle(): void;
    /** What the stage paints (edited shapes and the folders above them); null while the sheet is shut, a comparison is open or nothing is edited. */
    paint: ReadonlyMap<string, DiffKind> | null;
}

export interface ChangesSurfaceInput {
    /** The loaded root (a path is relative to it). */
    rootId: string | null;
    /** The surface's open panel id (null = the Act tab). */
    panel: string | null;
    setPanel(id: string | null): void;
    /** A knowledge review is planning, confirming or running. */
    reviewActive: boolean;
    /** A comparison (Before/After, a restructure, a picked commit) is open. */
    comparing: boolean;
}

const NO_FILES: readonly WorkingChange[] = Object.freeze([]);
const NEVER = () => () => undefined;

export function useChangesSurface(port: WorkingChangesPort | undefined, { rootId, panel, setPanel, reviewActive, comparing }: ChangesSurfaceInput): ChangesSurface | null {
    // The port's `current()` may build a new object on every call: the view re-reads it only when the port says it changed.
    const version = useRef(0);
    const subscribe = useMemo(() => (port ? (notify: () => void) => port.subscribe(() => { version.current += 1; notify(); }) : NEVER), [port]);
    const seen = useSyncExternalStore(subscribe, () => version.current, () => 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `seen` is the port's change count: it is what makes the set stale
    const set = useMemo(() => port?.current() ?? null, [port, seen]);
    const files = set?.files ?? NO_FILES;
    const open = panel === CHANGES_PANEL;

    // A rise of the write count opens the sheet when the column is on its default. The first set seen is the baseline: a view opened over old writes opens nothing.
    const previous = useRef<number | null>(null);
    const writes = set?.writes ?? 0;
    useEffect(() => {
        const before = previous.current;
        previous.current = writes;
        if (before !== null && shouldAutoOpenChanges({ previousWrites: before, writes, panel, reviewActive })) setPanel(CHANGES_PANEL);
    }, [writes]); // eslint-disable-line react-hooks/exhaustive-deps -- only a new count decides; the panel and the review are read as they are then

    const toggle = useCallback(() => setPanel(open ? null : CHANGES_PANEL), [open, setPanel]);
    const paint = useMemo(() => (open && !comparing && rootId && files.length > 0 ? changePaint(rootId, files) : null), [open, comparing, rootId, files]);
    return useMemo(() => (port ? { port, set, files, open, toggle, paint } : null), [port, set, files, open, toggle, paint]);
}
