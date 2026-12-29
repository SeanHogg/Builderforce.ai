/**
 * Evermind model ARTIFACT reads — /api/studio/models/:slug/{benchmark,export}.
 *
 * Split out of `evermindModelRoutes.ts` (the publish / rollback / test surface) so neither file
 * grows past the size budget; mounted on that router by {@link registerEvermindArtifactRoutes},
 * so the paths, the auth middleware and the behaviour are exactly what they were. Both handlers
 * read the published model's immutable `.evermind` package through `publishedEvermind`
 * (application/modelArtifacts/publishedEvermind.ts), the ONE resolution every `:slug` handler of
 * the Studio models surface shares.
 */
import { requireRole } from '../middleware/authMiddleware';
import { TenantRole } from '../../domain/shared/types';
import type { Context, Hono } from 'hono';
import { zipSync, type Zippable } from 'fflate';
import { statusResponse } from '../middleware/errorResponse';
import { downloadResponse } from '../../application/export/exportDownload';
import type { DbHandle as Db } from '../../application/shared/dbHandle';
import type { Env, HonoEnv } from '../../env';
import { exportEvermindArtifact, EXPORT_FORMATS, type ExportFormat } from '../../application/llm/evermindRuntime';
import { cachedEvermindBenchmark, publishedEvermind } from '../../application/modelArtifacts/publishedEvermind';
import { ARTIFACT_STORAGE_NOT_CONFIGURED } from './artifactHttp';
import { parseOptionalBody, z } from './requestBody';

const SOURCE = 'presentation/routes/evermindModelArtifactRoutes.ts';
const BenchmarkBody = z.object({ corpus: z.unknown().optional(), topK: z.unknown().optional() });

/** The 404 every `:slug` read answers when no published Evermind model has that slug. */
export const noPublishedEvermind = (c: Context<HonoEnv>) => c.json({ error: 'No published BuilderForce model with that slug' }, 404);

/** Mount the benchmark and export reads on the Studio models router (its auth middleware already applies). */
export function registerEvermindArtifactRoutes(router: Hono<HonoEnv>, db: Db): void {
  /**
   * POST /api/studio/models/:slug/benchmark
   * Body: { corpus, topK? }
   * → scores the user's ACTUAL trained `.evermind` artifact on held-out text
   *   (perplexity / bits-per-token / top-1 / top-k / throughput + a sample),
   *   tokenized with the model's OWN persisted tokenizer. Read-through cached on
   *   the immutable ref + corpus hash (same model + same text ⇒ same score).
   */
  router.post('/:slug/benchmark', requireRole(TenantRole.DEVELOPER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const slug = c.req.param('slug');
    if (!c.env.UPLOADS) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);

    const published = await publishedEvermind(c.env as Env, db, tenantId, slug);
    if (!published) return noPublishedEvermind(c);
    const { ref } = published;

    const body = await parseOptionalBody(c, BenchmarkBody);
    const corpus = typeof body.corpus === 'string' ? body.corpus.trim() : '';
    if (corpus.length < 20) {
      return c.json({ error: 'corpus is required — provide held-out text (≥ 20 chars) to score the model on' }, 400);
    }
    const topK = typeof body.topK === 'number' && body.topK > 0 ? Math.min(20, Math.floor(body.topK)) : 5;

    try {
      const result = await cachedEvermindBenchmark(c.env as Env, c.env.UPLOADS as Parameters<typeof cachedEvermindBenchmark>[1], ref, corpus, topK);
      return c.json(result);
    } catch (err) {
      // Reported with the cause; the caller reads a fixed sentence and the error reference, never the raw text.
      return statusResponse(c, { error: 'BuilderForce model benchmark failed.' }, 502, { source: SOURCE, operation: 'benchmark', context: { slug } }, err);
    }
  });

  /**
   * GET /api/studio/models/:slug/export?format=<id>&fp16=<bool>
   * → exports the user's published `.evermind` model to a portable artifact and
   *   streams it as a download: a single file (safetensors / onnx / gguf) or a
   *   ZIP of the full Hugging Face repo bundle. No external credential needed —
   *   pushing the bundle to a hub is a separate, token-gated step.
   *
   * Not read-through cached: the artifact bytes are large binary blobs that can
   * exceed KV value limits; the expensive part (load + deserialize) is already
   * memoized per-isolate by `loadEvermindModel`, export is deterministic
   * serialization, and the immutable ref lets the browser/edge cache via headers.
   */
  router.get('/:slug/export', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const slug = c.req.param('slug');
    if (!c.env.UPLOADS) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);

    const published = await publishedEvermind(c.env as Env, db, tenantId, slug);
    if (!published) return noPublishedEvermind(c);
    const { tm, ref } = published;

    const formatId = (c.req.query('format') ?? 'huggingface') as ExportFormat;
    const formatDef = EXPORT_FORMATS.find((f) => f.id === formatId);
    if (!formatDef) {
      return c.json({ error: `unknown export format — one of: ${EXPORT_FORMATS.map((f) => f.id).join(', ')}` }, 400);
    }
    const fp16 = c.req.query('fp16') === 'true';
    const safeSlug = slug.replace(/[^a-zA-Z0-9._-]/g, '_');

    try {
      const result = await exportEvermindArtifact(c.env.UPLOADS as Parameters<typeof exportEvermindArtifact>[0], ref, formatId, {
        fp16,
        name: tm.name || slug,
      });
      const toBytes = (data: Uint8Array | string): Uint8Array =>
        typeof data === 'string' ? new TextEncoder().encode(data) : data;

      // Single-file formats stream directly; the multi-file HF repo is zipped.
      const [single] = result.files;
      if (result.files.length === 1 && single) {
        return downloadResponse(toBytes(single.data), {
          filename: `${safeSlug}${formatDef.ext}`,
          contentType: single.contentType,
          // Immutable per published ref, so the browser may keep it for an hour.
          cacheControl: 'private, max-age=3600',
        });
      }
      const zippable: Zippable = {};
      for (const file of result.files) zippable[file.path] = toBytes(file.data);
      const zipped = zipSync(zippable);
      return downloadResponse(zipped, {
        filename: `${safeSlug}-evermind-hf.zip`,
        contentType: 'zip',
        cacheControl: 'private, max-age=3600',
      });
    } catch (err) {
      return statusResponse(c, { error: 'BuilderForce model export failed.' }, 502, { source: SOURCE, operation: 'export', context: { slug, format: formatId } }, err);
    }
  });
}
