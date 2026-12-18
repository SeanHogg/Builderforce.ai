/**
 * The `dataWrite` handler step — append ONE record to the site's own collection.
 *
 * ── WHY IT EXISTS (HOST-G015) ───────────────────────────────────────────────
 * A hand-written server keeps its records somewhere — usually an array in memory
 * (`todos.push(req.body)`), which does not survive a restart and cannot run on the
 * hosted site at all, because Builderforce never hosts arbitrary server code (the
 * $0 directive). Converting that route into a canvas handler needs a write: `data`
 * can only read. This is the write, and nothing more than the write the internet
 * already has.
 *
 * ── SAME POSTURE AS THE PUBLIC FORM ENDPOINT, ON PURPOSE ────────────────────
 * Anyone can already `POST /__api/collections/<name>` to a collection that accepts
 * public writes. A handler with a `dataWrite` step is reachable by the same public
 * internet, so it gets EXACTLY that endpoint's rules and no others — the runtime
 * binding calls the very function the public endpoint calls (`submitSiteRecord`),
 * so the payload size cap, the field cap, the honeypot and the per-collection
 * daily write ceiling are the same code path, never a second limiter:
 *   • APPEND-ONLY — there is no update, no delete, no "replace the list";
 *   • the site's OWN collection — the runtime scopes the write to the site the
 *     handler's project published, never to anything the spec or the request
 *     names. The spec may name only a COLLECTION, and only as a literal: a
 *     templated name would let a caller choose which of the site's collections
 *     their body lands in;
 *   • a collection that does not accept public writes refuses, as it does for a form.
 */

import { normalizeCollectionName } from '../ide/collectionName';

export interface DataWriteStep {
  kind: 'dataWrite';
  id: string;
  /** Collection on THIS project's site. A literal name — see the module comment. */
  collection: string;
  /**
   * The record to append. Templated: either an object whose values are templates
   * (`{ "title": "{{body.title}}" }`) or one whole template that resolves to an
   * object (`"{{body}}"`). Anything that does not render to an object is refused.
   */
  record: unknown;
  when?: string;
}

/** What the runtime's write port returns — the public endpoint's own outcome. */
export interface HandlerCollectionWrite {
  ok: boolean;
  /** Id of the stored record; null when the honeypot swallowed it. */
  id?: number | null;
  error?: string;
  /** The public endpoint's own refusal status (400 bad payload, 404 unknown, 429 daily cap). */
  status?: number;
}

/** A refused write answers with this when the port names no status of its own. */
const REFUSED_WRITE_STATUS = 502;

/** The outcome of one `dataWrite` step; `status` is set only when the write was refused. */
export interface DataWriteOutcome {
  value: unknown;
  error?: string;
  status?: number;
}

/** The write port a host of the runtime supplies, already scoped to the site. */
export type WriteCollection = (args: { collection: string; record: Record<string, unknown> }) => Promise<HandlerCollectionWrite>;

/** Parse a `dataWrite` step. `id` and `when` are already validated by the caller. */
export function parseDataWriteStep(
  raw: Record<string, unknown>,
  index: number,
  id: string,
  when: string | undefined,
): DataWriteStep | { error: string } {
  const collection = typeof raw.collection === 'string' ? raw.collection.trim() : '';
  // A literal, already in its URL form: a template here would let the caller pick
  // the collection, and a name the router cannot address can never be written.
  if (!collection || collection.includes('{{') || normalizeCollectionName(collection) !== collection) {
    return { error: `steps[${index}] (dataWrite) requires a literal collection name (lowercase letters, digits, "-")` };
  }
  const record = raw.record;
  const isObject = typeof record === 'object' && record !== null && !Array.isArray(record);
  if (!isObject && typeof record !== 'string') {
    return { error: `steps[${index}] (dataWrite) requires a record object or a "{{…}}" template` };
  }
  return { kind: 'dataWrite', id, collection, record, ...(when ? { when } : {}) };
}

/**
 * Run a `dataWrite` step over its already-rendered record (the runtime renders it,
 * so this module needs nothing from the runtime). Binds `{ collection, id }` on
 * success.
 *
 * A REFUSED write carries a `status`, and the runtime answers the request with it
 * instead of the spec's response: a converted `res.status(201).json(…)` must not tell
 * the caller "created" for a record the daily cap (429) or the payload check (400)
 * turned away. That is the one exception to "a failing step does not abort": every
 * other step degrades, a write that did not happen says so.
 */
export async function runDataWriteStep(
  step: DataWriteStep,
  record: unknown,
  write: WriteCollection | undefined,
): Promise<DataWriteOutcome> {
  const none = { collection: step.collection, id: null };
  if (!write) return { value: none, error: 'This runtime has no collection writer', status: 501 };
  if (typeof record !== 'object' || record === null || Array.isArray(record)) {
    return { value: none, error: 'The record did not render to an object', status: 400 };
  }
  const result = await write({ collection: step.collection, record: record as Record<string, unknown> });
  if (result.ok) return { value: { collection: step.collection, id: result.id ?? null } };
  return { value: none, error: result.error ?? 'The write was refused', status: result.status ?? REFUSED_WRITE_STATUS };
}
