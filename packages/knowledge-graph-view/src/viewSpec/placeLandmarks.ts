/**
 * What a host's place stands as in the Agent World (the shell's `AgentWorldRow.landmark`): ONE table both hosts read, so
 * the web Canvas and the VS Code host put the same place on the same landmark.
 *
 * Each canvas surface has its one place (the design's "Its one place" table, M:2131-2147): a board surface is a door into
 * a place (Chat and the room are the HQ, ideas lie on the Board, App and Insights are kiosks, Visitors is
 * the Insights kiosk's screen, Operate is the operations yard, Launch the launch pad); an object surface stands as its
 * object (a website's lot, a 3D creation on its plinth, a game's portal, anything else lies flat as a card).
 */

import type { AgentWorldLandmark } from './agentWorldTypes';

/** The canvas's surfaces (the web's `CanvasSurfaceId`; its test holds the two lists equal). */
export const CANVAS_SURFACE_IDS = [
    'chat', 'ideas', 'knowledge', 'scene3d', 'app', 'operate', 'insights', 'sessions', 'launch', 'room', 'calendar',
    'form', 'page', 'play', 'site', 'timeline', 'world', 'facilitate', 'model3d',
] as const;
type CanvasSurfaceKey = (typeof CANVAS_SURFACE_IDS)[number];

export const SURFACE_LANDMARKS: Readonly<Record<CanvasSurfaceKey, AgentWorldLandmark>> = {
    chat: 'hq', ideas: 'board', knowledge: 'knowledge', room: 'hq', app: 'app', operate: 'ops',
    insights: 'insights', sessions: 'insights', launch: 'launch',
    site: 'site', model3d: 'model', scene3d: 'scene', world: 'world3d', play: 'game',
    page: 'card', timeline: 'card', facilitate: 'card', calendar: 'card', form: 'card',
};

/**
 * The canvas's connector docks — THE one list; the web's `CanvasDockPanel` is `CanvasDockKey`. Each dock stands as its own
 * landmark in the world (a file cabinet, an outline map, a billboard…), so a dock's id IS its landmark (`satisfies`).
 */
export const CANVAS_DOCK_IDS = ['files', 'outline', 'environments', 'miro', 'social', 'ads'] as const satisfies readonly AgentWorldLandmark[];
export type CanvasDockKey = (typeof CANVAS_DOCK_IDS)[number];

/** The project's task board (Kanban): a host's own page, never a canvas surface. */
export const TASK_BOARD_LANDMARK: AgentWorldLandmark = 'board';

/** The presentation tour: the talk track belongs to Reach, the launch pad (M:2145). */
export const TOUR_LANDMARK: AgentWorldLandmark = 'launch';

/** A surface's landmark; an unknown surface, or none (a card that is its whole object), lies flat as a card. */
export function landmarkOfSurface(surface: string | null | undefined): AgentWorldLandmark {
    return surface && Object.hasOwn(SURFACE_LANDMARKS, surface) ? SURFACE_LANDMARKS[surface as CanvasSurfaceKey] : 'card';
}

/**
 * The review site (the design's "The site: scanning" group, M:1097-1101): the city gate, the site office, the sources
 * kiosk and the server depot. A host that reviews and scans the code city shows these places; each opens its Reviews.
 */
export const REVIEW_SITE_LANDMARKS = ['gate', 'office', 'sources', 'depot'] as const satisfies readonly AgentWorldLandmark[];
