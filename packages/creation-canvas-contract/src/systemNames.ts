/**
 * SYSTEMS AND THEIR NAMES: a System is every object that can be reached from one of them along connections, whichever way each points.
 * It is never stored. The name people give one is, on ONE of its objects ({@link SYSTEM_NAME_FIELD} in that object's content). The World,
 * the board's editing and the server's writers all read the rule here. Pure.
 */

/** The content field that keeps the name of a System on the object that carries it. */
export const SYSTEM_NAME_FIELD = 'systemName';

/** Two objects or more, connected. */
export interface WorldSystem {
  /** Its first object's id, in the order the objects stand. */
  id: string;
  ids: readonly string[];
}

export interface WorldSystems {
  /** In the order of their first objects. */
  systems: readonly WorldSystem[];
  /** The objects with no connection to another one. */
  independent: readonly string[];
  /** The System an object is in; absent for an independent object. */
  of: ReadonlyMap<string, WorldSystem>;
}

/** A connection, whichever way it points. */
export interface SystemLink { from: string; to: string }

/** Groups objects by their connections, in one pass over each. A connection to something that is not among the objects joins nothing. */
export function groupSystems(ids: readonly string[], links: readonly SystemLink[]): WorldSystems {
  const next = new Map(ids.map((id): [string, string[]] => [id, []]));
  for (const { from, to } of links) {
    const a = next.get(from), b = next.get(to);
    if (a && b) { a.push(to); b.push(from); }
  }
  // Reached from its first object, so the groups come out in the order of their first objects.
  const first = new Map<string, string>();
  const members = new Map<string, string[]>();
  for (const id of ids) {
    if (!first.has(id)) {
      first.set(id, id);
      members.set(id, []);
      const open = [id];
      for (let at = open.pop(); at !== undefined; at = open.pop()) {
        for (const near of next.get(at)!) if (!first.has(near)) { first.set(near, id); open.push(near); }
      }
    }
    members.get(first.get(id)!)!.push(id);
  }
  const systems: WorldSystem[] = [], independent: string[] = [], of = new Map<string, WorldSystem>();
  for (const [id, group] of members) {
    if (group.length === 1) { independent.push(id); continue; }
    const system: WorldSystem = { id, ids: group };
    systems.push(system);
    for (const member of group) of.set(member, system);
  }
  return { systems, independent, of };
}

/** The name people gave a System, and the object that carries it. */
export interface SystemName {
  /** The object a new name is stored on. */
  carrier: string;
  /** Absent ⇒ nobody named it: it is called after its first object. */
  given?: string;
}

/**
 * What a System is called. Merged, a System can hold several names: the one on the object with the lowest id is its name, which is the
 * same object for everybody in the session, whatever order their objects stand in. The others stay where they are, so a split gives each
 * part its own name back; a part without one is called after its first object again. A new name replaces the one in use.
 */
export function systemNameIn(ids: readonly string[], nameOf: (id: string) => string | undefined): SystemName {
  let carrier: string | undefined, given: string | undefined, lowest = ids[0]!;
  for (const id of ids) {
    if (id < lowest) lowest = id;
    const name = nameOf(id);
    if (name && (carrier === undefined || id < carrier)) { carrier = id; given = name; }
  }
  return carrier === undefined ? { carrier: lowest } : { carrier, given };
}

/** The System name an object's stored content carries. */
export function systemNameOn(content: unknown): string | undefined {
  const name = content && typeof content === 'object' ? (content as Record<string, unknown>)[SYSTEM_NAME_FIELD] : undefined;
  return typeof name === 'string' && name ? name : undefined;
}

/** A board as it was just before some of its objects are deleted. */
export interface SystemsBeforeDelete {
  ids: readonly string[];
  links: readonly SystemLink[];
  nameOf: (id: string) => string | undefined;
}

/**
 * The names to hand over when objects are deleted, by the object each is stored on next. A System whose name was on a deleted object
 * keeps it: on its remaining object with the lowest id that nobody else holds (`held`). Split by the delete, the part with the lowest id
 * keeps it; another part only when somebody else holds all of that one. An object that would take it and has a System name of its own
 * keeps its own, and nothing is handed over.
 */
export function systemNamesAfterDelete({ ids, links, nameOf }: SystemsBeforeDelete, deleted: ReadonlySet<string>, held?: ReadonlySet<string>): Map<string, string> {
  const handed = new Map<string, string>();
  const carriers = [...deleted].filter((id) => nameOf(id));
  if (carriers.length === 0) return handed;
  const before = groupSystems(ids, links).of;
  const parts = groupSystems(ids.filter((id) => !deleted.has(id)), links).of;
  for (const id of carriers) {
    const system = before.get(id);
    if (!system) continue;
    const { carrier, given } = systemNameIn(system.ids, nameOf);
    // Another object's name is the one in use, and that one is looked at in its own turn.
    if (carrier !== id || !given) continue;
    /** The first object of each part that may take the name, the parts in the order of their lowest ids. */
    const takers = new Map<string, string | undefined>();
    for (const left of system.ids.filter((one) => !deleted.has(one)).sort()) {
      const part = parts.get(left)?.id ?? left;
      takers.set(part, takers.get(part) ?? (held?.has(left) ? undefined : left));
    }
    const taker = [...takers.values()].find((one) => one !== undefined);
    if (taker !== undefined && !nameOf(taker)) handed.set(taker, given);
  }
  return handed;
}

/** A stored board's `left` objects, with the names of the Systems that lost their carrier handed over ({@link systemNamesAfterDelete}). */
export function objectsKeepingSystemNames<T extends { id: string; content?: unknown }>(
  before: { objects: readonly T[]; connections: ReadonlyArray<{ sourceObjectId: string; targetObjectId: string }> }, left: T[], held?: ReadonlySet<string>,
): T[] {
  const stays = new Set(left.map(({ id }) => id));
  const content = new Map(before.objects.map((object) => [object.id, object.content]));
  const handed = systemNamesAfterDelete({
    ids: before.objects.map(({ id }) => id),
    links: before.connections.map(({ sourceObjectId, targetObjectId }) => ({ from: sourceObjectId, to: targetObjectId })),
    nameOf: (id) => systemNameOn(content.get(id)),
  }, new Set(before.objects.flatMap(({ id }) => (stays.has(id) ? [] : [id]))), held);
  if (handed.size === 0) return left;
  return left.map((object) => {
    const name = handed.get(object.id);
    return name === undefined ? object : { ...object, content: { ...(object.content as object | null | undefined), [SYSTEM_NAME_FIELD]: name } };
  });
}
