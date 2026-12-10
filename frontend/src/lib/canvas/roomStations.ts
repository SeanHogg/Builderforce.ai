import { DEFAULT_ROOM_GEOMETRY, resourceIdOfType, type RoomGeometry } from '@builderforce/creation-canvas-contract';
import { CANVAS_WIDGET_RESOURCE_TYPE } from '@builderforce/canvas-widget-protocol';
import { auditsKind } from '@/lib/academic/accessibility';
import { boardMetricDefinitions } from './boardMetrics';
import { boardDeployments } from './boardDeployments';
import { ideaLogEntries } from '../ideaLog';
import { appManifestAgentNodes } from './manifestAgents';
import { sessionHasApp } from '../canvasSessionApp';
import type { CanvasPhase } from '../canvasPhases';
import type { CanvasPhaseReadiness } from '../canvasPhaseReadiness';
import { placeCreationInRoom } from './roomCreations';
import type { RoomSessionPlacement } from './roomSession';
import type { RoomSpot } from './roomSpots';

/**
 * STATIONS — the working things that stand in the room: a desk where changes are
 * signed off, a board of the session's metrics, a third-party widget on a stand.
 *
 * ── WHY THEY ARE IN THE ROOM ─────────────────────────────────────────────────
 * Operator decision 2026-09-12: canvas features that were built and unreachable are
 * surfaces IN THE ROOM, not pages beside it. A creation (`roomCreations.ts`) is a
 * thing the session MADE; a station is a thing the session USES. Both stand in the
 * one spatial surface, are dragged the same way, remember where this viewer left
 * them, and open into a 2D reading from their own caption — which is also the
 * accessible path, and the whole room on a device without WebGL.
 *
 * ── HOW A STATION JOINS (OPEN/CLOSED) ────────────────────────────────────────
 * One entry in {@link ROOM_STATION_SPECS} says WHEN it stands in the room (from the
 * board's objects alone — pure, so a test reads it), and one entry in the view
 * registry (`components/creation-canvas/room-stations/registry.tsx`) says what it
 * looks like and what its panel does. Nothing in the room branches on a station id,
 * so a new station — the academic set is next — is two entries, not an edit to the
 * room.
 *
 * Units are metres and radians, matching the rest of the room.
 */

export interface RoomStationObject {
  id: string;
  data: Record<string, unknown>;
}

/** One station standing in the room. A single-instance station has no `objectId`;
 *  a per-object one (a widget placement) stands once per object. */
export interface RoomStationInstance {
  /** Stable across renders and viewers — keys the stand's remembered spot. */
  key: string;
  station: string;
  objectId?: string;
  /** The external record a per-object station points at (a widget's registry id). */
  resourceId?: string;
  /** The object's own title, when the station stands for one. */
  title?: string;
  /** This station belongs to the phase the canvas is in — lit, and listed first. */
  lit?: boolean;
}

/** What a station may consult beyond the board: the phase and its readiness. Optional —
 *  a spec that ignores it behaves exactly as it did before phases existed. */
export interface RoomStationContext {
  phase?: CanvasPhase;
  readiness?: Readonly<Record<CanvasPhase, CanvasPhaseReadiness>>;
  /** The session app's workspace manifest text, when its files are not code cards (`appManifestAgentNodes`). */
  appManifest?: string | null;
}

export interface RoomStationSpec {
  id: string;
  /** The phase this station belongs to. Data: the room LIGHTS it in that phase and lists
   *  it first. It never moves — a remembered spot is the viewer's, not the phase's. */
  phase?: CanvasPhase;
  /** Which instances of this station stand in the room for this board. */
  instances: (objects: readonly RoomStationObject[], context?: RoomStationContext) => RoomStationInstance[];
}

function titleOf(data: Record<string, unknown>): string {
  return typeof data.title === 'string' ? data.title.trim() : '';
}

