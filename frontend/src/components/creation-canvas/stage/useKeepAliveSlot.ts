/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

/** Above the slide-out panel (9998 / 9999) so the kept-alive host is drawn over its empty slot. */
const HOST_Z_INDEX = '10000';

/**
 * A DOM home for content that must outlive the panel it is shown in.
 *
 * The object panel is a `SlideOutPanel`, which unmounts its children when it closes — and a
 * site's workspace owns its run, so unmounting it would stop the site. The workspace is
 * therefore rendered (through a portal) into `host`, an element React does not manage.
 *
 * `host` lives in ONE parent for its whole life — the element `parkRef` marks. It is NEVER
 * re-parented: moving an `<iframe>` between DOM parents reloads its document and loses the
 * page's state. Panel, full screen and closed are expressed purely through CSS on the host:
 * while a slot (`slotRef`) is mounted the host is `position: fixed` over that slot's rect
 * (the panel's slot, or the full-screen layer's slot, which fills the viewport); with no slot
 * the host is `display: none`, which keeps its document alive. Nothing in the workspace's
 * React tree remounts, so the site keeps running.
 */
export function useKeepAliveSlot(hostClassName: string): {
  host: HTMLDivElement | null;
  parkRef: (element: HTMLElement | null) => void;
  slotRef: (element: HTMLElement | null) => void;
} {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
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

  const slotRef = useCallback((element: HTMLElement | null) => { setSlot(element); }, []);

  // Panel / full screen / closed — CSS on the host only.
  useEffect(() => {
    if (!host) return undefined;
    if (!slot) { host.style.display = 'none'; return undefined; }
    let last = '';
    const follow = () => {
      const rect = slot.getBoundingClientRect();
      const key = `${rect.left}|${rect.top}|${rect.width}|${rect.height}`;
      if (key === last) return;
      last = key;
      host.style.cssText = `position:fixed;z-index:${HOST_Z_INDEX};display:flex;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;`;
    };
    follow();
    // Event-driven, never a frame loop: the slot's size, any scroll or window resize, and the end of the panel's slide-in.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(follow);
    observer?.observe(slot);
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);
    window.addEventListener('transitionend', follow, true);
    window.addEventListener('animationend', follow, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('transitionend', follow, true);
      window.removeEventListener('animationend', follow, true);
    };
  }, [host, slot]);

  return { host, parkRef, slotRef };
}
