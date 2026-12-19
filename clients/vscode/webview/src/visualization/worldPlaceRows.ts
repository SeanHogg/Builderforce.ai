/** The VS Code host's world places, pure (`useWorldPlaces` lists them and routes their opens). */
import { REVIEW_SITE_LANDMARKS, SURFACE_LANDMARKS, type AgentWorldLandmark } from '@builderforce/knowledge-graph-view';

import { PROJECT_PAGE_VIEWS } from '../../../src/panels/worldPlaceProtocol';

export interface ObjectPlace { id: string; title: string; kind: string; detail?: string; landmark?: AgentWorldLandmark }

/** A review-site place's id (`site:gate`…): the landmark it stands as. Each opens the Reviews tab. */
const REVIEW_SITE_PREFIX = 'site:';
export const reviewSiteLandmark = (id: string): AgentWorldLandmark | undefined =>
  id.startsWith(REVIEW_SITE_PREFIX) ? REVIEW_SITE_LANDMARKS.find(kind => REVIEW_SITE_PREFIX + kind === id) : undefined;

/**
 * The world's places in this host, each on the same landmark the web Canvas uses (`SURFACE_LANDMARKS`): the board, Project
 * 360 at the Insights kiosk, the review site this host scans and reviews from (the city gate, the site office, the sources
 * kiosk and the server depot), then the session's canvas objects.
 */
export function worldPlaceRows(labels: Record<string, string>, objects: readonly ObjectPlace[]): { id: string; title: string; landmark?: AgentWorldLandmark }[] {
  return [
    { id: 'canvas:board', title: labels['world.board'] ?? 'Board', landmark: SURFACE_LANDMARKS.graph },
    { id: 'canvas:health', title: labels['world.health'] ?? 'Project health', landmark: SURFACE_LANDMARKS.insights },
    ...REVIEW_SITE_LANDMARKS.map(kind => ({ id: REVIEW_SITE_PREFIX + kind, title: labels[`world.${kind}`] ?? kind, landmark: kind })),
    ...PROJECT_PAGE_VIEWS.flatMap(page => {
      const title = labels[page + '.title'];
      return title ? [{ id: 'canvas:' + page, title }] : [];
    }),
    ...objects,
  ];
}