/** What the Launch station counts — the things a session puts in front of people. */
export const LAUNCH_STATION_KINDS = ['socialPost', 'emailCampaign', 'release'] as const;

export const ROOM_STATION_SPECS: readonly RoomStationSpec[] = [
  // Always in the room: an empty desk is how somebody learns that changes to money-
  // bearing figures wait for a signature at all. Its view decides who may USE it.
  { id: 'approvals', instances: () => [{ key: 'approvals', station: 'approvals' }] },
  // Only once the session defines a metric — an empty metrics board is furniture.
  {
    id: 'metrics',
    phase: 'measure',
    instances: (objects) => (boardMetricDefinitions(objects).length ? [{ key: 'metrics', station: 'metrics' }] : []),
  },
  // One stand per placement. A placement is any board object whose resource is a
  // registered widget — the protocol's rule, not a new object kind.
  {
    id: 'widget',
    instances: (objects) => objects.flatMap((object) => {
      const widgetId = resourceIdOfType(object.data.resourceId, CANVAS_WIDGET_RESOURCE_TYPE);
      return widgetId
        ? [{ key: `widget:${object.id}`, station: 'widget', objectId: object.id, resourceId: widgetId, title: titleOf(object.data) }]
        : [];
    }),
  },
  // One brain per Evermind on the board — its learning centres, standing in the room
  // in 3D. `resourceId` is the project it learns for, absent while it is a blueprint.
  {
    id: 'evermind',
    instances: (objects) => objects.flatMap((object) => {
      if (object.data.kind !== 'evermind') return [];
      const projectId = evermindProjectOf(object.data.resourceId);
      return [{
        key: `evermind:${object.id}`,
        station: 'evermind',
        objectId: object.id,
        title: titleOf(object.data),
        ...(projectId ? { resourceId: projectId } : {}),
      }];
    }),
  },
  // TEACHING AND SCHOLARSHIP. Each stands only once the board holds what it reads — a
  // gradebook board in a room with no gradebook is furniture, as the metrics board is.
  whenAnyKind('assessment', ['assignment']),
  whenAnyKind('gradebook', ['gradebook']),
  // Whatever the audit has rules for (`auditsKind`), so the station and the findings
  // cannot disagree about what is audited.
  { id: 'accessibility', instances: (objects) => (objects.some((object) => auditsKind(String(object.data.kind ?? ''))) ? [{ key: 'accessibility', station: 'accessibility' }] : []) },
  whenAnyKind('citations', ['citation', 'bibliography']),
  // ── THE ARC'S STATIONS ──────────────────────────────────────────────────────────
  // One per phase, standing only when the board holds that phase's evidence. Appended
  // AFTER the stations above, so a station's default spot (its index) is unchanged for
  // every board that had stations before these existed.
  { id: 'evidence', phase: 'idea', instances: (objects) => (ideaLogEntries(objects).length ? [{ key: 'evidence', station: 'evidence' }] : []) },
  { id: 'build', phase: 'make', instances: (objects) => (sessionHasApp(objects as ReadonlyArray<{ id: string; data: { [key: string]: unknown; kind: string } }>) ? [{ key: 'build', station: 'build' }] : []) },
  { id: 'ops', phase: 'run', instances: (objects) => (boardDeployments(objects).length ? [{ key: 'ops', station: 'ops' }] : []) },
  { ...whenAnyKind('launch', LAUNCH_STATION_KINDS), phase: 'reach' },
  // One desk per agent the session app's manifest declares (W12 phase 5) — an agent at
  // work in the room, read off THE projection (`appManifestAgentNodes`) the board card, the
  // room figure and the chat read too. `objectId` is the agent node (`manifest:<id>`);
  // `resourceId` is the declaration's id, which keys its run.
  {
    id: 'agents',
    phase: 'make',
    instances: (objects, context) => appManifestAgentNodes(objects, context?.appManifest).map((node) => ({
      key: `agents:${node.data.manifestAgent.id}`,
      station: 'agents',
      objectId: node.id,
      resourceId: node.data.manifestAgent.id,
      title: node.data.title,
    })),
  },
  // The room's version of the path card: a sign that stands ONLY while the canvas's
  // phase is not ready, saying what is missing. LAST, so its coming and going never
  // shifts another station's default spot.
  {
    id: 'phasePath',
    instances: (_objects, context) => (context?.phase && context.readiness && !context.readiness[context.phase].ready
      ? [{ key: 'phasePath', station: 'phasePath' }]
      : []),
  },
];

