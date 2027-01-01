import { useCallback, useEffect, useRef, useState } from 'react';
import { onIntent, type InitData } from '../bridge/vscodeBridge';
import type { ObjectPlace } from './worldPlaceRows';
import type { WorldPlacePorts } from './useWorldPlaces';

const NO_OBJECTS: ObjectPlace[] = [];

/**
 * The objects of the session the World shows, only to be seen: what stands while the session's own board is on its way, or cannot be
 * drawn. They are cleared only when that session (or the account it is read with) changes: every other `init` push, and a refresh that
 * fails, leaves the last ones standing. While the board is up (`rest`) nothing is read, and once it goes they are read again.
 */
export function useCanvasPlaces(init: InitData, { loadObjects }: Pick<WorldPlacePorts, 'loadObjects'>, openedSessionId?: string) {
  const [objects, setObjects] = useState(NO_OBJECTS);
  const [failed, setFailed] = useState(false);
  const latest = useRef(init);
  latest.current = init;
  const reload = useRef<() => void>(() => undefined);
  const resting = useRef(false);
  const id = openedSessionId ?? init.session?.id;
  const durable = openedSessionId !== undefined || init.session?.durable !== false;
  // A board on this device does not depend on who is signed in.
  const account = durable ? `${init.signedIn}|${init.tenantId}|${init.baseUrl}` : '';
  useEffect(() => {
    setObjects(NO_OBJECTS);
    setFailed(false);
    if (id === undefined) return undefined;
    let generation = 0;
    const load = async () => {
      const mine = ++generation;
      try {
        const next = await loadObjects(latest.current, { id, durable });
        if (mine === generation) { setObjects(next.objects); setFailed(false); }
      } catch (reason) {
        console.warn('[agent world] Could not load places', reason);
        if (mine === generation) setFailed(true);
      }
    };
    const refresh = () => { if (!resting.current) void load(); };
    reload.current = refresh;
    refresh();
    window.addEventListener('focus', refresh);
    const offIntent = onIntent(intent => { if (intent.kind === 'revalidate') refresh(); });
    return () => { generation++; reload.current = () => undefined; window.removeEventListener('focus', refresh); offIntent(); };
  }, [id, durable, account, loadObjects]);
  const rest = useCallback((now: boolean) => {
    if (resting.current === now) return;
    resting.current = now;
    reload.current();
  }, []);
  return { objects, failed, retry: useCallback(() => reload.current(), []), rest };
}
