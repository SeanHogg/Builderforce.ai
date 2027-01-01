import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';

export interface ReturnPath {
  path: string;
  /** For the link that carries it: the address is read again as the link is pressed. Nothing tells a component that the query changed
   * under it, and one that has not drawn since would lead to the board that was open then. */
  press: { onPointerDown(): void; onKeyDown(): void };
}

/**
 * The page a sign-in or sign-up leads back to, with its query: `/create/local?board=…` names its board only there. The server has no
 * query to read, so the first frame is the path alone; `useSearchParams` would make every prerendered page that offers an account wait.
 */
export function useReturnPath(): ReturnPath {
  const pathname = usePathname() || '';
  const [search, setSearch] = useState('');
  // After every render, not once: the query can change under the same path.
  const read = useCallback(() => setSearch(window.location.search), []);
  useEffect(read);
  const press = useMemo(() => ({ onPointerDown: read, onKeyDown: read }), [read]);
  return { path: pathname + search, press };
}
