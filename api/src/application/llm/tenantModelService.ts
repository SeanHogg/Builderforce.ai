/**
 * tenant_models — the tenant "LLM" object (migration 0211).
 *
 * A tenant defines a reusable, named model config = { base model + system prompt +
 * params (+ optional persona / BYO key / future trained model) }. Any surface — a
 * cloud agent, an on-prem host, or the Designer Brain — selects it by the ref
 * `tenant_model:<slug>`, and {@link resolveTenantModel} expands that ref into the
 * concrete base model + system directives + sampling params to apply at run time.
 *
 * This is the ONE resolver every surface shares (DRY): the gateway
 * `/v1/chat/completions` route resolves it for Brain/on-prem/external callers, and
 * the cloud run host (`cloudRunHost.ts`, ahead of `openRun` → `runAgent`) resolves it for V2 runs. No
 * surface re-implements the expansion.
 */
import { and, eq } from 'drizzle-orm';
import { tenantModels, marketplacePersonas } from '../../infrastructure/database/schema';
import { findTenantModelWithArtifact, listTenantModelsWithArtifact } from '../../infrastructure/modelArtifacts/tenantModelArtifactRead';
import { resolveServing, type TenantModelServing } from './tenantModelResolution';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import type { Db } from '../../infrastructure/database/connection';
import {
  getOrSetCached,
  getCacheVersion,
  bumpCacheVersion,
} from '../../infrastructure/cache/readThroughCache';
import { slugify as slugifyBase } from '@builderforce/creation-canvas-contract';
import { TENANT_MODEL_PREFIX, localEngineRefusal } from '@builderforce/model-artifact';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';
import { parseJsonObject } from '../../domain/shared/json';
import { tenantModelRoles } from '../modelArtifacts/tenantRoutingRows';
import { ownModelRefScopeFor } from '../../infrastructure/modelArtifacts/ownModelRefScopeBinding';
import { assertOwnedModelRefs } from '../modelArtifacts/ownedEvermindRef';
import { artifactsVersionKey } from '../modelArtifacts/artifactReads';
import { reportTenantModelListCut } from '../modelArtifacts/tenantModelListCut';
import type { Env } from '../../env';

/** The ref prefix a model field carries to point at a tenant model — the ref grammar's ONE
 *  spelling (`@builderforce/model-artifact`), kept under this module's old name. */
export const TENANT_MODEL_REF_PREFIX = TENANT_MODEL_PREFIX;

export type TenantModelRow = typeof tenantModels.$inferSelect;

export interface TenantModelInput {
  name: string;
  baseModel?: string | null;
  systemPrompt?: string | null;
  params?: Record<string, unknown> | null;
  personaId?: string | null;
  providerKey?: string | null;
  /** @deprecated (1422) Written alongside `artifactId` during expand/contract so the previous Worker still resolves. */
  trainedModelRef?: string | null;
  /** The registered artifact (`model_artifacts`, 1422). Set through `registerArtifact`. */
  artifactId?: string | null;
  visibility?: 'private' | 'tenant';
  /** Create only: a Project Evermind registration (`live`, one per project — 1422's partial unique index). */
  liveProjectId?: number | null;
}

/** The expanded form a run applies. `baseModel: null` = run on the plan default. */
export interface ResolvedTenantModel {
  id: string;
  slug: string;
  name: string;
  baseModel: string | null;
  /** The registered artifact, when there is one. */
  artifactId: string | null;
  /** Cloud, or a device-only artifact the cloud must refuse (`assertCloudServable`). */
  serving: TenantModelServing;
  /** Compiled system directives (the model's system prompt + any persona block). */
  directives: string | null;
  /** Sampling params (temperature/top_p/…) to apply when the caller didn't set them. */
  params: Record<string, unknown>;
  /** Provider whose BYO key to route through (e.g. 'anthropic'); null = managed. */
  providerKey: string | null;
}

/** Cache version key per tenant — bumped on any write so list/resolve (and the routing rows) age out together. */
export function tenantModelsVersionKey(tenantId: number): string {
  return `tenant_models:${tenantId}`;
}
const versionKey = tenantModelsVersionKey;

function slugify(s: string): string {
  return slugifyBase(s, { maxLength: 80, fallback: 'model' });
}

function safeParams(v: unknown): Record<string, unknown> {
  return parseJsonObject(v);
}

/** Ensure (tenant, slug) uniqueness by suffixing on clash. */
async function uniqueSlug(db: Db, tenantId: number, base: string, excludeId: string | null): Promise<string> {
  const [clash] = await db
    .select({ id: tenantModels.id })
    .from(tenantModels)
    .where(and(eq(tenantModels.tenantId, tenantId), eq(tenantModels.slug, base)));
  if (!clash || clash.id === excludeId) return base;
  return `${base}-${Math.abs(hash(`${tenantId}:${base}:${excludeId ?? ''}`)).toString(36).slice(0, 5)}`;
}

/** Tiny deterministic hash (no Date.now/random — keeps slugs stable on retry). */
function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; }
  return h;
}

