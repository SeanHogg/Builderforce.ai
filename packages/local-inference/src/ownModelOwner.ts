/**
 * The ownership rule (`tenantOwner.ts`) for ANY spelling of an own-model ref: whatever names the model
 * (a stage's choice, a served call), it may be named to a workspace only when that workspace is shown to
 * own it. The grammar is `parseModelRef`'s; a spelling it cannot read is still recognised as an own model
 * (`isOwnModelRef`), and then nothing shows whose it is.
 */
import { formatModelRef, isOwnModelRef, parseModelRef } from '@builderforce/model-artifact';
import type { LocalCatalogModel } from './catalog.js';
import { formatLocalModelRef, isTenantModelRef, parseDirectModelRef, parseLocalModelRef } from './ref.js';
import { tenantModelOwner, type TenantModelOwner } from './tenantOwner.js';

/** What a host can show about the workspace a model would be named to. Each is asked only for the spelling it answers. */
export interface WorkspaceModelFacts {
  /** The workspace; undefined when none is known. */
  tenantId(): number | undefined;
  /** The row of a tenant artifact's model on this machine, or in the workspace's listing. */
  rowOf(ref: string): Pick<LocalCatalogModel, 'source'> | undefined;
  /** Whether the workspace's registered models include `ref` (`tenant_model:<slug>`, or an `evermind/<ref>` one of them serves). */
  isRegistered(ref: string): boolean;
  /** Whether the project is the workspace's. */
  hasProject(projectId: number): boolean;
}

/**
 * Whether a ref `parseModelRef` cannot read may still name an own model. `isOwnModelRef` matches any `evermind` segment,
 * so a ref whose grammar says who serves the model is read by what it serves: an Ollama tag or another vendor's model that
 * merely carries the word is nobody's. Every other match (a malformed pin, `openrouter/evermind-…`) stays unproven.
 */
function mayBeOwnModel(ref: string): boolean {
  if (!isOwnModelRef(ref)) return false;
  const served = parseLocalModelRef(ref) ?? parseDirectModelRef(ref);
  if (!served || ('vendor' in served && served.vendor.toLowerCase() === 'evermind')) return true;
  return parseModelRef(served.model.toLowerCase()) !== null;
}

/** Whose the model `ref` names is; undefined when `ref` is not an own-model ref (a pool or catalog model belongs to nobody). */
export function ownModelRefOwner(ref: string, workspace: WorkspaceModelFacts): TenantModelOwner | undefined {
  const text = ref.trim();
  if (isTenantModelRef(text)) return tenantModelOwner(workspace.rowOf(text), workspace.tenantId());
  const parsed = parseModelRef(text);
  if (!parsed) return mayBeOwnModel(text) ? 'unknown' : undefined;
  if (parsed.kind === 'evermind' && parsed.project) {
    const tenantId = workspace.tenantId();
    if (tenantId === undefined) return 'unknown';
    return parsed.project.tenantId === tenantId ? 'own' : 'other';
  }
  const shown = parsed.kind === 'project-evermind' ? workspace.hasProject(parsed.projectId) : workspace.isRegistered(formatModelRef(parsed));
  return shown ? 'own' : 'unknown';
}

/**
 * What a call is booked under when its model may not be named: its engine is kept (`local/<engine>/unknown`,
 * the name a call with no usable model already gets), and a ref that names no engine is `auto`.
 */
export function unnamedModelRef(ref: string): string {
  const local = parseLocalModelRef(ref.trim());
  return local ? formatLocalModelRef(local.provider, 'unknown') : 'auto';
}
