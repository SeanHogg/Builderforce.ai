/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFollowSlot } from './useFollowSlot';

/**
 * A DOM home for content that must outlive the panel it is shown in.
 *
 * The object panel (the shared World's `ObjectPanel`) unmounts its page frame when it closes — and a
 * site's workspace owns its run, so unmounting it would stop the site. The workspace is
 * therefore rendered (through a portal) into `host`, an element React does not manage.
 *
 * `host` lives in ONE parent for its whole life — the element `parkRef` marks. It is NEVER
 * re-parented: moving an `<iframe>` between DOM parents reloads its document and loses the
 * page's state. Panel, full screen and closed are expressed purely through CSS on the host:
 * while a `slot` is mounted the host is `position: fixed` over that slot's rect (the panel's
 * page frame, `ObjectViewModel.bodySlot`, in the panel or full screen); with no slot
 * the host is `display: none`, which keeps its document alive. Nothing in the workspace's
 * React tree remounts, so the site keeps running.
 */
export function useKeepAliveSlot(hostClassName: string, slot: HTMLElement | null): {
  host: HTMLDivElement | null;
  parkRef: (element: HTMLElement | null) => void;
} {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const park = useRef<HTMLElement | null>(null);

  // Created on the client only — there is no document to make it in while rendering on the server.
  useEffect(() => {
    const element = document.createElement('div');
    element.className = hostClassName;
    element.style.display = 'none';
    setHost(element);
    return () => { element.remove(); };
  }, [hostClassName]);

  // Appended once, to the one parent it keeps; never moved afterwards.
  const parkRef = useCallback((element: HTMLElement | null) => {
    park.current = element;
    if (element && host && host.parentNode !== element) element.appendChild(host);
  }, [host]);

  // Panel / full screen / closed — CSS on the host only (`useFollowSlot`); with no slot it is hidden, its document kept alive.
  useFollowSlot(host, slot, 'hide');

  return { host, parkRef };
}