/**
 * Public view (no internal columns beyond what the editor needs). `roles` is the normalised
 * role opt-in (`params.roles`, known roles only — `tenantModelRoles`, the routing loader's own
 * reading), so a client (the VSIX's local stage models) reads roles without re-parsing params.
 */
export function tenantModelView(r: TenantModelRow) {
  const params = safeParams(r.params);
  return {
    id: r.id,
    slug: r.slug,
    ref: `${TENANT_MODEL_REF_PREFIX}${r.slug}`,
    name: r.name,
    baseModel: r.baseModel,
    systemPrompt: r.systemPrompt,
    params,
    roles: tenantModelRoles(params) as string[],
    personaId: r.personaId,
    providerKey: r.providerKey,
    trainedModelRef: r.trainedModelRef,
    artifactId: r.artifactId,
    live: r.live,
    projectId: r.projectId,
    visibility: r.visibility,
    updatedAt: r.updatedAt,
  };
}

/**
 * A tenant's models, last updated first (cached), up to the ceiling every unpaged list has; a cut is reported once per
 * load. `unavailableReason`: why no engine can serve the model, null when none is known. The key's `r2` is the shape
 * with that field: an entry cached by an older Worker is never read as one.
 */
export async function listTenantModels(env: Env, db: Db, tenantId: number) {
  const version = await getCacheVersion(env, versionKey(tenantId));
  return getOrSetCached(
    env,
    `tenant_models:list:r2:${tenantId}:v:${version}`,
    async () => {
      const models = await listTenantModelsWithArtifact(db, tenantId, LIST_ROW_CAP);
      if (models.length === LIST_ROW_CAP) await reportTenantModelListCut(db, tenantId, models.length);
      return models.map(({ row, artifact }) => ({ ...tenantModelView(row), unavailableReason: (artifact && localEngineRefusal(artifact)) ?? null }));
    },
    { kvTtlSeconds: 120 },
  );
}

export async function createTenantModel(
  env: Env,
  db: Db,
  tenantId: number,
  createdBy: string | null,
  input: TenantModelInput,
) {
  // A row may only name Evermind weights this tenant owns (403 model_not_owned otherwise).
  await assertOwnedModelRefs(ownModelRefScopeFor(env ?? {}, tenantId), input);
  const slug = await uniqueSlug(db, tenantId, slugify(input.name), null);
  const [row] = await db
    .insert(tenantModels)
    .values({
      tenantId,
      createdBy: createdBy ?? null,
      name: input.name.trim(),
      slug,
      baseModel: input.baseModel?.trim() || null,
      systemPrompt: input.systemPrompt ?? null,
      params: safeParams(input.params),
      personaId: input.personaId || null,
      providerKey: input.providerKey?.trim() || null,
      trainedModelRef: input.trainedModelRef?.trim() || null,
      artifactId: input.artifactId || null,
      visibility: input.visibility ?? 'tenant',
      ...(input.liveProjectId ? { live: true, projectId: input.liveProjectId } : {}),
    })
    .returning();
  await bumpCacheVersion(env, versionKey(tenantId));
  return row ? tenantModelView(row) : null;
}

export async function updateTenantModel(
  env: Env,
  db: Db,
  tenantId: number,
  id: string,
  input: Partial<TenantModelInput>,
) {
  await assertOwnedModelRefs(ownModelRefScopeFor(env ?? {}, tenantId), input);
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (input.name != null) set.name = input.name.trim();
  if (input.baseModel !== undefined) set.baseModel = input.baseModel?.trim() || null;
  if (input.systemPrompt !== undefined) set.systemPrompt = input.systemPrompt ?? null;
  if (input.params !== undefined) set.params = safeParams(input.params);
  if (input.personaId !== undefined) set.personaId = input.personaId || null;
  if (input.providerKey !== undefined) set.providerKey = input.providerKey?.trim() || null;
  if (input.trainedModelRef !== undefined) set.trainedModelRef = input.trainedModelRef?.trim() || null;
  if (input.artifactId !== undefined) set.artifactId = input.artifactId || null;
  if (input.visibility !== undefined) set.visibility = input.visibility;
  const [row] = await db
    .update(tenantModels)
    .set(set)
    .where(and(eq(tenantModels.id, id), eq(tenantModels.tenantId, tenantId)))
    .returning();
  await bumpCacheVersion(env, versionKey(tenantId));
  return row ? tenantModelView(row) : null;
}

/** One tenant model by slug (uncached: a write path reads it just before writing). */
export async function findTenantModelBySlug(db: Db, tenantId: number, slug: string) {
  const [row] = await db
    .select()
    .from(tenantModels)
    .where(and(eq(tenantModels.tenantId, tenantId), eq(tenantModels.slug, slug)));
  return row ? tenantModelView(row) : null;
}

