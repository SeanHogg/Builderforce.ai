/**
 * The office's isometric layout: each department a room, the agents outside every department at headquarters, each
 * agent at a desk. Plain numbers out (screen points and polygons), so the drawing stays a thin DOM layer and the layout is
 * testable on its own. A 2:1 isometric projection: a tile is `TILE.w` wide and `TILE.h` deep on screen.
 */
import type { WorldAgent, WorldDepartment } from "./worldModel.js";

export const TILE = { w: 64, h: 32 } as const;
export const WALL_HEIGHT = 46;
const ROOM_GAP = 1;
const HEADQUARTERS = "";

export type Point = readonly [number, number];

/** A floor point (in tiles) on screen. */
export const iso = (x: number, y: number, z = 0): Point => [((x - y) * TILE.w) / 2, ((x + y) * TILE.h) / 2 - z];

export interface RoomLayout {
  /** The department's id; `""` for headquarters. */
  id: string;
  label: string;
  floor: Point[];
  backWall: Point[];
  sideWall: Point[];
  labelAt: Point;
}

export interface DeskLayout {
  agentId: string;
  /** Where the agent stands (its feet). */
  at: Point;
  top: Point[];
  left: Point[];
  right: Point[];
}

export interface OfficeLayout {
  rooms: RoomLayout[];
  desks: DeskLayout[];
  /** The view box that holds it all: `[minX, minY, width, height]`. */
  box: readonly [number, number, number, number];
}

function box3(x: number, y: number, size: number, height: number) {
  const a = iso(x, y, height), b = iso(x + size, y, height), c = iso(x + size, y + size, height), d = iso(x, y + size, height);
  const c0 = iso(x + size, y + size), b0 = iso(x + size, y), d0 = iso(x, y + size);
  return { top: [a, b, c, d], left: [d, c, c0, d0], right: [c, b, b0, c0] };
}

/** Rooms in a row along the x axis, desks in a grid in each; departments in their order, headquarters first. */
export function layoutOffice(agents: readonly WorldAgent[], departments: readonly WorldDepartment[], headquartersLabel: string): OfficeLayout {
  const known = new Set(departments.map((department) => department.id));
  const groups: Array<{ id: string; label: string; members: WorldAgent[] }> = [];
  const headquarters = agents.filter((agent) => !agent.department || !known.has(agent.department));
  if (headquarters.length > 0 || departments.length === 0) groups.push({ id: HEADQUARTERS, label: headquartersLabel, members: headquarters });
  for (const department of departments) groups.push({ id: department.id, label: department.label, members: agents.filter((agent) => agent.department === department.id) });

  const rooms: RoomLayout[] = [];
  const desks: DeskLayout[] = [];
  let ox = 0;
  for (const group of groups) {
    // Executives and leads take the front desks.
    const members = [...group.members].sort((a, b) => Number(b.executive) - Number(a.executive) || Number(b.lead) - Number(a.lead));
    const cols = Math.max(2, Math.ceil(Math.sqrt(members.length)));
    const rows = Math.max(2, Math.ceil(members.length / cols));
    const w = cols * 2;
    const d = rows * 2;
    rooms.push({
      id: group.id,
      label: group.label,
      floor: [iso(ox, 0), iso(ox + w, 0), iso(ox + w, d), iso(ox, d)],
      backWall: [iso(ox, 0), iso(ox + w, 0), iso(ox + w, 0, WALL_HEIGHT), iso(ox, 0, WALL_HEIGHT)],
      sideWall: [iso(ox, 0), iso(ox, d), iso(ox, d, WALL_HEIGHT), iso(ox, 0, WALL_HEIGHT)],
      labelAt: iso(ox + w / 2, d + 0.9),
    });
    members.forEach((agent, index) => {
      const x = ox + (index % cols) * 2 + 0.7;
      const y = Math.floor(index / cols) * 2 + 0.5;
      desks.push({ agentId: agent.id, at: iso(x + 0.3, y + 1.15), ...box3(x, y, 0.6, 12) });
    });
    ox += w + ROOM_GAP;
  }

  const points = [...rooms.flatMap((room) => [...room.floor, ...room.backWall, ...room.sideWall, room.labelAt]), ...desks.map((desk) => desk.at)];
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const pad = 28;
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad - 40;
  return { rooms, desks, box: [minX, minY, Math.max(...xs) + pad - minX, Math.max(...ys) + pad - minY] };
}

export const pointsAttr = (points: readonly Point[]): string => points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

/** A message's arc between two agents: a quadratic curve lifted above the floor. */
export function arcPath(from: Point, to: Point): string {
  const lift = 40 + Math.abs(to[0] - from[0]) * 0.15;
  const cx = (from[0] + to[0]) / 2;
  const cy = Math.min(from[1], to[1]) - lift;
  return `M${from[0].toFixed(1)},${(from[1] - 30).toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${to[0].toFixed(1)},${(to[1] - 30).toFixed(1)}`;
}
