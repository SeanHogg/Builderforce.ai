/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback } from 'react';
import { useCanvasSync } from '../canvasRuntimeContext';

/** A board object's rename, for the object panel's title; undefined where it cannot be renamed. */
export type ObjectRenameFor = (nodeId: string | null | undefined) => ((title: string) => void) | undefined;

/**
 * THE rename of a board object opened in the World's object panel: through the board's one card writer, and only where cards
 * can be edited (a viewer or read-only share gets no rename, so the title stays plain). Callers memoize the returned handler
 * on their node id where a stable reference matters.
 */
export function useObjectRename(): ObjectRenameFor {
  const { cardsEditable, updateNodeData } = useCanvasSync();
  return useCallback<ObjectRenameFor>(
    (nodeId) => (cardsEditable && nodeId ? (title: string) => updateNodeData(nodeId, { title }) : undefined),
    [cardsEditable, updateNodeData],
  );
}
