/**
 * Evermind model routes — /api/studio/models/*
 *
 * The end of the LLM Studio flow: a user who trained a custom Evermind model
 * PUBLISHES the packaged `.evermind` artifact here, which (1) stores it through the
 * ONE artifact path (`application/modelArtifacts/storeArtifact` → `model_artifacts` + R2
 * under `models/<tenantId>/<artifactId>`) and (2) registers it (`registerArtifact`) as a
 * tenant model whose base points at `evermind/<ref>`. From that
 * moment the model is a first-class, callable LLM:
 *   - via the gateway:  POST /v1/chat/completions  { model: "tenant_model:<slug>" }
 *   - via this surface: POST /api/studio/models/:slug/test   (validate + try it)
 * Both are served by the SAME in-Worker EvermindLM runtime (vendors/evermind.ts
 * and ../application/llm/evermindRuntime) — "use our own LLM", end to end.
 *
 * Not cached: publish is a write; test is a generative call keyed on the request
 * body. Model resolution rides the existing cached `resolveTenantModel`.
 */
import { InternalError, errorMessageOf } from '../../domain/shared/errors';
import { Hono } from 'hono';
import { EvermindModelPackage } from '@seanhogg/builderforce-memory-engine';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { TenantRole } from '../../domain/shared/types';
import type { DbHandle as Db } from '../../application/shared/dbHandle';
import type { Env, HonoEnv } from '../../env';
import { modelArtifactServices } from '../../application/modelArtifacts/modelArtifactServices';
import { publishedEvermind } from '../../application/modelArtifacts/publishedEvermind';
import { rollbackModel, rollbackModelDeps } from '../../application/modelArtifacts/rollbackModel';
import { publishEvaluatedArtifact, readPublicationGate } from '../../application/modelArtifacts/publishEvaluatedArtifact';
import { evaluationBody } from './modelEvalHttp';
import { evermindGenerate, evermindGenerateWithTools, buildEvermindCompletion } from '../../application/llm/evermindRuntime';
import { evermindGenerateMedia } from '../../application/llm/evermindMedia';
import { normalizeEvermindTools, resolveEvermindToolChoice } from '@seanhogg/builderforce-memory/evermind';
import { evermindToolChoiceMinMargin } from '../../application/llm/evermindToolCall';
import { base64ToBytes } from '../../domain/shared/bytes';
import { parseOptionalBody, z } from './requestBody';
import { noPublishedEvermind, registerEvermindArtifactRoutes } from './evermindModelArtifactRoutes';
import { ARTIFACT_STORAGE_NOT_CONFIGURED } from './artifactHttp';

// Every handler below type-guards its fields one by one (a miss answers its own
// sentence), so fields stay `unknown`: the schemas refuse only a non-object body.
const PublishBody = z.object({
  name: z.unknown().optional(),
  /** base64-encoded EvermindModelPackage.toBlob() output. */
  model: z.unknown().optional(),
  /** Tokenizer descriptor packaged alongside the model: { vocab, merges }. */
  tokenizer: z.unknown().optional(),
  description: z.unknown().optional(),
  /** The dataset whose held-out (eval) split gates publication. */
  datasetId: z.unknown().optional(),
  qualityGate: z.unknown().optional(),
});
const RollbackBody = z.object({ targetSlug: z.unknown().optional(), targetEvermindRef: z.unknown().optional() });
const TestBody = z.object({
  prompt: z.unknown().optional(),
  /** Chat turns: objects the runtime reads `role`/`content` off; any other keys ride through. */
  messages: z.array(z.looseObject({ role: z.unknown().optional(), content: z.unknown().optional() })).optional(),
  maxTokens: z.unknown().optional(),
  temperature: z.unknown().optional(),
  tools: z.unknown().optional(),
  tool_choice: z.unknown().optional(),
});
const GenerateMediaBody = z.object({
  prompt: z.unknown().optional(), maxFrames: z.unknown().optional(), maxTokens: z.unknown().optional(), temperature: z.unknown().optional(), seed: z.unknown().optional(),
});

