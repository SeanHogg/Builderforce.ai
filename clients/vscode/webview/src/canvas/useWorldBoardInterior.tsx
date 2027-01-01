/**
 * Inside a board's objects, in the editor's World: the web canvas's drill-in and field editors (`useInteriorSource`,
 * `anatomyFieldEditor`) over a board this webview read but does not have open, so a change is saved per object.
 */
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import type { InteriorSource } from '@builderforce/knowledge-graph-view';
import shellStyles from '@/components/creation-canvas/CreationCanvas.module.css';
import { anatomyFieldEditor } from '@/components/creation-canvas/interior/AnatomyFieldEditor';
import { useInteriorSource, type InteriorPlaces } from '@/components/creation-canvas/interior/useInteriorSource';
import type { CanvasGraph } from '@/lib/objectAnatomy';
import { requireToken } from '../bridge/workspaceToken';
import { boardObjectWriter, type BoardTarget } from './saveBoardObject';
import { createBoardEdits, type BoardEditsState } from './worldBoardEdits';

/** A session's board as the World read it, and where its objects are saved. */
export type WorldBoardGraph = CanvasGraph & { target: BoardTarget };

export const CANVAS_PLACE = 'canvas:';
export const placeIdOf = (objectId: string) => `${CANVAS_PLACE}${objectId}`;
const objectIdOf = (placeId: string) => (placeId.startsWith(CANVAS_PLACE) ? placeId.slice(CANVAS_PLACE.length) : null);
/** Only an object on the board is gone into: this host's own pages share the prefix, and `useInteriorSource` finds none for them. */
const PLACES: InteriorPlaces = { objectOf: objectIdOf, placeOf: placeIdOf };
const NO_BOARD: CanvasGraph = { nodes: [], edges: [] };
const NO_EDITS: BoardEditsState = { fields: {}, failed: new Set() };
const nothing = () => () => undefined;
const noEdits = () => NO_EDITS;

const savedListeners = new Set<() => void>();
/** Told when an object changed in the World is on its board, which the World then reads again. */
export function onWorldBoardSaved(listener: () => void): () => void {
  savedListeners.add(listener);
  return () => { savedListeners.delete(listener); };
}
const announceSaved = () => { for (const listener of savedListeners) listener(); };

export function useWorldBoardInterior(board: WorldBoardGraph | undefined, { signedIn, projectId }: { signedIn: boolean; projectId: number | null }): InteriorSource {
  const t = useTranslations('creationCanvas');
  const target = board?.target;
  // One set of edits per board, kept while that board is read again: its first read is what the writer starts from.
  const boardKey = target ? `${target.local}:${target.sessionId}` : null;
  const edits = useMemo(() => (target ? createBoardEdits(boardObjectWriter(target), announceSaved) : null), [boardKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { edits?.reread(); }, [edits, board]);
  // Leaving the board, or the World, saves what was still being typed.
  useEffect(() => () => { void edits?.flush(); }, [edits]);
  const { fields, failed } = useSyncExternalStore(edits?.subscribe ?? nothing, edits?.state ?? noEdits, noEdits);

  const graph = useMemo<CanvasGraph>(() => (board ? {
    edges: board.edges,
    nodes: board.nodes.map((node) => (fields[node.id] ? { ...node, data: { ...node.data, ...fields[node.id] } } : node)),
  } : NO_BOARD), [board, fields]);

  const editable = !!target?.editable && (target.local || signedIn);
  const editor = useCallback<NonNullable<InteriorSource['editor']>>((placeId, name, label) => {
    const node = edits && graph.nodes.find(({ id }) => id === objectIdOf(placeId));
    const field = node && anatomyFieldEditor(node.data, name, label, (patch) => edits.edit(node.id, patch));
    return field ? <>
      {field}
      {failed.has(node.id) ? <p role="alert">{t('noticeSaveFailed')}{' '}
        <button type="button" className="aw-btn" onClick={() => edits.retry(node.id)}>{t('retry')}</button></p> : null}
    </> : null;
  }, [edits, graph, failed, t]);

  return useInteriorSource({
    graph, places: PLACES, projectId, account: signedIn ? requireToken : null,
    editor: editable ? editor : undefined, themeClass: shellStyles.canvasPortal,
  });
}
