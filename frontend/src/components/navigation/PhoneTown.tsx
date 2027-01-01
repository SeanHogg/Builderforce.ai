import { useCallback, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AREA_ICONS, type Place } from '@/lib/navPlaces';
import { townNeeds } from './placeNeeds';
import { TownList } from './TownList';
import type { TownPlacesProps } from './TownPlaces';
import { VisitRow, type VisitDoor } from './TownRow';
import { focusLeft, useOpenMenu } from './useOpenMenu';

/**
 * A town in the phone's bar. Choosing it flies there, and choosing it again flies there again; the person being in it already, that
 * also stands its places and sessions over the bar, since nothing rests on a town or opens the full menu on a phone.
 * For an account with no World (`door.lists`) the first choice already does. Another page, or the keyboard going on to another item of
 * the bar, puts them away.
 */
export function PhoneTown({ places, here, onWorld, door, ...list }: Omit<TownPlacesProps, 'onNavigate'> & {
  places: readonly Place[];
  here: boolean;
  onWorld: boolean;
  door: VisitDoor;
}) {
  const t = useTranslations('nav');
  const { stage, needs } = list;
  const holder = useRef<HTMLDivElement | null>(null);
  const pathname = usePathname() || '';
  /** The page its list was asked for on. */
  const [askedAt, setAskedAt] = useState<string | null>(null);
  const listed = here && askedAt === pathname;
  // Gone from the town or the page, the list does not come back with it.
  if (askedAt !== null && !listed) setAskedAt(null);
  const close = useCallback(() => {
    const town = holder.current?.querySelector<HTMLElement>(':scope > .nav-item');
    // The keyboard was in the list that goes.
    if (document.activeElement !== town && holder.current?.contains(document.activeElement)) town?.focus();
    setAskedAt(null);
  }, []);
  useOpenMenu(holder, listed, close);
  const label = t(`stage.${stage}`);
  /** What choosing it shows is its list. */
  const lists = door.lists || (here && onWorld);

  return (
    <div ref={holder} className="nav-stage" data-stage={stage} onBlur={(event) => { if (listed && focusLeft(event)) setAskedAt(null); }}>
      <VisitRow
        town={stage}
        icon={AREA_ICONS[stage]}
        label={label}
        here={here}
        count={townNeeds(needs, places, stage)}
        listed={lists ? listed : undefined}
        door={{ ...door, choose: (town) => { setAskedAt(lists && !listed ? pathname : null); door.choose(town); } }}
      />
      {listed && <TownList label={label} docked {...list} onNavigate={close} />}
    </div>
  );
}
