import { useTranslations } from 'next-intl';
import { ActivePlace } from '@/components/shell/ActivePlace';
import type { ActivePlace as ActivePlaceModel } from '@/lib/navPlaces';
import { TownRow, VisitRow } from './TownRow';
import { putOpenMenuAway } from './useOpenMenu';
import { useTowns } from './useTowns';

interface NavAreasProps {
  /** The icon rail. */
  collapsed: boolean;
  onNavigate?: (() => void) | undefined;
}

/**
 * The World and its five towns (Idea, Make, Run, Measure, Reach). Choosing one flies the World's camera there, going to the
 * World first when a page is open; it never opens a list page. The current town lists its places, and a place opens its page
 * over the World. What a town holds, and what this account may use, is `lib/navPlaces.ts`.
 */
export function NavAreas({ collapsed, onNavigate }: NavAreasProps) {
  return (
    <div className="nav-section">
      <ActivePlace>{(active) => <Towns active={active} narrow={collapsed} onNavigate={onNavigate} />}</ActivePlace>
    </div>
  );
}

function Towns({ active, narrow, onNavigate }: { active: ActivePlaceModel; narrow: boolean; onNavigate: (() => void) | undefined }) {
  const t = useTranslations('nav');
  const { current, wholeWorld, worldDoor, door, towns, places, needs } = useTowns(active);
  return (
    <>
      {worldDoor && (
        <VisitRow
          town={null}
          icon="globe"
          label={t('rail.world')}
          here={current === null}
          isPage={wholeWorld}
          door={{ href: worldDoor.href, choose: (town) => { putOpenMenuAway();worldDoor.choose(town); onNavigate?.(); } }}
        />
      )}
      {towns.map(({ stage, rows }) => (
        <TownRow
          key={stage}
          stage={stage}
          rows={rows}
          places={places}
          active={active}
          needs={needs}
          here={current === stage}
          narrow={narrow}
          door={door}
          onNavigate={onNavigate}
        />
      ))}
    </>
  );
}
