/**
 * Superadmin module use cases — the platform module catalogue (list / create / patch /
 * delete) and per-member module grants. Routes parse, authorise and audit; the
 * queries, the `permissions` jsonb coercion and the permission-cache drops live here.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { platformModules, tenantMemberModules } from '../../infrastructure/database/schema';
import { coerceStringArray } from '../../domain/shared/jsonColumn';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';
import { invalidateMemberPermissions } from '../rbac/effectivePermissions';

/** A module row as the API returns it: `permissions` coerced to a string array. */
export function moduleView<M extends { permissions: unknown }>(mod: M) {
  return { ...mod, permissions: coerceStringArray(mod.permissions) };
}

export async function listPlatformModules(db: Db) {
  const rows = await db.select().from(platformModules).orderBy(platformModules.name).limit(LIST_ROW_CAP);
  return rows.map((m) => ({
    ...moduleView(m),
    createdAt: m.createdAt?.toISOString() ?? null,
    updatedAt: m.updatedAt?.toISOString() ?? null,
  }));
}

export interface ModuleCreateInput {
  /** Already validated non-empty by the route. */
  name: string;
  slug?: string | null;
  description?: string | null;
  baseRole?: string | null;
  permissions?: string[] | null;
}

export async function createPlatformModule(db: Db, input: ModuleCreateInput, actorId: string) {
  const name = input.name.trim();
  const slug = input.slug?.trim() || name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
  const [mod] = await db
    .insert(platformModules)
    .values({
      name,
      slug,
      description: input.description?.trim() ?? null,
      baseRole: input.baseRole ?? null,
      // `platform_modules.permissions` is a jsonb column typed `string[]` — the array
      // goes in as an array. Stringifying it stored a JSON string INSIDE the jsonb,
      // which read back as a string that every permission check then failed to match.
      permissions: input.permissions ?? [],
      isBuiltin: false,
      createdBy: actorId,
    })
    .returning();
  return mod!;
}

export interface ModulePatchInput {
  name?: string | null;
  description?: string | null;
  baseRole?: string | null;
  permissions?: string[];
}

/** The patched module, or `null` when the id matches none. */
export async function patchPlatformModule(db: Db, id: string, body: ModulePatchInput) {
  const [mod] = await db
    .update(platformModules)
    .set({
      ...(body.name && { name: body.name.trim() }),
      ...(body.description !== undefined && { description: body.description }),
      ...(body.baseRole !== undefined && { baseRole: body.baseRole }),
      ...(body.permissions !== undefined && { permissions: body.permissions }),
      updatedAt: new Date(),
    })
    .where(eq(platformModules.id, id))
    .returning();
  return mod ?? null;
}

export type DeleteModuleResult = { ok: true; name: string } | { ok: false; reason: 'not_found' | 'builtin' };

/** Delete a custom module; a missing id and a built-in module are refused. */
export async function deletePlatformModule(db: Db, id: string): Promise<DeleteModuleResult> {
  const [mod] = await db
    .select({ isBuiltin: platformModules.isBuiltin, name: platformModules.name })
    .from(platformModules)
    .where(eq(platformModules.id, id))
    .limit(1);
  if (!mod) return { ok: false, reason: 'not_found' };
  if (mod.isBuiltin) return { ok: false, reason: 'builtin' };
  await db.delete(platformModules).where(eq(platformModules.id, id));
  return { ok: true, name: mod.name };
}

/** Grant a module to a member (idempotent) and drop their cached permission set. */
export async function assignMemberModule(
  db: Db,
  env: Env,
  grant: { tenantId: number; userId: string; moduleId: string; grantedBy: string },
): Promise<void> {
  await db.insert(tenantMemberModules).values(grant).onConflictDoNothing();
  await invalidateMemberPermissions(env, grant.tenantId, grant.userId);
}

/** Revoke a module from a member and drop their cached permission set. */
export async function removeMemberModule(
  db: Db,
  env: Env,
  target: { tenantId: number; userId: string; moduleId: string },
): Promise<void> {
  await db.delete(tenantMemberModules).where(
    and(
      eq(tenantMemberModules.tenantId, target.tenantId),
      eq(tenantMemberModules.userId, target.userId),
      eq(tenantMemberModules.moduleId, target.moduleId),
    ),
  );
  await invalidateMemberPermissions(env, target.tenantId, target.userId);
}
