import { useCallback, useEffect, useRef, useState } from 'react';
import { onIntent, type InitData } from '../bridge/vscodeBridge';
import type { WorldBoard, WorldPlacePorts } from './useWorldPlaces';

const EMPTY_BOARD: WorldBoard = { objects: [] };

/**
 * The objects of the session the World shows. They are cleared only when that session (or the account it is read with) changes:
 * every other `init` push, and a refresh that fails, leaves the last board standing, so nobody is put out of an object they are in.
 */
export function useCanvasPlaces(init: InitData, { loadObjects, onBoardSaved }: WorldPlacePorts, openedSessionId?: string) {
  const [board, setBoard] = useState<WorldBoard>(EMPTY_BOARD);
  const [failed, setFailed] = useState(false);
  const latest = useRef(init);
  latest.current = init;
  const reload = useRef<() => void>(() => undefined);
  const id = openedSessionId ?? init.session?.id;
  const durable = openedSessionId !== undefined || init.session?.durable !== false;
  // A board on this device does not depend on who is signed in.
  const account = durable ? `${init.signedIn}|${init.tenantId}|${init.baseUrl}` : '';
  useEffect(() => {
    setBoard(EMPTY_BOARD);
    setFailed(false);
    if (id === undefined) return undefined;
    let generation = 0;
    const load = async () => {
      const mine = ++generation;
      try {
        const next = await loadObjects(latest.current, { id, durable });
        if (mine === generation) { setBoard(next); setFailed(false); }
      } catch (reason) {
        console.warn('[agent world] Could not load places', reason);
        if (mine === generation) setFailed(true);
      }
    };
    const refresh = () => void load();
    reload.current = refresh;
    refresh();
    window.addEventListener('focus', refresh);
    const offIntent = onIntent(intent => { if (intent.kind === 'revalidate') refresh(); });
    const offSaved = onBoardSaved?.(refresh);
    return () => { generation++; reload.current = () => undefined; window.removeEventListener('focus', refresh); offIntent(); offSaved?.(); };
  }, [id, durable, account, loadObjects, onBoardSaved]);
  return { ...board, failed, retry: useCallback(() => reload.current(), []) };
}
