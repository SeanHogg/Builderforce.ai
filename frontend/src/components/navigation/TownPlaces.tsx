import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';
import { useTranslations } from 'next-intl';
import { optionalSurface } from '@/components/recoverableSurface';
import { useAuth } from '@/lib/AuthContext';
import { hrefReachable } from '@/lib/destinations/useNavPlaces';
import type { ArcStage } from '@/lib/navGroups';
import { besideSessions, firstReachable, isActiveRow, type ActivePlace, type RailRow } from '@/lib/navPlaces';
import { useShownRoute } from '@/lib/canvas/worldAddress';
import { isStageRoute } from '@/lib/workbenchPolicy';
import { GroundRows } from './GroundRows';
import { NavRow, NeedsCount } from './NavRow';
import type { PlaceNeeds } from './placeNeeds';
import { SessionRows } from './SessionRows';

// Signed-in only, and it reads the workspace's installs: kept out of the first-paint closure.
const InstalledAppsNav = optionalSurface(() => dynamic(() => import('./InstalledAppsNav').then((m) => m.InstalledAppsNav), { ssr: false }));

export interface TownPlacesProps {
  stage: ArcStage;
  rows: readonly RailRow[];
  active: ActivePlace;
  needs: PlaceNeeds;
  onNavigate?: (() => void) | undefined;
}

/** A town's places as the registry lists them, each opening its page. */
function PlaceRows({ rows, active, needs, onNavigate }: TownPlacesProps) {
  const t = useTranslations('nav');
  const { isAuthenticated } = useAuth();
  // Whether a row is a door this visitor can walk through — asked of the routing
  // that renders the page. A local board is the product rather than a teaser, so
  // while one is open the whole rail stays live and a durable action owns the gate.
  const onBoard = isStageRoute(useShownRoute());
  const reachable = (href: string) => onBoard || hrefReachable(href, isAuthenticated);

  return rows.map((row) => {
    const target = firstReachable(row.views, reachable);
    const open = target !== undefined && reachable(target.href);
    return (
      <NavRow
        key={row.id}
        href={target?.href ?? ''}
        icon={row.icon}
        label={t(row.labelKey)}
        active={isActiveRow(row, active)}
        lockedHint={open ? undefined : t('stage.lockHint')}
        end={<NeedsCount count={needs.get(row.placeId) ?? 0} />}
        onNavigate={onNavigate}
      />
    );
  });
}

function IdeaPlaces(props: TownPlacesProps) {
  const hasSessions = props.rows.some((row) => row.placeId === 'sessions');
  return (
    <>
      {hasSessions && <SessionRows onNavigate={props.onNavigate} />}
      <PlaceRows {...props} rows={besideSessions(props.rows)} />
    </>
  );
}

function ReachPlaces(props: TownPlacesProps) {
  const { isAuthenticated } = useAuth();
  return (
    <>
      <PlaceRows {...props} />
      {isAuthenticated && <InstalledAppsNav onNavigate={props.onNavigate} />}
    </>
  );
}

/** The towns that list more than their registry places. */
const TOWN_LISTS: Partial<Record<ArcStage, ComponentType<TownPlacesProps>>> = { idea: IdeaPlaces, reach: ReachPlaces };

/** The places of one town: under it in the open menu, beside it on the narrow rail. */
export function TownPlaces(props: TownPlacesProps) {
  const List = TOWN_LISTS[props.stage] ?? PlaceRows;
  return <><GroundRows stage={props.stage} onNavigate={props.onNavigate} /><List {...props} /></>;
}
