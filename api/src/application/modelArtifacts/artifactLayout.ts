/**
 * The R2 layout of a model artifact (docs/specs/own-model.md §3): every file of a new
 * artifact lives at `models/<tenantId>/<artifactId>/<path>`. The prefix IS the Evermind
 * runtime's ref for an Evermind artifact (`<ref>/model.evermind`, `<ref>/tokenizer.json`,
 * application/llm/evermindRuntime.ts), so no second layout exists for it.
 *
 * Backfilled rows (migration 1422) keep their legacy prefixes: `evermind-models/<tenantId>/…`,
 * `evermind/project/<tenantId>/…` and `ide/artifacts/<projectId>/…`.
 */
import { isSafeArtifactPath } from '@builderforce/model-artifact';
import { PROJECT_EVERMIND_ROOT } from '../llm/projectEvermind/head';

export const MODEL_ARTIFACT_ROOT = 'models';

/** The legacy R2 key prefix under which published Evermind models live (`evermind-models/<tenantId>/…`).
 *  Declared here, with the rest of the layout, so the layout never loads the Evermind runtime. */
export const EVERMIND_MODEL_ROOT = 'evermind-models';

export function artifactR2Prefix(tenantId: number, artifactId: string): string {
  return `${MODEL_ARTIFACT_ROOT}/${tenantId}/${artifactId}`;
}

export function artifactFileKey(r2Prefix: string, path: string): string {
  return `${r2Prefix}/${path}`;
}

/** The content type an artifact file is stored with when the upload declared none. */
export const ARTIFACT_CONTENT_TYPE_FALLBACK = 'application/octet-stream';

/** The stored content type of a file: the declared one, trimmed, else the fallback. Both upload doors use it. */
export function artifactContentType(declared: string | null | undefined): string {
  return declared?.trim() || ARTIFACT_CONTENT_TYPE_FALLBACK;
}

/** The R2 roots whose second segment is the owning tenant's id. */
const TENANT_KEYED_ROOTS: readonly string[] = [MODEL_ARTIFACT_ROOT, EVERMIND_MODEL_ROOT, PROJECT_EVERMIND_ROOT];

/**
 * An Evermind ref this tenant owns BY ITS LAYOUT: a new artifact prefix, a legacy published
 * ref, or one of its project Evermind versions. A ref with a `.`/`..` or empty segment (or
 * anything `normaliseArtifactPath` refuses) is never owned, so a prefix match cannot be walked
 * into another tenant's folder. Used by the rollback path and by the Evermind vendor's tenant
 * check (`ownModelRefScope.ts`); a legacy prefix that carries no tenant id is resolved through
 * `model_artifacts` there instead.
 */
export function isTenantEvermindRef(tenantId: number, ref: string): boolean {
  if (normaliseArtifactPath(ref) !== ref) return false;
  return TENANT_KEYED_ROOTS.some((root) => ref.startsWith(`${root}/${tenantId}/`));
}

/** Every root of the layout: the tenant-keyed ones, and the backfilled one keyed by project (`ide/artifacts/<projectId>/…`). */
const ARTIFACT_ROOTS: readonly string[] = [...TENANT_KEYED_ROOTS, 'ide/artifacts'];

/**
 * Whether `ref` cannot be one artifact's folder of `tenantId`: it is no safe path, it is a root of the
 * layout or a parent of one (every tenant's files lie under it), or it lies under a tenant-keyed root and
 * names another tenant, or none. A legacy prefix that carries no tenant id is not refused here.
 */
export function isForeignArtifactPrefix(tenantId: number, ref: string): boolean {
  if (normaliseArtifactPath(ref) !== ref) return true;
  if (ARTIFACT_ROOTS.some((root) => `${root}/`.startsWith(`${ref}/`))) return true;
  return TENANT_KEYED_ROOTS.some((root) => ref.startsWith(`${root}/`)) && !isTenantEvermindRef(tenantId, ref);
}

/**
 * A file path inside an artifact, as written, or null when it is unsafe — THE shared rule
 * (`isSafeArtifactPath`, `@builderforce/model-artifact`): empty, absolute, a `.`/`..`, empty or
 * blank segment, a backslash, a `:`, a control character, or over the length bound. The path
 * becomes part of an R2 key, so anything that could climb out of the prefix is refused, never
 * repaired — and never trimmed: the API accepts exactly the paths every client keeps, no more.
 */
export function normaliseArtifactPath(path: string): string | null {
  return isSafeArtifactPath(path) ? path : null;
}
