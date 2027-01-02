/**
 * Where the sessions nobody placed stood last, as this browser keeps it, one record for each person in a workspace and one for who is
 * in none. The placement rule gets it back with every question (`laySessions`, `held`), so nobody is moved because somebody else came,
 * went, grew or was entered, nor by a reload. Another browser starts from the same seats: those come from the sessions themselves.
 */
import type { HeldGround } from '@builderforce/knowledge-graph-view';
import { readLocalJson, writeLocalReported } from '@/lib/storage';

export type WorldSeats = ReadonlyMap<string, HeldGround>;

/** Twice what one World lists: a session that is gone may come back to its place, but not for ever. */
const SEATS_MAX = 1_000;
const keyOf = (whose: string | null): string => `builderforce:world:seats:${whose ?? 'device'}`;

const fieldsOf = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {});
const isSize = ({ w, h }: Record<string, unknown>): boolean => Number.isFinite(w) && Number.isFinite(h) && (w as number) > 0 && (h as number) > 0;

function readSeat(value: unknown): HeldGround | null {
  const seat = fieldsOf(value), asked = fieldsOf(seat.asked);
  if (!Number.isFinite(seat.x) || !Number.isFinite(seat.y) || !isSize(seat)) return null;
  const { x, y, w, h } = seat as unknown as HeldGround;
  return { x, y, w, h, ...(isSize(asked) && { asked: { w: asked.w as number, h: asked.h as number } }) };
}

/** `whose`: `person:workspace`; null for who is in none. What cannot be read of the record is left out. */
export function readWorldSeats(whose: string | null): WorldSeats {
  return new Map(Object.entries(fieldsOf(readLocalJson<unknown>(keyOf(whose)))).flatMap(([id, value]) => {
    const seat = readSeat(value);
    return seat ? [[id, seat] as const] : [];
  }));
}

/** A browser that keeps nothing still has them for as long as the page is open. */
export const writeWorldSeats = (whose: string | null, seats: WorldSeats): void => { writeLocalReported(keyOf(whose), JSON.stringify(Object.fromEntries(seats))); };

const sameSeat = (a: HeldGround | undefined, b: HeldGround): boolean =>
  a !== undefined && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.asked?.w === b.asked?.w && a.asked?.h === b.asked?.h;

/** The seats with those of the sessions as they were laid now; the same ones when none of them changed. */
export function seatsAsLaid(seats: WorldSeats, rows: readonly { id: string; held?: HeldGround }[]): WorldSeats {
  if (!rows.some(({ id, held }) => held && !sameSeat(seats.get(id), held))) return seats;
  const laid = new Map(rows.flatMap(({ id, held }) => (held ? [[id, held] as const] : [])));
  const others = [...seats].filter(([id]) => !laid.has(id));
  return new Map([...others, ...laid].slice(-SEATS_MAX));
}
