import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import type { Town } from '@/lib/canvas/worldTown';
import { AREA_ICONS, type Place } from '@/lib/navPlaces';
import { townKey, WORLD_KEY } from '@/lib/shellKeys';
import { NeedsCount } from './NavRow';
import { townNeeds } from './placeNeeds';
import { TownPlaces, type TownPlacesProps } from './TownPlaces';
import { useTownFlyout } from './useTownFlyout';

/** How a choice reaches the World: a flight where it is on screen, the way to it (then the flight) from a page. */
export interface VisitDoor {
  /** Null ⇒ nothing to open: the choice is made where the person stands. */
  href: string | null;
  choose(town: Town): void;
}

/** World, or one of its towns: a button over the World, a link to it from a page. */
export function VisitRow({ town, icon, label, here, count = 0, door }: {
  town: Town;
  icon: string;
  label: string;
  here: boolean;
  count?: number;
  door: VisitDoor;
}) {
  const shared = {
    className: `nav-item${here ? ' active' : ''}`,
    'aria-current': here ? 'true' as const : undefined,
    title: label,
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

/** One town: choosing it flies there; where the person is lists its places, under it in the open menu, beside it on the rail. */
export function TownRow({ places, here, narrow, door, ...list }: TownPlacesProps & {
  places: readonly Place[];
  here: boolean;
  /** The icon rail: its places stand beside it while it is pointed at. */
  narrow: boolean;
  door: VisitDoor;
}) {
  const t = useTranslations('nav');
  const { stage, rows, needs } = list;
  const flyout = useTownFlyout(narrow);
  const label = t(`stage.${stage}`);
  const choose = (town: Town) => { flyout.close(); door.choose(town); };

  return (
    <div className="nav-stage" data-stage={stage} {...(narrow && flyout.holder)}>
      <VisitRow town={stage} icon={AREA_ICONS[stage]} label={label} here={here} count={townNeeds(needs, places, stage)} door={{ ...door, choose }} />
      {!narrow && here && (
        <div className="nav-stage__rows" role="group" aria-label={label}><TownPlaces {...list} /></div>
      )}
      {flyout.open && (
        <div ref={flyout.place} className="nav-flyout" role="group" aria-label={label}>
          <p className="nav-flyout__head">{label}<small>{t('rail.placeCount', { count: rows.length })}</small></p>
          <TownPlaces {...list} />
        </div>
      )}
    </div>
  );
}
