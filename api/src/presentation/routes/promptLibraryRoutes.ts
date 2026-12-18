/**
 * Prompt Library routes – /api/prompts
 *
 * Versioned prompt templates with a PUBLIC gallery. Public browse/use endpoints
 * require no auth (so the library can be shared openly); everything that reads or
 * mutates tenant-owned prompts requires a tenant JWT.
 *
 * PUBLIC (no auth):
 *   GET  /api/prompts/public                 Browse published prompts (q, category, tag, sort)
 *   GET  /api/prompts/public/:slug           Public prompt detail + current body
 *   POST /api/prompts/public/:slug/use       Record a "use" and return the body
 *
 * AUTH (tenant JWT):
 *   GET    /api/prompts                       List this tenant's prompts
 *   POST   /api/prompts                       Create a prompt (+ version 1)
 *   GET    /api/prompts/:id                   Prompt detail + all versions
 *   PATCH  /api/prompts/:id                   Update metadata / publish (visibility)
 *   POST   /api/prompts/:id/versions          Add a new version (bumps current)
 *   DELETE /api/prompts/:id                   Delete a prompt
 *   POST   /api/prompts/:id/star              Star a prompt
 *   DELETE /api/prompts/:id/star              Unstar a prompt
 */

import { Hono } from 'hono';
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { authMiddleware } from '../middleware/authMiddleware';
import {
  promptLibraryEntries,
  promptLibraryVersions,
  promptLibraryStars,
} from '../../infrastructure/database/schema';
import { acrossTenants, scopedToTenant } from '../../infrastructure/database/tenantScope';
import { getOrSetCached, getCacheVersion, bumpCacheVersion } from '../../infrastructure/cache/readThroughCache';
import { recordCatalogAdoption } from '../../application/insights/catalogAnalytics';
import { publicSafeSlug, type PublicSlugTable } from '../../application/shared/publicSafeSlug';
import type { Env, HonoEnv } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { slugify as slugifyBase } from '@builderforce/creation-canvas-contract';
import { parseJsonArray } from '../../domain/shared/json';
import { limitParam, offsetParam } from './queryParams';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';
import { parseJsonOr } from '../../domain/shared/json';
import { parseBody, z, zNonEmptyString } from './requestBody';

// ── Request bodies ───────────────────────────────────────────────────────────

const PromptVariable = z.object({
  name: z.string(),
  description: z.string().optional(),
  default: z.string().optional(),
});
const zVisibility = z.enum(['private', 'tenant', 'public']);

const CreatePromptBody = z.object({
  title: zNonEmptyString,
  description: z.string().optional(),
  category: z.string().optional(),
  tags: z.array(z.string()).optional(),
  visibility: zVisibility.optional(),
  authorName: z.string().optional(),
  body: zNonEmptyString,
  variables: z.array(PromptVariable).optional(),
  model: z.string().optional(),
  notes: z.string().optional(),
});

const PatchPromptBody = z.object({
  title: z.string().optional(),
  description: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
  visibility: zVisibility.optional(),
});

const NewVersionBody = z.object({
  body: zNonEmptyString,
  variables: z.array(PromptVariable).optional(),
  model: z.string().optional(),
  notes: z.string().optional(),
});

/** Version token for the public prompts-gallery keyspace. The gallery is
 *  searchable + paginated (q/category/tag/sort/limit/offset) → an unbounded
 *  keyspace, so we fold this token into each cache key and bump it on any
 *  publish/update/delete (mirrors personaRoutes.ts / 'personas:public'). */
const PROMPTS_PUBLIC_VERSION_KEY = 'prompts:public';
const PROMPTS_PUBLIC_CACHE_TTL_SECONDS = 120;

/** Orphan every cached public-gallery variant by bumping the version token. */
async function invalidatePromptsPublic(env: Env): Promise<void> {
  await bumpCacheVersion(env, PROMPTS_PUBLIC_VERSION_KEY);
}

