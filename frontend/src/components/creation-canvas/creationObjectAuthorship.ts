import type { CreationObjectKind } from './types';
import { isSpecObjectKind, specFieldGuidance } from '@/lib/specObjects';
import { emptyShellProblem as contractEmptyShellProblem } from '@builderforce/creation-canvas-contract';
import { creationObjectContentFields } from './creationObjectRegistry';

/*
 * Authorship: whether an object carries WORK or is an empty shell handed back to the user. The rules live in
 * `@builderforce/creation-canvas-contract` (`canvasAuthoringGates.ts`) so the API's server-side canvas tools enforce the
 * same ones; this module supplies the one thing only the browser knows — the registry's content fields for a kind — and a
 * spec kind's field guidance.
 */
export { TITLE_IS_CONTENT_KINDS, isAuthored } from '@builderforce/creation-canvas-contract';

/**
 * Why this authored patch would land as an EMPTY SHELL, or null when it carries work. A spec kind is taught its shape HERE,
 * at the moment it was authored wrong, rather than in the tool description for every kind on every turn (~225 KB across
 * the vocabularies).
 */
export function emptyShellProblem(kind: CreationObjectKind, authored: Record<string, unknown>): string | null {
  return contractEmptyShellProblem(kind, authored, creationObjectContentFields(kind), isSpecObjectKind(kind) ? specFieldGuidance(kind) : undefined);
}
