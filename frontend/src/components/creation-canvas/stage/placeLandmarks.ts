import type { AgentWorldSurfaceProps } from '@builderforce/knowledge-graph-view';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';

/** What a canvas place stands as in the Agent World (the shell's `AgentWorldRow.landmark`). */
export type PlaceLandmark = NonNullable<NonNullable<AgentWorldSurfaceProps['places']>[number]['landmark']>;

/**
 * Each canvas surface's one place in the world (the design's "Its one place" table, M:2131-2147): a board surface is a
 * door into a place (Chat and the room are the HQ, the board and ideas lie on the Board, App and Insights are kiosks,
 * Visitors is the Insights kiosk's screen, Operate is the operations yard, Launch the launch pad); an object surface
 * stands as its object (a website's lot, a 3D creation on its plinth, a game's portal, anything else lies flat as a card).
 */
export const SURFACE_LANDMARKS: Readonly<Record<CanvasSurfaceId, PlaceLandmark>> = {
  chat: 'hq', graph: 'board', ideas: 'board', knowledge: 'knowledge', room: 'hq', app: 'app', operate: 'ops',
  insights: 'insights', sessions: 'insights', launch: 'launch',
  site: 'site', model3d: 'model', scene3d: 'scene', world: 'world3d', play: 'game',
  page: 'card', timeline: 'card', facilitate: 'card', calendar: 'card', form: 'card',
};

/** The presentation tour: the talk track belongs to Reach, the launch pad (M:2145). */
export const TOUR_LANDMARK: PlaceLandmark = 'launch';
