/*
 * No `'use client'`: loaded only by the World page's client island.
 */
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { CANVAS_ALL_FILTER, CANVAS_LIBRARY_FILTER_PARAM, CANVAS_ROUTE, canvasLibraryPath } from '@/lib/canvas/canvasHost';
import { useWorldQuery } from '@/lib/canvas/placeOverWorld';

/**
 * A link to the library opens All sessions, over whatever tab was asked for before it. `CANVAS_ALL_FILTER` only says "open it", so it
 * leaves the address once it is done, and the same link asks again; the other filters stay, for the library to read.
 */
export function useLibraryAsked(open: () => void): void {
  const query = useWorldQuery(true);
  const filter = new URLSearchParams(query).get(CANVAS_LIBRARY_FILTER_PARAM);
  const router = useRouter();
  useEffect(() => {
    if (filter === null) return;
    open();
    if (filter !== CANVAS_ALL_FILTER || window.location.pathname !== CANVAS_ROUTE) return;
    const rest = new URLSearchParams(window.location.search);
    rest.delete(CANVAS_LIBRARY_FILTER_PARAM);
    router.replace(canvasLibraryPath(rest), { scroll: false });
  }, [filter, open, router]);
}