function slugify(s: string): string {
  return slugifyBase(s, { maxLength: 80, fallback: 'prompt' });
}

/** Public prompt slugs are unique among PUBLIC entries; `publicSafeSlug` de-collides. */
const PROMPT_PUBLIC_SLUGS: PublicSlugTable = {
  table: promptLibraryEntries,
  idColumn: promptLibraryEntries.id,
  slugColumn: promptLibraryEntries.slug,
  visibilityColumn: promptLibraryEntries.visibility,
};

/** A slug unique within the tenant (appends -2, -3, … on collision). */
async function uniqueTenantSlug(db: Db, tenantId: number, base: string): Promise<string> {
  let slug = base;
  let n = 1;
  // Bounded loop — practically returns on the first or second try.
  while (n < 1000) {
    const [hit] = await db
      .select({ id: promptLibraryEntries.id })
      .from(promptLibraryEntries)
      .where(and(eq(promptLibraryEntries.tenantId, tenantId), eq(promptLibraryEntries.slug, slug)));
    if (!hit) return slug;
    n++;
    slug = `${base}-${n}`;
  }
  return `${base}-${Date.now()}`;
}

export function createPromptLibraryRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // ───────────────────────────── PUBLIC ──────────────────────────────────────
  // Defined BEFORE the auth middleware so they stay open to the world.

  // GET /api/prompts/public
  router.get('/public', async (c) => {
    const q = c.req.query('q')?.trim();
    const category = c.req.query('category')?.trim();
    const tag = c.req.query('tag')?.trim();
    const sort = c.req.query('sort') ?? 'popular';
    const limit = limitParam(c.req.query('limit'), 60, 100);
    const offset = offsetParam(c.req.query('offset'));

    // World-readable + read-heavy over a searchable/paginated (unbounded)
    // keyspace → read-through cache keyed by a version token bumped on any
    // prompt publish/update/delete (see invalidatePromptsPublic). [perf]
    const version = await getCacheVersion(c.env as Env, PROMPTS_PUBLIC_VERSION_KEY);
    const cacheKey = `prompts:public:v:${version}:q=${q ?? ''}:c=${category ?? ''}:t=${tag ?? ''}:s=${sort}:l=${limit}:o=${offset}`;

    const prompts = await getOrSetCached(
      c.env as Env,
      cacheKey,
      async () => {
        const conds = [eq(promptLibraryEntries.visibility, 'public')];
        if (q) {
          const like = `%${q}%`;
          conds.push(
            or(
              ilike(promptLibraryEntries.title, like),
              ilike(promptLibraryEntries.description, like),
            )!,
          );
        }
        if (category) conds.push(eq(promptLibraryEntries.category, category));
        if (tag) conds.push(ilike(promptLibraryEntries.tags, `%"${tag}"%`));

        const order =
          sort === 'recent' ? desc(promptLibraryEntries.createdAt)
          : sort === 'featured' ? desc(promptLibraryEntries.isFeatured)
          : desc(promptLibraryEntries.usageCount);

        const rows = await db
          .select({
            id: promptLibraryEntries.id,
            slug: promptLibraryEntries.slug,
            title: promptLibraryEntries.title,
            description: promptLibraryEntries.description,
            category: promptLibraryEntries.category,
            tags: promptLibraryEntries.tags,
            authorName: promptLibraryEntries.authorName,
            currentVersion: promptLibraryEntries.currentVersion,
            usageCount: promptLibraryEntries.usageCount,
            starCount: promptLibraryEntries.starCount,
            isFeatured: promptLibraryEntries.isFeatured,
            updatedAt: promptLibraryEntries.updatedAt,
          })
          .from(promptLibraryEntries)
          .where(acrossTenants(promptLibraryEntries, 'public_catalogue', ...conds))
          .orderBy(order, desc(promptLibraryEntries.starCount))
          .limit(limit)
          .offset(offset);

        return rows.map((r) => ({ ...r, tags: safeTags(r.tags) }));
      },
      { kvTtlSeconds: PROMPTS_PUBLIC_CACHE_TTL_SECONDS },
    );

    return c.json({ prompts });
  });

  // GET /api/prompts/public/:slug
  router.get('/public/:slug', async (c) => {
    const slug = c.req.param('slug');
    const [entry] = await db
      .select()
      .from(promptLibraryEntries)
      .where(and(eq(promptLibraryEntries.slug, slug), eq(promptLibraryEntries.visibility, 'public')));
    if (!entry) return c.json({ error: 'Prompt not found' }, 404);

    const [version] = await db
      .select()
      .from(promptLibraryVersions)
      .where(and(
        eq(promptLibraryVersions.entryId, entry.id),
        eq(promptLibraryVersions.version, entry.currentVersion),
      ));

    return c.json(publicView(entry, version));
  });

  // POST /api/prompts/public/:slug/use — record usage, return the body to use.
  router.post('/public/:slug/use', async (c) => {
    const slug = c.req.param('slug');
    const [entry] = await db
      .select()
      .from(promptLibraryEntries)
      .where(and(eq(promptLibraryEntries.slug, slug), eq(promptLibraryEntries.visibility, 'public')));
    if (!entry) return c.json({ error: 'Prompt not found' }, 404);

    await db
      .update(promptLibraryEntries)
      .set({ usageCount: sql`${promptLibraryEntries.usageCount} + 1` })
      .where(acrossTenants(
        promptLibraryEntries,
        'public_catalogue',
        eq(promptLibraryEntries.id, entry.id),
        eq(promptLibraryEntries.visibility, 'public'),
      ));

    // Timestamped "use" event → feeds the prompt adoption time-series.
    await recordCatalogAdoption(db, c.env as Env, {
      tenantId: entry.tenantId, kind: 'prompt', itemId: entry.id, itemName: entry.title, eventType: 'usage',
    });

    const [version] = await db
      .select()
      .from(promptLibraryVersions)
      .where(and(
        eq(promptLibraryVersions.entryId, entry.id),
        eq(promptLibraryVersions.version, entry.currentVersion),
      ));

    return c.json({ ...publicView(entry, version), usageCount: entry.usageCount + 1 });
  });

  // ───────────────────────────── AUTHENTICATED ───────────────────────────────
  router.use('*', authMiddleware);

  // GET /api/prompts — this tenant's prompts (all visibilities).
  router.get('/', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const rows = await db
      .select()
      .from(promptLibraryEntries)
      .where(eq(promptLibraryEntries.tenantId, tenantId))
      .orderBy(desc(promptLibraryEntries.updatedAt)).limit(LIST_ROW_CAP);
    return c.json({ prompts: rows.map((r) => ({ ...r, tags: safeTags(r.tags) })) });
  });

  // POST /api/prompts — create entry + version 1.
  router.post('/', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const userId = c.get('userId') as string | undefined;
    const body = await parseBody(c, CreatePromptBody);

    const visibility = body.visibility ?? 'private';
    let slug = await uniqueTenantSlug(db, tenantId, slugify(body.title));
    // Public slugs are globally unique (enforced by a partial index); de-collide.
    if (visibility === 'public') slug = await publicSafeSlug(db, PROMPT_PUBLIC_SLUGS, slug, null);

    const [entry] = await db
      .insert(promptLibraryEntries)
      .values({
        tenantId,
        slug,
        title: body.title,
        description: body.description ?? null,
        category: body.category ?? null,
        tags: JSON.stringify(body.tags ?? []),
        visibility,
        authorUserId: userId ?? null,
        authorName: body.authorName ?? null,
        currentVersion: 1,
      })
      .returning();
    if (!entry) throw new Error('prompt_library_entries insert returned no row');

    await db.insert(promptLibraryVersions).values({
      entryId: entry.id,
      version: 1,
      body: body.body,
      variables: JSON.stringify(body.variables ?? []),
      model: body.model ?? null,
      notes: body.notes ?? null,
      createdBy: userId ?? null,
    });

    // A public prompt enters the gallery keyspace → orphan cached variants.
    if (visibility === 'public') await invalidatePromptsPublic(c.env as Env);
    return c.json({ ...entry, tags: safeTags(entry.tags) }, 201);
  });

  // GET /api/prompts/:id — detail + all versions.
  router.get('/:id', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const id = c.req.param('id');
    const [entry] = await db
      .select()
      .from(promptLibraryEntries)
      .where(and(eq(promptLibraryEntries.id, id), eq(promptLibraryEntries.tenantId, tenantId)));
    if (!entry) return c.json({ error: 'Prompt not found' }, 404);

    const versions = await db
      .select()
      .from(promptLibraryVersions)
      .where(eq(promptLibraryVersions.entryId, id))
      .orderBy(asc(promptLibraryVersions.version)).limit(LIST_ROW_CAP);

    return c.json({
      ...entry,
      tags: safeTags(entry.tags),
      versions: versions.map((v) => ({ ...v, variables: safeJson(v.variables) })),
    });
  });

  // PATCH /api/prompts/:id — update metadata / publish.
  router.patch('/:id', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const id = c.req.param('id');
    const [entry] = await db
      .select()
      .from(promptLibraryEntries)
      .where(and(eq(promptLibraryEntries.id, id), eq(promptLibraryEntries.tenantId, tenantId)));
    if (!entry) return c.json({ error: 'Prompt not found' }, 404);

    const body = await parseBody(c, PatchPromptBody);

    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (body.title !== undefined) set.title = body.title;
    if (body.description !== undefined) set.description = body.description;
    if (body.category !== undefined) set.category = body.category;
    if (body.tags !== undefined) set.tags = JSON.stringify(body.tags);
    if (body.visibility !== undefined) {
      set.visibility = body.visibility;
      // Publishing: guarantee a globally-unique public slug.
      if (body.visibility === 'public') {
        set.slug = await publicSafeSlug(db, PROMPT_PUBLIC_SLUGS, entry.slug, entry.id);
      }
    }

    const [updated] = await db
      .update(promptLibraryEntries)
      .set(set)
      .where(and(eq(promptLibraryEntries.id, id), eq(promptLibraryEntries.tenantId, tenantId)))
      .returning();
    if (!updated) throw new Error('prompt_library_entries update returned no row');

    // Metadata edits / publish-unpublish change gallery rows + ordering → bump.
    // (Always bump: the row may have been public before this edit unpublished it.)
    await invalidatePromptsPublic(c.env as Env);
    return c.json({ ...updated, tags: safeTags(updated.tags) });
  });

  // POST /api/prompts/:id/versions — add a new version, bump current.
  router.post('/:id/versions', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const userId = c.get('userId') as string | undefined;
    const id = c.req.param('id');
    const [entry] = await db
      .select()
      .from(promptLibraryEntries)
      .where(and(eq(promptLibraryEntries.id, id), eq(promptLibraryEntries.tenantId, tenantId)));
    if (!entry) return c.json({ error: 'Prompt not found' }, 404);

    const body = await parseBody(c, NewVersionBody);

    const nextVersion = entry.currentVersion + 1;
    await db.insert(promptLibraryVersions).values({
      entryId: id,
      version: nextVersion,
      body: body.body,
      variables: JSON.stringify(body.variables ?? []),
      model: body.model ?? null,
      notes: body.notes ?? null,
      createdBy: userId ?? null,
    });

    const [updated] = await db
      .update(promptLibraryEntries)
      .set({ currentVersion: nextVersion, updatedAt: new Date() })
      .where(scopedToTenant(promptLibraryEntries, tenantId, eq(promptLibraryEntries.id, id)))
      .returning();
    if (!updated) throw new Error('prompt_library_entries version bump returned no row');

    // A new version touches updatedAt (affects 'recent' ordering) for a possibly
    // public prompt → bump so the gallery re-loads.
    await invalidatePromptsPublic(c.env as Env);
    return c.json({ ...updated, tags: safeTags(updated.tags), version: nextVersion }, 201);
  });

  // DELETE /api/prompts/:id
  router.delete('/:id', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const id = c.req.param('id');
    await db
      .delete(promptLibraryEntries)
      .where(and(eq(promptLibraryEntries.id, id), eq(promptLibraryEntries.tenantId, tenantId)));
    // A deleted prompt may have been public → orphan cached gallery variants.
    await invalidatePromptsPublic(c.env as Env);
    return c.json({ deleted: true });
  });

  // POST /api/prompts/:id/star
  router.post('/:id/star', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const userId = c.get('userId') as string;
    const id = c.req.param('id');
    // Only an entry the caller can SEE may be starred: a public one, or one their
    // own tenant owns. Anything else answers exactly like a missing id.
    const [visible] = await db
      .select({ id: promptLibraryEntries.id })
      .from(promptLibraryEntries)
      .where(and(eq(promptLibraryEntries.id, id), starVisibleTo(tenantId)))
      .limit(1);
    if (!visible) return c.json({ error: 'Prompt not found' }, 404);
    const inserted = await db
      .insert(promptLibraryStars)
      .values({ entryId: id, userId })
      .onConflictDoNothing()
      .returning({ entryId: promptLibraryStars.entryId });
    if (inserted.length > 0) {
      await db
        .update(promptLibraryEntries)
        .set({ starCount: sql`${promptLibraryEntries.starCount} + 1` })
        .where(and(eq(promptLibraryEntries.id, id), starVisibleTo(tenantId)));
    }
    return c.json({ starred: true });
  });

  // DELETE /api/prompts/:id/star
  router.delete('/:id/star', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const userId = c.get('userId') as string;
    const id = c.req.param('id');
    const removed = await db
      .delete(promptLibraryStars)
      .where(and(eq(promptLibraryStars.entryId, id), eq(promptLibraryStars.userId, userId)))
      .returning({ entryId: promptLibraryStars.entryId });
    if (removed.length > 0) {
      await db
        .update(promptLibraryEntries)
        .set({ starCount: sql`GREATEST(${promptLibraryEntries.starCount} - 1, 0)` })
        .where(and(eq(promptLibraryEntries.id, id), starVisibleTo(tenantId)));
    }
    return c.json({ starred: false });
  });

  return router;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const safeJson = (s: string | null): unknown => parseJsonOr<unknown>(s, []);

/**
 * The entries a caller may star or unstar: public ones, or ones their own tenant
 * owns. A star counter is a write to the entry row, so it carries the same
 * visibility rule as reading it.
 */
function starVisibleTo(tenantId: number) {
  return or(
    eq(promptLibraryEntries.visibility, 'public'),
    eq(promptLibraryEntries.tenantId, tenantId),
  );
}

function safeTags(s: string | null): string[] {
  return parseJsonArray<string>(s);
}

type EntryRow = typeof promptLibraryEntries.$inferSelect;
type VersionRow = typeof promptLibraryVersions.$inferSelect;

function publicView(entry: EntryRow, version: VersionRow | undefined) {
  return {
    id: entry.id,
    slug: entry.slug,
    title: entry.title,
    description: entry.description,
    category: entry.category,
    tags: safeTags(entry.tags),
    authorName: entry.authorName,
    currentVersion: entry.currentVersion,
    usageCount: entry.usageCount,
    starCount: entry.starCount,
    isFeatured: entry.isFeatured,
    body: version?.body ?? '',
    variables: safeJson(version?.variables ?? '[]'),
    model: version?.model ?? null,
    updatedAt: entry.updatedAt,
  };
}
