/**
 * The object a LENS opens on arrival (the Media lens's video, opened in the timeline).
 *
 * No 'use client' directive: a hook, imported only from inside the `CreationCanvas`
 * client boundary (the same rule `useCanvasEntryApp.ts` states).
 *
 * Mirrors `useCanvasEntryApp`: a pure decision plus a hook that acts once per entry, never
 * against the starter seed that precedes the loaded board. A board that has the object
 * opens it; one that has none gets one only if the viewer may edit — a viewer stays on the
 * board, with no create and no error.
 */
import { useEffect, useMemo, useRef } from 'react';
import type { CanvasLensEntryObject } from '@/lib/canvasLens';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { useCanvasBoard } from '../canvasBoardContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

export interface EntryObjectFacts {
  entry: CanvasLensEntryObject | null;
  /** The loaded board is on screen. */
  boardLoaded: boolean;
  /** The viewer may add objects to this board. */
  canEdit: boolean;
  /** The first object of the entry kind already on the board. */
  existingId: string | null;
}

/** The decision, pure: open an existing object, or create one, or do nothing. */
export function entryObjectDecision(facts: EntryObjectFacts): { open: string | null; create: boolean } {
  if (!facts.entry || !facts.boardLoaded) return { open: null, create: false };
  if (facts.existingId) return { open: facts.existingId, create: false };
  return { open: null, create: facts.canEdit };
}

/** The board and the viewer's role (`canEdit`) are READ from their providers. */
export interface UseCanvasEntryObjectDeps {
  entry: CanvasLensEntryObject | null;
  boardLoaded: boolean;
  openObject: (surface: CanvasSurfaceId, objectId: string) => void;
  /** Creates an object of the kind and returns its node id. */
  createObject: (kind: CanvasLensEntryObject['kind']) => string;
}

export function useCanvasEntryObject({ entry, boardLoaded, openObject, createObject }: UseCanvasEntryObjectDeps): void {
  const { nodes } = useCanvasBoard();
  const { canEdit } = useCanvasSessionFacts();
  // Keyed by kind, so re-entering the lens after a route change applies again.
  const appliedKindRef = useRef<string | null>(null);
  const kind = entry?.kind ?? null;
  const existingId = useMemo(() => (kind ? nodes.find((node) => node.data.kind === kind)?.id ?? null : null), [kind, nodes]);

  useEffect(() => {
    if (!kind) { appliedKindRef.current = null; return; }
    if (appliedKindRef.current === kind || !entry) return;
    const { open, create } = entryObjectDecision({ entry, boardLoaded, canEdit, existingId });
    const id = open ?? (create ? createObject(entry.kind) : null);
    if (!id) return;
    appliedKindRef.current = kind;
    openObject(entry.surface, id);
  }, [boardLoaded, canEdit, createObject, entry, existingId, kind, openObject]);
}
