import { useTranslations } from 'next-intl';
import { ActivePlace } from '@/components/shell/ActivePlace';
import type { ActivePlace as ActivePlaceModel } from '@/lib/navPlaces';
import { AccountSeat } from './navigation/AccountSeat';
import { PhoneTown } from './navigation/PhoneTown';
import { VisitRow } from './navigation/TownRow';
import { useTowns } from './navigation/useTowns';

function Towns({ active }: { active: ActivePlaceModel }) {
  const t = useTranslations('nav');
  const { onWorld, wholeWorld, current, worldDoor, door, towns, places, needs } = useTowns(active);
  return (
    <>
      {worldDoor && <VisitRow town={null} icon="globe" label={t('rail.world')} here={current === null} isPage={wholeWorld} door={worldDoor} />}
      {towns.map(({ stage, rows }) => (
        <PhoneTown key={stage} stage={stage} rows={rows} places={places} active={active} needs={needs} here={current === stage} onWorld={onWorld} door={door} />
      ))}
    </>
  );
}

/**
 * THE MENU ON A PHONE (the design's `nav` under 700px), the same signed in or not and on every page: the World, its five towns and
 * Account, in the rail's own rows; without the World for an account that may not open it. Hidden from 768px up, where the rail stands (globals.css).
 */
export default function MobileBottomNav() {
  const t = useTranslations('nav');
  return (
    <nav className="mobile-bottom-nav" data-testid="phone-bar" aria-label={t('primaryAria')}>
      <ActivePlace>{(active) => <Towns active={active} />}</ActivePlace>
      <AccountSeat variant="bar" />
    </nav>
  );
}
