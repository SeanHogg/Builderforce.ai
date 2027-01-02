import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { AreaLead } from '@builderforce/agent-world/stage';
import type { TownHue, TownId, WorldTown, WorldTownPlace } from '@builderforce/knowledge-graph-view';
import { townNeeds, usePlaceNeeds, type PlaceNeeds } from '@/components/navigation/placeNeeds';
import { useNewCanvas } from '@/components/navigation/useNewCanvas';
import { askForAccount } from '@/domains/guest/application/guestWall';
import { useOptionalAuth } from '@/lib/AuthContext';
import { hrefReachable, useNavPlaces } from '@/lib/destinations/useNavPlaces';
import type { Stage } from '@/lib/navGroups';
import { appBuildingId, MOST_APP_BUILDINGS } from '@/lib/canvas/appBuilding';
import { useInstalledCapabilityApps } from '@/lib/marketplace/useInstalledCapabilityApps';
import { AREA_ICONS, besideSessions, firstReachable, groundRows, IDEA_ROWS, railRows, type Place, type PlaceView } from '@/lib/navPlaces';
import { useAreaLeads } from '@/lib/sessionAgents/useAreaLeads';
import { useViewerSession } from '@/lib/viewerSession';

interface TownDef { id: TownId; stage: Stage; hue: TownHue }

/** The five areas and My account, each in its own colour. */
const TOWNS: readonly TownDef[] = [
  { id: 'idea', stage: 'idea', hue: 'areaIdea' },
  { id: 'make', stage: 'make', hue: 'areaMake' },
  { id: 'run', stage: 'run', hue: 'areaRun' },
  { id: 'measure', stage: 'measure', hue: 'areaMeasure' },
  { id: 'reach', stage: 'reach', hue: 'areaReach' },
  { id: 'account', stage: 'admin', hue: 'account' },
];

interface TownInputs {
  places: readonly Place[];
  needs: PlaceNeeds;
  nameOf(key: string): string;
  reachable(href: string): boolean;
  go(href: string): void;
  /** Asks for an account, where the person chose a place this visitor cannot open. Absent ⇒ every place is gone to. */
  ask?: (() => void) | undefined;
  /** Starts a new session. */
  create(): void;
  /** The workspace's installed apps, each by the name a person reads. */
  apps?: readonly { id: string; name: string; icon: string; homePath: string }[];
  /** Who leads each area. */
  leads?: readonly AreaLead[];
}

interface Standing extends Pick<WorldTownPlace, 'ground'> { id: string; labelKey: string; icon: string; needs: number; open(): void }

/** Ground of the World opens nothing: the World flies to it by itself. */
const FLOWN_TO = () => undefined;

/** What stands in a town: the places the menu lists. My account lists its sections, those the menu leaves to the account menu too. */
function standingIn(stage: Stage, { places, needs, reachable, go, ask, create }: TownInputs): Standing[] {
  const openOne = (views: readonly PlaceView[]) => () => {
    const view = firstReachable(views, reachable);
    if (view && ask && !reachable(view.href)) ask();
    else if (view) go(view.href);
  };
  if (stage === 'admin') {
    return places.filter((place) => place.stage === stage).flatMap((place) => place.sections
      .map(({ id, labelKey, icon, views }) => ({ id: `${place.id}.${id}`, labelKey, icon, needs: 0, open: openOne(views) })));
  }
  const rows = railRows(places, stage);
  const others = besideSessions(rows);
  // As the menu: Idea's sessions are its own rows, where the account has them.
  const sessions = others.length < rows.length ? IDEA_ROWS.map(({ href, ...row }) => ({ ...row, needs: 0, open: href === null ? create : () => go(href) })) : [];
  const ground = rows.length > 0 ? groundRows(stage).map(({ id, labelKey, icon, ground: of }) => ({ id, labelKey, icon, needs: 0, ground: of, open: FLOWN_TO })) : [];
  return [...ground, ...sessions, ...others.map(({ id, labelKey, icon, views }) => ({ id, labelKey, icon, needs: needs.get(id) ?? 0, open: openOne(views) }))];
}

/** The installed apps stand in Reach Town after its own places, as the menu lists them. */
const appsStanding = ({ apps = [], go }: TownInputs): WorldTownPlace[] => apps.slice(0, MOST_APP_BUILDINGS)
  .map(({ id, name, icon, homePath }) => ({ id: appBuildingId(id), name, icon, open: () => go(homePath) }));

/** The towns of the World from the menu's own registry (`navPlaces`): a place this account does not have is not there. */
export function townsOf(inputs: TownInputs): WorldTown[] {
  const { places, needs, nameOf, leads } = inputs;
  return TOWNS.map(({ id, stage, hue }) => ({
    id, hue, lead: leads?.find(({ area }) => area === id), icon: stage === 'admin' ? 'person' : AREA_ICONS[stage], name: nameOf(`stage.${stage}`), needs: townNeeds(needs, places, stage),
    places: [
      ...standingIn(stage, inputs).map(({ labelKey, ...row }): WorldTownPlace => ({ ...row, name: nameOf(labelKey) })),
      ...(stage === 'reach' ? appsStanding(inputs) : []),
    ],
  })).filter((town) => town.places.length > 0);
}

export function useWorldTowns(): WorldTown[] {
  const t = useTranslations('nav');
  const router = useRouter();
  // Without the web's own sign-in (the editor), a workspace the host handed over is being signed in.
  const auth = useOptionalAuth();
  const { ready, hasTenant, tenantId } = useViewerSession();
  const leads = useAreaLeads({ ready, hasTenant, tenantId });
  // The editor has no such prompt: there a place opens in the browser.
  const ask = auth && ready ? askForAccount : undefined;
  const isAuthenticated = auth ? auth.isAuthenticated : hasTenant;
  const { groups, places } = useNavPlaces();
  const needs = usePlaceNeeds(groups, places);
  const { newCanvas } = useNewCanvas();
  const installed = useInstalledCapabilityApps(), named = useTranslations('apps');
  const apps = useMemo(() => installed.map(({ id, nameKey, homePath }) => ({ id, name: named(`${nameKey}.name` as never), icon: nameKey, homePath })), [installed, named]);
  return useMemo(() => townsOf({
    places, needs, apps, leads, ask, nameOf: (key) => t(key as never), reachable: (href) => hrefReachable(href, isAuthenticated), go: (href) => router.push(href),
    create: () => { void newCanvas(); },
  }), [places, needs, apps, leads, ask, t, isAuthenticated, router, newCanvas]);
}
