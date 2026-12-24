/**
 * The ONE rule for an `evermind/<ref>` model a tenant names: the weights at `<ref>` must be the
 * tenant's own (`OwnModelRefScope.owns`, ownModelRefScope.ts). It is applied wherever such a ref
 * enters or leaves the system:
 *
 *   - a tenant model's create / update (`baseModel`, the deprecated `trainedModelRef`) — so a row
 *     can never be pointed at another tenant's prefix ({@link assertOwnedModelRefs});
 *   - the legacy serving path of a row with no artifact (`resolveServing`);
 *   - every route that loads a published model's weights (`publishedEvermind`);
 *   - the gateway pin and the Evermind vendor itself (they check again before a byte is read).
 *
 * A refusal is {@link OwnModelNotOwnedError} (403, code `model_not_owned`).
 */
import { EVERMIND_VENDOR_PREFIX } from '@builderforce/model-artifact';
import { StatusError } from '../../domain/shared/errors';
import type { OwnModelRefScope } from './ownModelRefScope';

/** A pin on Evermind weights the caller's tenant does not own. 403, with a machine-readable code. */
export class OwnModelNotOwnedError extends StatusError<403> {
  constructor() {
    super('This model is not available to this workspace.', 403, { fields: { code: 'model_not_owned' } });
    this.name = 'OwnModelNotOwnedError';
  }
}

/** The R2 ref an `evermind/<ref>` model names, or null when `model` is not an Evermind model. */
export function evermindRefOf(model: string | null | undefined): string | null {
  const text = model?.trim();
  if (!text || !text.startsWith(EVERMIND_VENDOR_PREFIX)) return null;
  return text.slice(EVERMIND_VENDOR_PREFIX.length);
}

/** The Evermind refs a tenant-model write would store: `baseModel` (`evermind/<ref>`) and `trainedModelRef` (a bare ref). */
function writtenRefs(input: { baseModel?: string | null; trainedModelRef?: string | null }): string[] {
  const refs: string[] = [];
  const base = evermindRefOf(input.baseModel);
  if (base !== null) refs.push(base);
  const trained = input.trainedModelRef?.trim();
  if (trained) refs.push(trained);
  return refs;
}

/** Throw {@link OwnModelNotOwnedError} unless every Evermind ref a tenant-model write names is the tenant's own. */
export async function assertOwnedModelRefs(
  scope: Pick<OwnModelRefScope, 'owns'>,
  input: { baseModel?: string | null; trainedModelRef?: string | null },
): Promise<void> {
  for (const ref of writtenRefs(input)) {
    if (!(await scope.owns(ref))) throw new OwnModelNotOwnedError();
  }
}