/** The project an Evermind object is attached to (`evermind:<projectId>`), or null. */
function evermindProjectOf(resourceId: unknown): string | null {
  const id = resourceIdOfType(resourceId, 'evermind');
  return id && /^\d+$/.test(id) ? id : null;
}

/** A single-instance station that stands while any object of one of `kinds` is on the board. */
function whenAnyKind(id: string, kinds: readonly string[]): RoomStationSpec {
  return { id, instances: (objects) => (objects.some((object) => kinds.includes(String(object.data.kind ?? ''))) ? [{ key: id, station: id }] : []) };
}

/** Every station standing in the room for this board, in registry order. */
export function roomStationInstances(
  objects: readonly RoomStationObject[],
  specs: readonly RoomStationSpec[] = ROOM_STATION_SPECS,
  context?: RoomStationContext,
): RoomStationInstance[] {
  return specs.flatMap((spec) => {
    const instances = spec.instances(objects, context);
    return spec.phase && context?.phase === spec.phase ? instances.map((instance) => ({ ...instance, lit: true })) : instances;
  });
}

/** The room's LIST order: the lit station first, the rest in room order. The 3D spots are
 *  laid out from the unsorted list, so sorting here never moves a stand. */
export function litStationsFirst(instances: readonly RoomStationInstance[]): RoomStationInstance[] {
  return [...instances.filter((instance) => instance.lit), ...instances.filter((instance) => !instance.lit)];
}

/** Stations line the two side walls, clear of the ring and of the creation rows. */
export const ROOM_STATION_SIDE_X = 5.2;
export const ROOM_STATION_FIRST_Z = -1.6;
export const ROOM_STATION_STEP_Z = 2.0;
/** Per side, before a station starts a second, nearer line. */
export const ROOM_STATION_SIDE_CAPACITY = 3;
export const ROOM_STATION_INNER_X = 3.9;

/**
 * Where the `index`-th station stands until somebody moves it: alternating left and
 * right along the side walls, front to back, then a nearer line inside the first.
 */
export function defaultRoomStationSpot(index: number): RoomSpot {
  const safe = Math.max(0, Math.floor(Number.isFinite(index) ? index : 0));
  const side = safe % 2 === 0 ? -1 : 1;
  const slot = Math.floor(safe / 2);
  const line = Math.floor(slot / ROOM_STATION_SIDE_CAPACITY);
  const along = slot % ROOM_STATION_SIDE_CAPACITY;
  const x = side * (line === 0 ? ROOM_STATION_SIDE_X : ROOM_STATION_INNER_X);
  return { x, z: ROOM_STATION_FIRST_Z + along * ROOM_STATION_STEP_Z };
}

/**
 * A spot, placed — the creation's rule (the same table and wall reach), then turned
 * to face the table, because a station is something you walk UP to and read: its face
 * pointing at the wall would be a stand showing everyone its back.
 */
export function placeStationInRoom(spot: RoomSpot, geometry: RoomGeometry = DEFAULT_ROOM_GEOMETRY): RoomSessionPlacement {
  const placed = placeCreationInRoom(spot, geometry);
  if (placed.anchor === 'wall') return placed;
  const [x, , z] = placed.position;
  const yaw = Math.abs(x) < 1e-6 && Math.abs(z) < 1e-6 ? 0 : Math.atan2(-x, -z);
  return { ...placed, rotation: [0, yaw, 0] };
}
