/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * A DOM home for content that must outlive the panel it is shown in.
 *
 * The object panel is a `SlideOutPanel`, which unmounts its children when it closes — and a
 * site's workspace owns its run, so unmounting it would stop the site. The workspace is
 * therefore rendered (through a portal) into `host`, an element React does not manage. While
 * the panel is open `slotRef` marks where `host` is shown; when the panel closes the slot
 * goes away and `host` is parked, hidden, in the element `parkRef` marks. Nothing in the
 * workspace's React tree remounts, so the site keeps running and "closing the panel" only
 * returns the reader to the world.
 */
export function useKeepAliveSlot(hostClassName: string): {
  host: HTMLDivElement | null;
  parkRef: (element: HTMLElement | null) => void;
  slotRef: (element: HTMLElement | null) => void;
} {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const park = useRef<HTMLElement | null>(null);

  // Created on the client only — there is no document to make it in while rendering on the server.
  useEffect(() => {
    const element = document.createElement('div');
    element.className = hostClassName;
    setHost(element);
    return () => { element.remove(); };
  }, [hostClassName]);

  const parkRef = useCallback((element: HTMLElement | null) => {
    park.current = element;
    if (element && host && !host.parentElement) element.appendChild(host);
  }, [host]);

  const slotRef = useCallback((element: HTMLElement | null) => {
    if (!host) return;
    (element ?? park.current)?.appendChild(host);
  }, [host]);

  return { host, parkRef, slotRef };
}
