/**
 * The refs and projects a workspace's registered models (`GET /api/llm/models`) show to be its own:
 * what an own-model ref is checked against before it is named to that workspace
 * (`workspaceModelOwner.ts`). Pure: `tenantModelRows.ts` derives it from the listing it already reads.
 */
import { EVERMIND_VENDOR_PREFIX, formatTenantModelRef, isOwnModelRef } from "@builderforce/model-artifact";

/** The part of a registered model (`tenantModelView`) this reads. */
export interface RegisteredModelView {
  slug?: unknown;
  baseModel?: unknown;
  /** The bare `<ref>` of an `evermind/<ref>` model. */
  trainedModelRef?: unknown;
  projectId?: unknown;
}

export interface RegisteredModels {
  /** Every own-model ref the registered models are known by, as `formatModelRef` writes it. */
  readonly refs: ReadonlySet<string>;
  /** The projects they were published from. */
  readonly projectIds: ReadonlySet<number>;
}

export const NO_REGISTERED_MODELS: RegisteredModels = { refs: new Set(), projectIds: new Set() };

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export function registeredModelsOf(models: readonly RegisteredModelView[]): RegisteredModels {
  const refs = new Set<string>();
  const projectIds = new Set<number>();
  for (const model of models) {
    const slug = text(model.slug);
    if (slug) refs.add(formatTenantModelRef(slug));
    const base = text(model.baseModel);
    if (isOwnModelRef(base)) refs.add(base);
    const trained = text(model.trainedModelRef);
    if (trained) refs.add(`${EVERMIND_VENDOR_PREFIX}${trained}`);
    if (typeof model.projectId === "number") projectIds.add(model.projectId);
  }
  return { refs, projectIds };
}
