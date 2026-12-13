import type { CreationObjectKind } from './types';
import { creationObjectMutableFields, isSensitiveMutationKey } from './creationObjectRegistry';
import { applyFieldAliases, CREATION_FIELD_ALIASES } from '@builderforce/creation-canvas-contract';

/**
 * What `sanitizeCreationObjectPatch` threw away, so a tool can SAY so.
 *
 * The sanitizer drops undeclared and sensitive keys silently, which left a model that sent
 * `role`/`skills`/`bio` believing its agents were configured (2026-12-08). A tool result
 * that names the dropped keys and the kind's accepted fields lets the model correct itself.
 */
function patchRejections(kind: CreationObjectKind, fields: unknown): { dropped: string[]; ignored: Record<string, string> } {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return { dropped: [], ignored: {} };
  const allowed = new Set(creationObjectMutableFields(kind));
  const aliased = applyFieldAliases(kind, fields as Record<string, unknown>);
  const unaccepted = Object.keys(aliased.fields).filter((key) => !allowed.has(key) || isSensitiveMutationKey(key));
  return { dropped: [...unaccepted, ...Object.keys(aliased.ignored)], ignored: { ...aliased.ignored } };
}

/** Keys a patch sent that were not saved: undeclared or sensitive keys, and aliases ignored because their declared field was also sent. */
export function droppedPatchKeys(kind: CreationObjectKind, fields: unknown): string[] {
  return patchRejections(kind, fields).dropped;
}

/** The result fragment a tool spreads into its answer when keys were dropped; empty when none were. */
export function droppedFieldsReport(kind: CreationObjectKind, fields: unknown): Record<string, unknown> {
  const { dropped: droppedFields, ignored } = patchRejections(kind, fields);
  if (!droppedFields.length) return {};
  return {
    droppedFields,
    acceptedFields: creationObjectMutableFields(kind),
    warning: `These fields are not accepted by ${kind} and were NOT saved: ${droppedFields.join(', ')}. Resend them under an accepted field name with canvas_update_object.${Object.values(ignored).length ? ` (${Object.values(ignored).join('; ')})` : ''}`,
  };
}

/** A line stating each kind's accepted fields (and aliases), for a tool description. */
export function acceptedFieldsGuidance(kinds: readonly CreationObjectKind[]): string {
  return kinds.map((kind) => {
    const aliases = Object.entries(CREATION_FIELD_ALIASES[kind] ?? {}).map(([from, to]) => `${from}→${to}`);
    return `${kind}: ${creationObjectMutableFields(kind).join(', ')}${aliases.length ? ` (aliases: ${aliases.join(', ')})` : ''}`;
  }).join('; ');
}
