/** Small builders the kind entries share, so each entry states only what is particular to its kind. */
import { isAuthored } from '../canvasAuthoringGates.js';
import { connectionText, neighboursOf, objectName } from './flow.js';
import { message, valueText } from './text.js';
import type {
  AnatomyBoard, AnatomyCheck, AnatomyCheckState, AnatomyIcon, AnatomyObject, AnatomyText, AnatomyTextValue, ObjectPart,
} from './types.js';

/** How many children one part lists. The rest are counted by the part's detail. */
export const MAX_CHILDREN = 60;
const MAX_CONNECTED = 24;
const RECORD_FIELD = /[a-z](?:Id|Ref)$/;

interface PartOptions {
  detail?: AnatomyText;
  children?: readonly ObjectPart[];
  objectId?: string;
  /** Defaults to whether the field holds anything. */
  filled?: boolean;
}

/** A part that is one or more stored fields. It is filled when any of them is, and edited at the first. */
export function partOfFields(
  object: AnatomyObject, id: string, icon: AnatomyIcon, fields: readonly [string, ...string[]], options: PartOptions = {},
): ObjectPart {
  const written = fields.find((field) => isAuthored(object.data[field]));
  return {
    id, icon, name: message(`part.${id}`),
    // A record's id means nothing to a reader. That one was chosen does.
    detail: options.detail ?? (written && RECORD_FIELD.test(written) ? message('value.set') : valueText(written ? object.data[written] : undefined)),
    filled: options.filled ?? written !== undefined,
    edit: { field: fields[0] },
    ...(options.children?.length ? { children: options.children.slice(0, MAX_CHILDREN) } : {}),
    ...(options.objectId ? { objectId: options.objectId } : {}),
  };
}

/** A part that is another object on the board. Entering it enters that object. */
export const partOfObject = (object: AnatomyObject, icon: AnatomyIcon, detail?: AnatomyText): ObjectPart => ({
  id: `object:${object.id}`, name: objectName(object), icon, filled: true, objectId: object.id, edit: { objectId: object.id },
  ...(detail ? { detail } : {}),
});

/** What this object is connected to, as one part. Empty when it stands alone, or when every neighbour is already a part. */
export function connectedPart(object: AnatomyObject, board: AnatomyBoard, shown: ReadonlySet<string> = new Set()): ObjectPart[] {
  const seen = new Set(shown);
  const children = neighboursOf(board, object.id).flatMap(({ object: other, connection }) => {
    if (seen.has(other.id)) return [];
    seen.add(other.id);
    return [partOfObject(other, 'connection', connectionText(connection.kind))];
  });
  return children.length ? [{
    id: 'connections', name: message('part.connections'), icon: 'connection', filled: true,
    detail: message('value.items', { count: children.length }), children: children.slice(0, MAX_CONNECTED),
  }] : [];
}

/** True is a pass, false a failure, undefined "nobody can tell yet". */
export const stateOf = (verdict: boolean | undefined): AnatomyCheckState =>
  (verdict === undefined ? 'unknown' : verdict ? 'pass' : 'fail');

/**
 * A rule worded in the anatomy's own catalog: `rule.<rule>` names it. `rule` may carry a suffix after `:` to stay unique when the
 * same rule is applied to several parts.
 */
export const check = (
  rule: string, state: AnatomyCheckState, options: { partId?: string; detail?: AnatomyText; values?: Record<string, AnatomyTextValue> } = {},
): AnatomyCheck => ({
  rule, state, label: message(`rule.${rule.split(':')[0]}`, options.values),
  ...(options.detail ? { detail: options.detail } : {}),
  ...(options.partId ? { partId: options.partId } : {}),
});
