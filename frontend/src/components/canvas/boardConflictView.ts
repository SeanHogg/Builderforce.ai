/**
 * What a board conflict is SHOWN as — pure reading of a `SyncConflict`, so the card that lists them
 * holds no rules of its own: which sentence a reason gets, what the object is called, which fields
 * differ between the two values (under localized labels, never raw payload keys), and who/when the
 * other value came from.
 */

import type { SyncConflict } from '@builderforce/local-first';
import { flattenFields, mirrorPathsOf } from '@/domains/canvas/infrastructure/localFirst/boardFieldMerge';
import { creationObjectDefinition } from '@/components/creation-canvas/creationObjectRegistry';
import type { CreationObjectKind } from '@/components/creation-canvas/types';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { REFUSED_REASON, TAB_REASON } from '@/domains/canvas/infrastructure/localFirst/boardConflicts';

/** The message key (under `creationCanvas.conflicts`) of the sentence a conflict's real cause gets. */
export type ConflictReasonKey = 'reasonTab' | 'reasonDevice' | 'reasonDeleted' | 'reasonRefused';

/** A tab conflict whose other value came from a server read-in is a collaborator's edit, not another tab's. */
export function reasonKeyOf(conflict: Pick<SyncConflict, 'reason' | 'remote'>): ConflictReasonKey {
  if (conflict.reason === 'edit_vs_remote_delete') return 'reasonDeleted';
  if (conflict.reason === TAB_REASON && conflict.remote.provenance?.source === 'local') return 'reasonTab';
  if (conflict.reason === REFUSED_REASON) return 'reasonRefused';
  return 'reasonDevice';
}

/** Who the OTHER value came from. A collaborator is named by `actorId` when the caller knows them. */
export type ConflictOrigin = { kind: 'originTab' | 'originDevice' } | { kind: 'originCollaborator'; actorId?: string };

export function originOf(conflict: Pick<SyncConflict, 'reason' | 'remote'>): ConflictOrigin {
  const provenance = conflict.remote.provenance;
  if (provenance?.source === 'local') return { kind: conflict.reason === TAB_REASON ? 'originTab' : 'originDevice' };
  return { kind: 'originCollaborator', ...(provenance?.actorId ? { actorId: provenance.actorId } : {}) };
}

/** When the other value was made: the remote record's own time. */
export function whenOf(conflict: Pick<SyncConflict, 'remote'>): string {
  return conflict.remote.updatedAt;
}

interface PayloadShape {
  kind?: unknown;
  content?: { title?: unknown; kind?: unknown };
  canvasData?: { title?: unknown };
  title?: unknown;
  label?: unknown;
}

/** The kinds whose stored title is an internal name (the Brain hub's is "Brain"), never what a person called it. */
const INTERNAL_TITLE_KINDS: ReadonlySet<string> = new Set(['chat']);

function kindLabel(kind: string, fallback: string): string {
  try {
    return creationObjectDefinition(kind as CreationObjectKind).label;
  } catch (error) {
    // An unregistered kind (a newer build's object) is named by the generic word, and the gap is reported.
    reportLocalFirstFailure('boardConflictView.kindLabel', error);
    return fallback;
  }
}

/** The name a conflicted object is listed by: its real title, else its kind's label, else `fallback`. */
export function conflictTitle(conflict: Pick<SyncConflict, 'local'>, fallback: string): string {
  const payload = (conflict.local.payload ?? {}) as PayloadShape;
  const kind = typeof payload.kind === 'string' ? payload.kind : typeof payload.content?.kind === 'string' ? payload.content.kind : undefined;
  if (!kind || !INTERNAL_TITLE_KINDS.has(kind)) {
    const title = payload.content?.title ?? payload.canvasData?.title ?? payload.title ?? payload.label;
    if (typeof title === 'string' && title.trim()) return title.trim();
  }
  return kind ? kindLabel(kind, fallback) : fallback;
}

/** The message key (under `creationCanvas.conflicts.fields`) of a field group; `other` is every unlisted field together. */
export type FieldLabelKey = 'title' | 'body' | 'status' | 'color' | 'position' | 'size' | 'label' | 'other';

export interface FieldDiff {
  field: FieldLabelKey;
  mine: string;
  theirs: string;
}

/** The payload keys a person knows by name; any other key is shown only as "Other details". */
const FIELD_LABELS: Readonly<Record<string, FieldLabelKey>> = {
  title: 'title',
  body: 'body',
  text: 'body',
  description: 'body',
  status: 'status',
  color: 'color',
  stickyColor: 'color',
  label: 'label',
  'canvasData.x': 'position',
  'canvasData.y': 'position',
  'canvasData.w': 'size',
  'canvasData.h': 'size',
};

/** The longest a value is shown before it is cut. */
export const DIFF_VALUE_MAX = 120;

export function clipValue(value: string, max: number = DIFF_VALUE_MAX): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

const HIDDEN = new Set(['boardId', 'kind', 'content.kind']);
const CONTENT_PREFIX = 'content.';

/**
 * A payload as the flat `field -> value` pairs the card lists: the merge's own flattening
 * (`flattenFields`), minus the plumbing and the live-turn mirror; `content.*` keeps its plain names.
 */
function flatten(payload: unknown, mirror: ReadonlySet<string>): Map<string, unknown> {
  const flat = new Map<string, unknown>();
  for (const [path, value] of flattenFields(payload)) {
    if (HIDDEN.has(path) || mirror.has(path)) continue;
    flat.set(path.startsWith(CONTENT_PREFIX) ? path.slice(CONTENT_PREFIX.length) : path, value);
  }
  return flat;
}

const show = (value: unknown): string => {
  if (value === undefined) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value) ?? '';
  } catch (error) {
    reportLocalFirstFailure('boardConflictView.show', error);
    return String(value);
  }
};

/**
 * The fields that differ between this device's value and the other one, grouped under their localized
 * label (x and y are one "position"; every field with no label is one "other details"). The Brain
 * object's live-turn mirror is not board content (`canvasBrainMirror`) and is never listed. A
 * deletion has no fields.
 */
export function diffConflict(conflict: Pick<SyncConflict, 'local' | 'remote'>): FieldDiff[] {
  if (conflict.remote.deletedAt) return [];
  const mirror = new Set([...mirrorPathsOf(conflict.local.payload), ...mirrorPathsOf(conflict.remote.payload)]);
  const mine = flatten(conflict.local.payload, mirror);
  const theirs = flatten(conflict.remote.payload, mirror);
  const groups = new Map<FieldLabelKey, { mine: string[]; theirs: string[] }>();
  for (const field of new Set([...mine.keys(), ...theirs.keys()])) {
    const a = show(mine.get(field));
    const b = show(theirs.get(field));
    if (a === b) continue;
    const label = FIELD_LABELS[field] ?? 'other';
    const group = groups.get(label) ?? { mine: [], theirs: [] };
    group.mine.push(a);
    group.theirs.push(b);
    groups.set(label, group);
  }
  return [...groups].map(([field, group]) => ({
    field,
    mine: clipValue(group.mine.join(field === 'other' ? ' · ' : ', ')),
    theirs: clipValue(group.theirs.join(field === 'other' ? ' · ' : ', ')),
  }));
}
