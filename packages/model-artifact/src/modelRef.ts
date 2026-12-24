/**
 * The model-ref grammar: how a model field names a model the enterprise owns.
 *
 * ONE spelling for a published model: `tenant_model:<slug>`. The parser still READS the
 * older spellings for one release (expand/contract): `project_evermind:<projectId>` (a pin
 * on a project's live Evermind head), `evermind/<ref>` (a direct Evermind route) and its
 * per-version project form `evermind/project/<tenantId>/<projectId>/v<n>`. These prefixes
 * were spelled separately in the gateway, the Brain, the VSIX and the run policy; this is
 * now the only place they are written (`scripts/check-own-model-ref.mjs` holds that).
 */

export const TENANT_MODEL_PREFIX = 'tenant_model:';
/** Legacy: read for one release, then contracted away into a `tenant_models` row. */
export const PROJECT_EVERMIND_PREFIX = 'project_evermind:';
export const EVERMIND_VENDOR_PREFIX = 'evermind/';

/** Every prefix that marks an own-model ref, for consumers that match by prefix (the run policy). */
export const OWN_MODEL_REF_PREFIXES: readonly string[] = [TENANT_MODEL_PREFIX, PROJECT_EVERMIND_PREFIX, EVERMIND_VENDOR_PREFIX];

export type ModelRef =
  | { kind: 'tenant'; slug: string }
  | { kind: 'project-evermind'; projectId: number }
  | {
      kind: 'evermind';
      /** Everything after `evermind/`. */
      ref: string;
      /** Set for the per-version project spelling `evermind/project/<t>/<p>/v<n>`. */
      project?: { tenantId: number; projectId: number; version: number };
    };

const PROJECT_VERSION_REF = /^project\/(\d+)\/(\d+)\/v(\d+)$/;

function positiveInt(text: string): number | null {
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** The ref `s` names, or `null` when it is not an own-model ref (or is malformed). */
export function parseModelRef(s: string | null | undefined): ModelRef | null {
  if (typeof s !== 'string') return null;
  const text = s.trim();
  if (text.startsWith(TENANT_MODEL_PREFIX)) {
    const slug = text.slice(TENANT_MODEL_PREFIX.length).trim();
    return slug ? { kind: 'tenant', slug } : null;
  }
  if (text.startsWith(PROJECT_EVERMIND_PREFIX)) {
    const projectId = positiveInt(text.slice(PROJECT_EVERMIND_PREFIX.length).trim());
    return projectId === null ? null : { kind: 'project-evermind', projectId };
  }
  if (text.startsWith(EVERMIND_VENDOR_PREFIX)) {
    const ref = text.slice(EVERMIND_VENDOR_PREFIX.length);
    if (!ref) return null;
    const version = PROJECT_VERSION_REF.exec(ref);
    if (!version) return { kind: 'evermind', ref };
    const [tenantId, projectId, n] = [positiveInt(version[1]!), positiveInt(version[2]!), positiveInt(version[3]!)];
    if (tenantId === null || projectId === null || n === null) return { kind: 'evermind', ref };
    return { kind: 'evermind', ref, project: { tenantId, projectId, version: n } };
  }
  return null;
}

export function formatTenantModelRef(slug: string): string {
  return `${TENANT_MODEL_PREFIX}${slug}`;
}

/** The string a parsed ref is written as. Round-trips {@link parseModelRef} for every spelling. */
export function formatModelRef(ref: ModelRef): string {
  switch (ref.kind) {
    case 'tenant':
      return formatTenantModelRef(ref.slug);
    case 'project-evermind':
      return `${PROJECT_EVERMIND_PREFIX}${ref.projectId}`;
    case 'evermind':
      return `${EVERMIND_VENDOR_PREFIX}${ref.ref}`;
  }
}

export function isTenantModelRef(s: string | null | undefined): boolean {
  return typeof s === 'string' && s.startsWith(TENANT_MODEL_PREFIX);
}

export function isProjectEvermindRef(s: string | null | undefined): boolean {
  return typeof s === 'string' && s.startsWith(PROJECT_EVERMIND_PREFIX);
}

/**
 * True when a model id names the tenant's OWN model rather than a stock pool model: any
 * `evermind` vendor segment (`evermind/…`, `openrouter/evermind-…`), or a `project_evermind:`
 * / `tenant_model:` pin. The same answer the Brain's `isEvermindModel` regex gave, kept so a
 * trace read before and after this move classifies identically.
 */
export function isOwnModelRef(s: string | null | undefined): boolean {
  if (typeof s !== 'string') return false;
  if (/(^|\/)evermind\b/i.test(s)) return true;
  const lower = s.toLowerCase();
  return lower.startsWith(PROJECT_EVERMIND_PREFIX) || lower.startsWith(TENANT_MODEL_PREFIX);
}