/** A project's live Project Evermind registration (uncached: the merge path reads it just before writing). */
export async function findLiveTenantModel(db: Db, tenantId: number, projectId: number) {
  const [row] = await db
    .select()
    .from(tenantModels)
    .where(and(eq(tenantModels.tenantId, tenantId), eq(tenantModels.projectId, projectId), eq(tenantModels.live, true)));
  return row ? tenantModelView(row) : null;
}

export type TenantModelView = ReturnType<typeof tenantModelView>;

/** The tenant-model writes `registerArtifact` depends on, bound to one env + db (its port's adapter). */
export function tenantModelWriter(env: Env, db: Db) {
  return {
    findBySlug: (tenantId: number, slug: string) => findTenantModelBySlug(db, tenantId, slug),
    findLiveForProject: (tenantId: number, projectId: number) => findLiveTenantModel(db, tenantId, projectId),
    create: (tenantId: number, createdBy: string | null, input: TenantModelInput) => createTenantModel(env, db, tenantId, createdBy, input),
    update: (tenantId: number, id: string, input: Partial<TenantModelInput>) => updateTenantModel(env, db, tenantId, id, input),
  };
}

export async function deleteTenantModel(env: Env, db: Db, tenantId: number, id: string): Promise<boolean> {
  const [row] = await db
    .delete(tenantModels)
    .where(and(eq(tenantModels.id, id), eq(tenantModels.tenantId, tenantId)))
    .returning({ id: tenantModels.id });
  await bumpCacheVersion(env, versionKey(tenantId));
  return !!row;
}

/** Compile a marketplace persona body into a short system directive block. */
function compilePersonaBlock(persona: unknown): string | null {
  const o = persona && typeof persona === 'object' ? (persona as Record<string, unknown>) : null;
  if (!o) return null;
  const str = (k: string) => (typeof o[k] === 'string' ? (o[k] as string).trim() : '');
  const lines = [
    str('voice') && `Voice: ${str('voice')}`,
    str('perspective') && `Perspective: ${str('perspective')}`,
    str('decisionStyle') && `Decision style: ${str('decisionStyle')}`,
    str('systemDirectives'),
  ].filter(Boolean);
  return lines.length ? lines.join('\n') : null;
}

/**
 * Expand a `tenant_model:<slug>` ref into the concrete model to run. Returns null
 * when `ref` is not a tenant-model ref OR the slug doesn't resolve for this tenant
 * (callers then treat the ref as an unknown model → plan default). Cached per
 * tenant + slug, versioned so an edit takes effect on the next run.
 */
/**
 * The resolve cache key: the tenant-model version AND the artifact version. `r2` = the shape
 * with `serving` (1422); an entry cached by an older Worker is never read as one.
 */
export function tenantModelResolveKey(tenantId: number, slug: string, modelsVersion: string | number, artifactsVersion: string | number): string {
  return `tenant_models:resolve:r2:${tenantId}:${slug}:v:${modelsVersion}:a:${artifactsVersion}`;
}

export async function resolveTenantModel(
  env: Env,
  db: Db,
  tenantId: number,
  ref: string | undefined | null,
): Promise<ResolvedTenantModel | null> {
  if (!ref || !ref.startsWith(TENANT_MODEL_REF_PREFIX)) return null;
  const slug = ref.slice(TENANT_MODEL_REF_PREFIX.length).trim();
  if (!slug) return null;

  // BOTH tokens: a tenant-model edit AND a stored / discarded artifact re-resolve, so the
  // ownership verdict (`scope.owns`) is never served from before an artifact went away.
  const [version, artifactsVersion] = await Promise.all([
    getCacheVersion(env, versionKey(tenantId)),
    getCacheVersion(env, artifactsVersionKey(tenantId)),
  ]);
  return getOrSetCached(
    env,
    tenantModelResolveKey(tenantId, slug, version, artifactsVersion),
    async (): Promise<ResolvedTenantModel | null> => {
      const hit = await findTenantModelWithArtifact(db, tenantId, slug);
      if (!hit) return null;
      const { row, artifact } = hit;

      let personaBlock: string | null = null;
      if (row.personaId) {
        const [p] = await db
          .select({ persona: marketplacePersonas.persona })
          .from(marketplacePersonas)
          .where(scopedToTenant(marketplacePersonas, tenantId, eq(marketplacePersonas.id, row.personaId)));
        if (p) personaBlock = compilePersonaBlock(p.persona);
      }

      const directives = [row.systemPrompt?.trim() || null, personaBlock]
        .filter(Boolean)
        .join('\n\n') || null;

      // The registered artifact's format picks the serving path (tenantModelResolution.ts);
      // a row without one keeps the legacy `baseModel` / `trained_model_ref` path.
      const scope = ownModelRefScopeFor(env ?? {}, tenantId);
      const { baseModel, serving } = await resolveServing(row, artifact, (ref) => scope.owns(ref));

      return {
        id: row.id,
        slug: row.slug,
        name: row.name,
        baseModel,
        artifactId: row.artifactId,
        serving,
        directives,
        params: safeParams(row.params),
        providerKey: row.providerKey?.trim() || null,
      };
    },
    { kvTtlSeconds: 120 },
  );
}
