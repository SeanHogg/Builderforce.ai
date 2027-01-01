// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import type { WorldViewsPlace } from '@builderforce/knowledge-graph-view';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { createOptionalContext } from '../canvasSliceContext';
import { useLatestRef } from '../hooks/useLatestRef';
import { useMenuFocus } from '@/components/ui/useMenuFocus';
import styles from './worldToolsMenu.module.css';

/**
 * THE VIEWS MENU'S PLACE IN THE WORLD'S BAR. The World knows its views and draws their menu; the bar has the button. Between them
 * stands one element, kept for good: the World draws into it (`WorldSession.views`), and the bar shows it in a pop-up.
 */
interface WorldViewsSlot {
  mount: HTMLElement | null;
  /** Shows the menu: the bar's, while it is drawn. */
  open: (() => void) | null;
  offer: (open: (() => void) | null) => void;
}

const [SlotProvider, useWorldViewsSlot] = createOptionalContext<WorldViewsSlot>();

export function WorldViewsSlotProvider({ children }: { children: ReactNode }) {
  const [mount, setMount] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState<(() => void) | null>(null);
  useEffect(() => { setMount(document.createElement('div')); }, []);
  const offer = useCallback((next: (() => void) | null) => setOpen(() => next), []);
  const slot = useMemo(() => ({ mount, open, offer }), [mount, open, offer]);
  return <SlotProvider value={slot}>{children}</SlotProvider>;
}

/** What the World is handed. Undefined where there is no bar to hold its views: they then stand on its right edge. */
export function useWorldViewsPlace(): WorldViewsPlace | undefined {
  const slot = useWorldViewsSlot();
  const mount = slot?.mount, open = slot?.open;
  return useMemo(() => (mount === undefined ? undefined : { mount, ...(open && { open }) }), [mount, open]);
}

/** The bar's side: is there a World to show the views of, and `show` is what opens them while the bar is drawn. */
export function useOfferWorldViews(drawn: boolean, show: () => void): boolean {
  const slot = useWorldViewsSlot();
  const offer = slot?.offer;
  const latest = useLatestRef(show);
  useEffect(() => {
    if (!offer || !drawn) return undefined;
    offer(() => latest.current());
    return () => offer(null);
  }, [offer, drawn, latest]);
  return slot !== null;
}

/** Holds the World's element while the menu is open. A pick closes the menu once the World has acted on it. */
function ViewsHolder({ mount, onPicked }: { mount: HTMLElement; onPicked: () => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const picked = useLatestRef(onPicked);
  useLayoutEffect(() => {
    const box = holder.current;
    if (!box) return undefined;
    box.append(mount);
    const pick = (event: MouseEvent) => { if (event.target instanceof Element && event.target.closest('button')) picked.current(); };
    box.addEventListener('click', pick);
    return () => { box.removeEventListener('click', pick); mount.remove(); };
  }, [mount, picked]);
  return <div ref={holder} />;
}

export function WorldViewsPopover({ open, anchorRef, onClose }: { open: boolean; anchorRef: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const t = useTranslations('agentWorldShell');
  const mount = useWorldViewsSlot()?.mount;
  const layer = useRef<HTMLDivElement | null>(null);
  useMenuFocus(open, layer, anchorRef, 'button:not(:disabled)', onClose);
  if (!mount) return null;
  return <AnchoredPopover open={open} anchorRef={anchorRef} layerRef={layer} onDismiss={onClose} placement="above" align="end"
    role="dialog" aria-label={t('views')} className={`${styles.menu} ${styles.views}`} data-testid="world-views-menu">
    <ViewsHolder mount={mount} onPicked={onClose} />
  </AnchoredPopover>;
}
