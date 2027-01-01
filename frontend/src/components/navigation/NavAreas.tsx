import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ActivePlace } from '@/components/shell/ActivePlace';
import { leftPage, useCurrentTown, visitTown, type Town } from '@/lib/canvas/worldTown';
import { useNavPlaces } from '@/lib/destinations/useNavPlaces';
import { ARC_STAGES } from '@/lib/navGroups';
import { railRows, type ActivePlace as ActivePlaceModel } from '@/lib/navPlaces';
import { usePlaceNeeds } from './placeNeeds';
import { TownRow, VisitRow, type VisitDoor } from './TownRow';
import { useWorldDoor } from './useWorldDoor';

interface NavAreasProps {
  /** The icon rail. */
  collapsed: boolean;
  /** The phone's drawer: a full menu whatever the rail is, and it closes as soon as the page changes. */
  drawer?: boolean;
  onNavigate?: (() => void) | undefined;
}

/**
 * The World and its five towns (Idea, Make, Run, Measure, Reach). Choosing one flies the World's camera there, going to the
 * World first when a page is open; it never opens a list page. The current town lists its places, and a place opens its page
 * over the World. What a town holds, and what this account may use, is `lib/navPlaces.ts`.
 */
export function NavAreas({ collapsed, drawer = false, onNavigate }: NavAreasProps) {
  return (
    <div className="nav-section">
      <ActivePlace>{(active) => <Towns active={active} narrow={collapsed && !drawer} drawer={drawer} onNavigate={onNavigate} />}</ActivePlace>
    </div>
  );
}

function Towns({ active, narrow, drawer, onNavigate }: { active: ActivePlaceModel; narrow: boolean; drawer: boolean; onNavigate: (() => void) | undefined }) {
  const t = useTranslations('nav');
  const pathname = usePathname() || '';
  const { groups, places } = useNavPlaces();
  const needs = usePlaceNeeds(groups, places);
  const world = useWorldDoor();
  const pageStage = ARC_STAGES.find((stage) => stage === active.place?.stage);
  const current = useCurrentTown(pathname, world.onWorld, pageStage);
  useEffect(() => () => leftPage(pathname), [pathname]);

  // In the drawer a town lists its places where the person stands: opening the World would close the drawer over them.
  const doorTo = (stays: boolean): VisitDoor => ({
    href: world.onWorld || stays ? null : world.href,
    choose: (town: Town) => visitTown(town, world.onWorld || stays ? pathname : world.href),
  });
  const worldDoor = doorTo(false);

  return (
    <>
      <VisitRow
        town={null}
        icon="globe"
        label={t('rail.world')}
        here={current === null}
        door={{ ...worldDoor, choose: (town) => { worldDoor.choose(town); onNavigate?.(); } }}
      />
      {ARC_STAGES.map((stage) => {
        const rows = railRows(places, stage);
        // A town this account has nothing in is not there; a place it cannot open yet is, dimmed.
        return rows.length === 0 ? null : (
          <TownRow
            key={stage}
            stage={stage}
            rows={rows}
            places={places}
            active={active}
            needs={needs}
            here={current === stage}
            narrow={narrow}
            door={doorTo(drawer)}
            onNavigate={onNavigate}
          />
        );
      })}
    </>
  );
}
