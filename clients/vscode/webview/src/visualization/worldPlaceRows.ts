/** The VS Code host's world places, pure (`useWorldPlaces` lists them and routes their opens). */
import { REVIEW_SITE_LANDMARKS, SURFACE_LANDMARKS, TASK_BOARD_LANDMARK, type AgentWorldLandmark } from '@builderforce/knowledge-graph-view';

import { PROJECT_PAGE_VIEWS } from '../../../src/panels/worldPlaceProtocol';

export interface ObjectPlace {
  id: string; title: string; kind: string; detail?: string; landmark?: AgentWorldLandmark;
  /** It holds confidential or restricted data: an exported World goes without its name. */
  private?: true;
}
/** A place as the World draws it. */
export interface WorldPlaceRow { id: string; title: string; landmark?: AgentWorldLandmark; private?: true }

/** A place's id: this prefix, then the canvas object's own id or the kind of this host's page. */
const CANVAS_PLACE = 'canvas:';
export const placeIdOf = (objectId: string) => `${CANVAS_PLACE}${objectId}`;
export const objectIdOf = (placeId: string) => (placeId.startsWith(CANVAS_PLACE) ? placeId.slice(CANVAS_PLACE.length) : null);

/** A review-site place's id (`site:gate`…): the landmark it stands as. Each opens the Reviews tab. */
const REVIEW_SITE_PREFIX = 'site:';
export const reviewSiteLandmark = (id: string): AgentWorldLandmark | undefined =>
  id.startsWith(REVIEW_SITE_PREFIX) ? REVIEW_SITE_LANDMARKS.find(kind => REVIEW_SITE_PREFIX + kind === id) : undefined;

/** The host's own pages that need no project, each named by its `world.*` label. */
const HOST_PAGES: readonly { kind: string; landmark: AgentWorldLandmark }[] = [
  { kind: 'knowledge', landmark: 'knowledge' },
  { kind: 'marketplace', landmark: 'workshop' },
  { kind: 'connections', landmark: 'gateway' },
];

/** A titled place of this host: absent while the host sends no title for it. */
function titledPlace(kind: string, title: string | undefined, landmark?: AgentWorldLandmark) {
  return title ? [{ id: placeIdOf(kind), title, ...(landmark && { landmark }) }] : [];
}

/**
 * The world's places in this host, each on the same landmark the web Canvas uses (`SURFACE_LANDMARKS`): the board, Project
 * 360 at the Insights kiosk, the review site this host scans and reviews from (the city gate, the site office, the sources
 * kiosk and the server depot), the Knowledge and Marketplace pages, then the session's canvas objects.
 */
export function worldPlaceRows(labels: Record<string, string>, objects: readonly ObjectPlace[]): WorldPlaceRow[] {
  return [
    { id: 'canvas:board', title: labels['world.board'] ?? 'Board', landmark: TASK_BOARD_LANDMARK },
    { id: 'canvas:health', title: labels['world.health'] ?? 'Project health', landmark: SURFACE_LANDMARKS.insights },
    ...REVIEW_SITE_LANDMARKS.map(kind => ({ id: REVIEW_SITE_PREFIX + kind, title: labels[`world.${kind}`] ?? kind, landmark: kind })),
    ...HOST_PAGES.flatMap(({ kind, landmark }) => titledPlace(kind, labels['world.' + kind], landmark)),
    ...PROJECT_PAGE_VIEWS.flatMap(page => titledPlace(page, labels[page + '.title'])),
    ...objects,
  ];
}
