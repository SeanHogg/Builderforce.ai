import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import type { Town } from '@/lib/canvas/worldTown';
import { AREA_ICONS, type Place } from '@/lib/navPlaces';
import { townKey, WORLD_KEY } from '@/lib/shellKeys';
import { usePhoneViewport } from '@/lib/usePhoneViewport';
import { NeedsCount } from './NavRow';
import { townNeeds } from './placeNeeds';
import { TownList } from './TownList';
import { TownPlaces, type TownPlacesProps } from './TownPlaces';
import { useTownFlyout } from './useTownFlyout';

/** How a choice reaches the World: a flight where it is on screen, the way to it (then the flight) from a page. */
export interface VisitDoor {
  /** Null ⇒ nothing to open: the choice is made where the person stands. */
  href: string | null;
  /** There is no World to fly to: choosing a town shows its places, and does nothing else. */
  lists?: boolean;
  choose(town: Town): void;
}

/** World, or one of its towns: a button over the World, a link to it from a page. */
export function VisitRow({ town, icon, label, here, isPage = false, count = 0, listed, door }: {
  town: Town;
  icon: string;
  label: string;
  here: boolean;
  /** The row's link is the page on screen. */
  isPage?: boolean;
  count?: number;
  /** Whether the town's places are on show; absent where choosing the row does not show them. */
  listed?: boolean | undefined;
  door: VisitDoor;
}) {
  const shared = {
    className: `nav-item${here ? ' active' : ''}`,
    'aria-current': here ? (isPage ? 'page' as const : 'true' as const) : undefined,
    title: label,
    'aria-expanded': listed,
    'aria-keyshortcuts': town === null ? WORLD_KEY : townKey(town),
    onClick: () => door.choose(town),
  };
  const body = (
    <>
      <span className="nav-item-icon"><Icon source={icon} size={21} /></span>
      <span className="nav-item-label">{label}</span>
      <NeedsCount count={count} />
    </>
  );
  return door.href === null
    ? <button type="button" {...shared}>{body}</button>
    : <Link href={door.href} {...shared}>{body}</Link>;
}

/** One town: choosing it flies there and lists its places, under it in the open menu, beside it on the rail. */
export function TownRow({ places, here, narrow, door, ...list }: TownPlacesProps & {
  places: readonly Place[];
  here: boolean;
  /** The icon rail: its places stand beside it once it is pressed, and while it is pointed at. */
  narrow: boolean;
  door: VisitDoor;
}) {
  const t = useTranslations('nav');
  const { stage, needs } = list;
  // The rail is not drawn there: the bar at the foot is.
  const phone = usePhoneViewport();
  const { open, close, show, toggle, holder } = useTownFlyout(narrow && !phone);
  const label = t(`stage.${stage}`);
  const choose = (town: Town) => { if (door.lists) toggle(); else show(); door.choose(town); };

  return (
    <div className="nav-stage" data-stage={stage} {...(narrow && holder)}>
      <VisitRow town={stage} icon={AREA_ICONS[stage]} label={label} here={here} count={townNeeds(needs, places, stage)} listed={narrow ? open : door.lists ? here : undefined} door={{ ...door, choose }} />
      {!narrow && here && (
        <div className="nav-stage__rows" role="group" aria-label={label}><TownPlaces {...list} /></div>
      )}
      {open && <TownList label={label} {...list} onNavigate={() => { close(); list.onNavigate?.(); }} />}
    </div>
  );
}
