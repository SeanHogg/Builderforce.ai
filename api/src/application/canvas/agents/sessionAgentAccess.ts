/**
 * WHAT AN ASSIGNED AGENT MAY DO IN A SESSION — the shape of `agent_assignments.access` (migration 1435) and its one parser.
 *
 *   objects    what it may do with one named object: nothing (`none`: it cannot see it), read it, edit it, or ask a person before each edit
 *   default    the same for every object not named, and for an object it would add
 *   askFirst   canvas tools that always wait for a person, whatever the object allows
 *   acceptance what "done" means here; a run is checked against each criterion
 *
 * The SAME schema validates a save (the route) and a stored row (the enforcement). `parseSessionAgentAccess` answers null for
 * anything it does not recognise whole — an unknown level, an extra field, a missing one — and every reader treats null as
 * "may do nothing". There is no partial reading of a permission.
 */
import { z } from 'zod';
import { CANVAS_AGENT_TOOLS, type CanvasAgentToolKey } from '@builderforce/creation-canvas-contract';
import { isUuid } from '../../../domain/shared/uuid';

/** What an agent may do with an object, named or not. `none`: it cannot see it. `ask`: it reads freely, and every edit waits for a person. */
export const OBJECT_ACCESS_LEVELS = ['none', 'read', 'edit', 'ask'] as const;
export type ObjectAccessLevel = (typeof OBJECT_ACCESS_LEVELS)[number];

/** The canvas tools that change a board: the ones `askFirst` may name. */
export const MUTATING_CANVAS_TOOL_KEYS: readonly CanvasAgentToolKey[] = CANVAS_AGENT_TOOLS.filter((tool) => tool.mutates).map((tool) => tool.key);

export const ACCESS_OBJECTS_MAX = 2_000;
export const ACCEPTANCE_MAX = 30;
export const ACCEPTANCE_TEXT_MAX = 500;

/** A stored object id exactly as Postgres returns it: a mixed-case key would name no object and read as a grant that is not there. */
const OBJECT_ID = z.string().refine((id) => isUuid(id) && id === id.toLowerCase(), 'object ids are lowercase uuids');

const AcceptanceCriterionSchema = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'a criterion id is 1-64 letters, digits, _ or -'),
  text: z.string().trim().min(1).max(ACCEPTANCE_TEXT_MAX),
});

export const SessionAgentAccessSchema = z.strictObject({
  objects: z.record(OBJECT_ID, z.enum(OBJECT_ACCESS_LEVELS))
    .refine((objects) => Object.keys(objects).length <= ACCESS_OBJECTS_MAX, { message: `At most ${ACCESS_OBJECTS_MAX} objects` }),
  default: z.enum(OBJECT_ACCESS_LEVELS),
  askFirst: z.array(z.enum(MUTATING_CANVAS_TOOL_KEYS as [CanvasAgentToolKey, ...CanvasAgentToolKey[]])).max(MUTATING_CANVAS_TOOL_KEYS.length),
  acceptance: z.array(AcceptanceCriterionSchema).max(ACCEPTANCE_MAX)
    .refine((criteria) => new Set(criteria.map((criterion) => criterion.id)).size === criteria.length, { message: 'Criterion ids must be unique' }),
});

export type AcceptanceCriterion = z.infer<typeof AcceptanceCriterionSchema>;
export type SessionAgentAccess = z.infer<typeof SessionAgentAccessSchema>;

/** What a new assignment gets when the person set nothing: it may look at the board and change nothing. */
export const DEFAULT_SESSION_AGENT_ACCESS: SessionAgentAccess = { objects: {}, default: 'read', askFirst: [], acceptance: [] };

/** The stored access, or null when the row does not hold exactly this shape (which grants nothing). */
export function parseSessionAgentAccess(raw: unknown): SessionAgentAccess | null {
  const parsed = SessionAgentAccessSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** What an agent is told of the objects it may not read: that there are some, never which ones or how many. */
export const HIDDEN_OBJECTS_NOTE = 'Some objects are hidden from you: you are not shown them and cannot name them.';

/** The levels from what allows least to what allows most. */
const LEAST_FIRST: readonly ObjectAccessLevel[] = ['none', 'read', 'ask', 'edit'];
const stricterLevel = (a: ObjectAccessLevel, b: ObjectAccessLevel): ObjectAccessLevel =>
  (LEAST_FIRST.indexOf(a) <= LEAST_FIRST.indexOf(b) ? a : b);

/** What BOTH stored accesses allow, with the criteria of `b`. Null, which grants nothing, when either cannot be read. */
export function stricterAccess(a: unknown, b: unknown): SessionAgentAccess | null {
  const [one, two] = [parseSessionAgentAccess(a), parseSessionAgentAccess(b)];
  if (!one || !two) return null;
  const named = new Set([...Object.keys(one.objects), ...Object.keys(two.objects)]);
  return {
    objects: Object.fromEntries([...named].map((id) => [id, stricterLevel(accessLevelFor(one, id), accessLevelFor(two, id))])),
    default: stricterLevel(one.default, two.default),
    askFirst: [...new Set([...one.askFirst, ...two.askFirst])],
    acceptance: two.acceptance,
  };
}

/** What `access` allows on one object of the board. */
export function accessLevelFor(access: SessionAgentAccess, objectId: string): ObjectAccessLevel {
  const id = objectId.toLowerCase();
  return Object.hasOwn(access.objects, id) ? access.objects[id]! : access.default;
}