export function createEvermindModelRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  /**
   * POST /api/studio/models/publish
   * Body: { name, model (base64 .evermind), tokenizer: { vocab, merges }, datasetId, description?,
   *         qualityGate?: { maxPerplexity?, minRougeL? } }
   * → stores the artifact in R2, evaluates it on the dataset's held-out split (refused unless
   *   it scored), registers a callable tenant model, returns its ref and the evaluation.
   */
  router.post('/publish', requireRole(TenantRole.DEVELOPER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const userId = c.get('userId') as string | undefined;
    const services = modelArtifactServices(c.env as Env, db);
    if (!services || !c.env.UPLOADS) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);

    const body = await parseOptionalBody(c, PublishBody);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const modelB64 = typeof body.model === 'string' ? body.model : '';
    const tokenizer = body.tokenizer as { vocab?: unknown; merges?: unknown } | undefined;
    const hasTokenizer = !!tokenizer && typeof tokenizer.vocab === 'object' && Array.isArray(tokenizer.merges);
    if (!name) return c.json({ error: 'name is required' }, 400);
    if (!modelB64) return c.json({ error: 'model (base64 .evermind) is required' }, 400);

    // Validate the artifact at publish time — reject a corrupt/foreign blob before
    // it ever becomes callable (this is the "validate" half of validate-and-test).
    let bytes: Uint8Array;
    let modality: string;
    try {
      bytes = base64ToBytes(modelB64);
      const pkg = EvermindModelPackage.fromBlob(bytes.buffer as ArrayBuffer);
      const verdict = pkg.validate();
      if (!verdict.ok) return c.json({ error: `invalid .evermind artifact: ${verdict.errors.join('; ')}` }, 400);
      modality = pkg.manifest.modality ?? 'text';
    } catch (err) {
      return c.json({ error: `could not parse .evermind artifact: ${errorMessageOf(err)}` }, 400);
    }

    // Text models need a tokenizer for I/O; media (video/image) models bundle their
    // codec inside the artifact and only need a tokenizer when text-conditioned.
    if (modality === 'text' && !hasTokenizer) {
      return c.json({ error: 'tokenizer { vocab, merges } is required for text models' }, 400);
    }

    // The publication gate is a held-out eval on this dataset's EVAL split, not a pasted corpus.
    const datasetId = typeof body.datasetId === 'string' ? body.datasetId.trim() : '';
    if (!datasetId) return c.json({ error: 'datasetId is required: the model is evaluated on its held-out split before publication' }, 400);

    // Stored through the ONE artifact path under an immutable `models/<tenantId>/<artifactId>`
    // prefix (also the Evermind runtime ref), LOADED and scored on the held-out rows, gated, then
    // registered; a refused artifact is discarded (publishEvaluatedArtifact).
    const files = [{ path: 'model.evermind', bytes, contentType: 'application/octet-stream' }];
    if (hasTokenizer) {
      files.push({
        path: 'tokenizer.json',
        bytes: new TextEncoder().encode(JSON.stringify({ vocab: tokenizer!.vocab, merges: tokenizer!.merges })),
        contentType: 'application/json',
      });
    }
    const qualityGate = readPublicationGate(body.qualityGate);
    const published = await publishEvaluatedArtifact(services, {
      tenantId, createdBy: userId ?? null, name, format: 'evermind', files, architecture: modality, datasetId, gate: qualityGate,
    });
    if (!published.ok) {
      switch (published.code) {
        case 'dataset_not_found': return c.json({ error: published.reason }, 404);
        case 'invalid_artifact': return c.json({ error: `invalid .evermind artifact: ${published.reason}` }, 400);
        case 'storage_failed': throw new InternalError('Failed to store the published model');
        case 'register_failed': throw new InternalError('Failed to register published model');
      }
      const { evaluation } = published;
      const detail = evaluation.ok ? { evaluation: evaluationBody(evaluation) } : { code: evaluation.code };
      return c.json({ error: published.reason, ...detail, ...(published.code === 'below_gate' ? { qualityGate } : {}) }, 422);
    }
    const { model, evaluation, promotion, r2Prefix: ref } = published;

    return c.json(
      {
        published: true,
        ...model, // includes { slug, ref: tenant_model:<slug>, name, baseModel: evermind/<ref> }
        evermindRef: ref,
        callExample: {
          endpoint: 'POST /v1/chat/completions',
          model: model.ref, // tenant_model:<slug>
        },
        testEndpoint: `/api/studio/models/${model.slug}/test`,
        evaluation: evaluationBody(evaluation),
        promotion,
        qualityGate: { passed: true, ...qualityGate },
      },
      201,
    );
  });

  /**
   * POST /api/studio/models/:slug/rollback { targetSlug }
   * Re-point one stable callable model ref at a prior immutable Evermind package.
   * The previous package is retained and returned, so rollback is itself reversible.
   */
  router.post('/:slug/rollback', requireRole(TenantRole.DEVELOPER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const body = await parseOptionalBody(c, RollbackBody);
    const result = await rollbackModel(rollbackModelDeps(c.env as Env, db, tenantId), {
      tenantId,
      slug: c.req.param('slug'),
      targetSlug: typeof body.targetSlug === 'string' ? body.targetSlug : null,
      targetEvermindRef: typeof body.targetEvermindRef === 'string' ? body.targetEvermindRef : null,
    });
    if (!result.ok) {
      switch (result.code) {
        case 'model_not_found': return c.json({ error: 'Published BuilderForce model not found' }, 404);
        case 'target_required': return c.json({ error: 'A tenant-owned targetSlug or targetEvermindRef is required' }, 400);
        case 'target_not_found': return c.json({ error: 'Rollback target artifact not found' }, 404);
        case 'rollback_failed': throw new InternalError('Model rollback failed');
      }
    }
    const { model, previousBaseModel, activeBaseModel, rollbackToken } = result;
    return c.json({ rolledBack: true, model, previousBaseModel, activeBaseModel, rollbackToken });
  });

  /**
   * POST /api/studio/models/:slug/test
   * Body: { prompt? | messages?, tools?, tool_choice?, maxTokens?, temperature? }
   * → runs the published Evermind model and returns an OpenAI-compatible completion
   *   (the same shape the gateway returns — so "test" mirrors "call").
   *
   * `tools` is honoured here for the same reason the shape is: the bench is where an
   * operator decides whether a head is fit to serve, and since the gateway now
   * tool-calls (constrained decoding — application/llm/evermindToolCall), a bench that
   * silently ignored `tools` would answer a question the gateway never asked.
   * `toolChoiceMargin` rides alongside the completion so the confidence the vendor
   * GATES on is visible here rather than only inferable from a 400 in production.
   */
  router.post('/:slug/test', requireRole(TenantRole.DEVELOPER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const slug = c.req.param('slug');
    if (!c.env.UPLOADS) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);

    const published = await publishedEvermind(c.env as Env, db, tenantId, slug);
    if (!published) return noPublishedEvermind(c);
    const { tm, ref } = published;

    const body = await parseOptionalBody(c, TestBody);
    const messages: Array<{ role?: unknown; content?: unknown }> = body.messages
      ?? [{ role: 'user', content: typeof body.prompt === 'string' ? body.prompt : '' }];
    if (messages.length === 0 || messages.every((m) => !m.content)) {
      return c.json({ error: 'prompt or messages is required' }, 400);
    }

    const genOpts = {
      ...(typeof body.maxTokens === 'number' ? { maxTokens: body.maxTokens } : {}),
      ...(typeof body.temperature === 'number' ? { temperature: body.temperature } : {}),
    };

    try {
      // Same normalization the vendor applies, from the same shared module, so the
      // bench and the gateway can't disagree about what was offered.
      const tools = normalizeEvermindTools(Array.isArray(body.tools) ? body.tools : undefined);
      const choice = resolveEvermindToolChoice(body.tool_choice, tools);
      if (tools.length > 0 && choice.mode !== 'none') {
        const planned = await evermindGenerateWithTools(c.env.UPLOADS, ref, messages, tools, choice, genOpts);
        return c.json({
          ...buildEvermindCompletion({ content: planned.content, usage: planned.usage }, tm.baseModel, Date.now(), planned.calls),
          // Unlike the gateway, the bench REPORTS the margin instead of refusing on it:
          // an operator testing a head needs to see how close to the bar it landed.
          toolChoiceMargin: Number.isFinite(planned.margin) ? planned.margin : null,
          // The bar ACTUALLY in force, not the shipped constant — a bench that
          // reports a different threshold from the gateway is how an operator
          // concludes a head is fine and then watches production refuse it.
          toolChoiceMinMargin: evermindToolChoiceMinMargin(c.env as { EVERMIND_TOOL_CHOICE_MIN_MARGIN?: string }),
        });
      }
      const gen = await evermindGenerate(c.env.UPLOADS, ref, messages, genOpts);
      return c.json(buildEvermindCompletion(gen, tm.baseModel));
    } catch (err) {
      return c.json({ error: 'BuilderForce model generation failed', detail: errorMessageOf(err) }, 502);
    }
  });

  /**
   * POST /api/studio/models/:slug/generate-media
   * Body: { prompt?, maxFrames?, maxTokens?, temperature?, seed? }
   * → runs a published VIDEO/IMAGE Evermind model and returns base64 frames + shape.
   *   Not cached: a generative call keyed on the request body.
   */
  router.post('/:slug/generate-media', requireRole(TenantRole.DEVELOPER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const slug = c.req.param('slug');
    if (!c.env.UPLOADS) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);

    const published = await publishedEvermind(c.env as Env, db, tenantId, slug);
    if (!published) return noPublishedEvermind(c);
    const { tm, ref } = published;

    const body = await parseOptionalBody(c, GenerateMediaBody);

    try {
      const media = await evermindGenerateMedia(c.env.UPLOADS, ref, {
        ...(typeof body.prompt === 'string' ? { prompt: body.prompt } : {}),
        ...(typeof body.maxFrames === 'number' ? { maxFrames: body.maxFrames } : {}),
        ...(typeof body.maxTokens === 'number' ? { maxTokens: body.maxTokens } : {}),
        ...(typeof body.temperature === 'number' ? { temperature: body.temperature } : {}),
        ...(typeof body.seed === 'number' ? { seed: body.seed } : {}),
      });
      return c.json({ model: tm.baseModel, ...media });
    } catch (err) {
      return c.json({ error: 'BuilderForce model media generation failed', detail: errorMessageOf(err) }, 502);
    }
  });

  // The artifact reads — benchmark and export — on the same router (`evermindModelArtifactRoutes.ts`).
  registerEvermindArtifactRoutes(router, db);

  return router;
}
