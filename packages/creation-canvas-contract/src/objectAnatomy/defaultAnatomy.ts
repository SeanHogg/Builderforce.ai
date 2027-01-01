/** How a kind without an entry of its own is read: its fields, its board connections, and whether anything was written in it. */
import { emptyShellProblem } from '../canvasAuthoringGates.js';
import { CANVAS_FIELD_VOCABULARY } from '../canvasObjectFieldVocabulary.js';
import { isCreationObjectKind, renameLegacyKind } from '../objectKinds.js';
import { fieldParts } from './fields.js';
import { connectionFlow } from './flow.js';
import { check, connectedPart, stateOf } from './parts.js';
import type { AnatomyInput, AnatomyCheck, ObjectAnatomy } from './types.js';

/** The same rule the authoring tools refuse an empty card by. */
function contentCheck(input: AnatomyInput): AnatomyCheck {
  const kind = renameLegacyKind(input.object.kind);
  const written = isCreationObjectKind(kind)
    ? emptyShellProblem(kind, { ...input.object.data }, CANVAS_FIELD_VOCABULARY[kind]?.content ?? []) === null
    : undefined;
  const [first] = fieldParts(input);
  return check('has_content', stateOf(written), { ...(first ? { partId: first.id } : {}) });
}

export const defaultAnatomy: ObjectAnatomy = {
  parts: (input) => [...fieldParts(input), ...connectedPart(input.object, input.board)],
  flow: ({ object, board }) => connectionFlow(object, board),
  checks: (input) => [contentCheck(input)],
};
