import { useCallback, useLayoutEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { optionalSurface } from '@/components/recoverableSurface';
import { useReflow } from '@/components/ui/useReflow';
import { groundRows } from '@/lib/navPlaces';
import { useWorldFlight } from './flyToArea';
import { TownPlaces, type TownPlacesProps } from './TownPlaces';

// It reads the workspace's team: kept out of the first-paint closure, and loaded with the first list that opens.
const TownLead = optionalSurface(() => dynamic(() => import('./TownLead').then((m) => m.TownLead), { ssr: false }));

const MARGIN = 8;

/**
 * A town's places in a box of their own, under its name and the agent that leads it: beside it on the narrow rail, inside the
 * window, placed again as the rail scrolls or the list grows; or `docked`, where the stylesheet stands it over the phone's bar.
 */
export function TownList({ label, docked = false, ...list }: TownPlacesProps & { label: string; docked?: boolean }) {
  const t = useTranslations('nav.rail');
  const { noWorld } = useWorldFlight();
  const layer = useRef<HTMLDivElement | null>(null);
  const place = useCallback(() => {
    const box = layer.current;
    const town = box?.parentElement?.getBoundingClientRect();
    if (!box || !town) return;
    box.style.left = `${town.right + MARGIN}px`;
    box.style.top = `${Math.max(MARGIN, Math.min(window.innerHeight - box.offsetHeight - MARGIN, town.top))}px`;
  }, []);
  useLayoutEffect(() => { if (!docked) place(); }, [docked, place]);
  useReflow(layer, place, !docked);

  return (
    <div ref={layer} className="nav-flyout" role="group" aria-label={label}>
      <p className="nav-flyout__head">{label}<small>{t('placeCount', { count: list.rows.length + (noWorld ? 0 : groundRows(list.stage).length) })}</small></p>
      <p className="nav-flyout__lead"><TownLead stage={list.stage} /></p>
      <TownPlaces {...list} />
    </div>
  );
}
