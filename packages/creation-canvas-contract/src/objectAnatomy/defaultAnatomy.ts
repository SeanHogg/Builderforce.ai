/** How a kind without an entry of its own is read: its fields, its board connections, and whether anything was written in it. */
import { emptyShellProblem, TITLE_IS_CONTENT_KINDS } from '../canvasAuthoringGates.js';
import { CANVAS_FIELD_VOCABULARY } from '../canvasObjectFieldVocabulary.js';
import { isCreationObjectKind, renameLegacyKind } from '../objectKinds.js';
import { fieldParts } from './fields.js';
import { connectionFlow } from './flow.js';
import { check, connectedPart, stateOf } from './parts.js';
import { textOf } from './text.js';
import type { AnatomyInput, AnatomyCheck, ObjectAnatomy, ObjectPart } from './types.js';

/**
 * The same rule the authoring tools refuse an empty card by. That rule lets some kinds start empty (a frame, an inbox, a dispatched
 * run), and an empty one of those is neither a pass nor a fault.
 */
function contentCheck({ object }: AnatomyInput, fields: readonly ObjectPart[]): AnatomyCheck {
  const kind = renameLegacyKind(object.kind);
  const refused = isCreationObjectKind(kind)
    && emptyShellProblem(kind, { ...object.data }, CANVAS_FIELD_VOCABULARY[kind]?.content ?? []) !== null;
  const written = fields.some((part) => part.filled) || (isCreationObjectKind(kind) && TITLE_IS_CONTENT_KINDS.has(kind) && !!textOf(object.title));
  return check('has_content', refused ? 'fail' : stateOf(written || undefined), { partId: fields[0]!.id });
}

export const defaultAnatomy: ObjectAnatomy = {
  parts: (input) => [...fieldParts(input), ...connectedPart(input.object, input.board)],
  flow: ({ object, board }) => connectionFlow(object, board),
  checks: (input) => [contentCheck(input, fieldParts(input))],
};
