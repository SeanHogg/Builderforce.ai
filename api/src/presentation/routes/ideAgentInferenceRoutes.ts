/**
 * Workforce-agent INFERENCE under `/api/ide` (mounted by `ideAgentRoutes.ts`, behind the IDE
 * router's auth): a published agent's chat, and the pre-publish validation call of a candidate.
 * Both build the prompt with the SAME persona/memory lowering (`application/agent/agentPrompt`).
 */
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { requestDb } from '../../application/shared/dbHandle';
import { countAgentUse, findPublicAgent, recordAgentInference } from '../../application/agent/ideAgentRegistry';
import { optionalTenantId } from '../middleware/tenantContext';
import { getClientIp, getUserAgent } from '../middleware/requestClaims';
import {
  type AgentDescriptor,
  resolveInferenceMode,
  buildAgentSystemPrompt,
  applyAgentSystem,
} from '../../application/agent/agentPrompt';
import { recallAgentKnowledge } from '../../application/agent/agentKnowledge';
import { candidateArtifactFormat } from '../../application/agent/agentTenantModel';
import { parseBody, z, zNonEmptyString, zOptionalUuid } from './requestBody';
import { ARTIFACT_STORAGE_NOT_CONFIGURED } from './artifactHttp';
import { ideProxy, readProxyChoice, newTraceId } from '../../application/llm/LlmProxyService';
import { logStreamedTrace } from '../../application/llm/traceLogger';
import { tenantProxyForPlan } from '../../application/llm/tenantProxy';
import { TENANT_CHAT_STREAM, tenantChatMeter } from '../../application/llm/tenantChatMeter';
import { modelArtifactServices } from '../../application/modelArtifacts/modelArtifactServices';
import { errorMessageOf } from '../../domain/shared/errors';
import { requestActor, requireRole } from '../middleware/authMiddleware';
import { TenantRole } from '../../domain/shared/types';
import { reportServerError } from '../middleware/errorResponse';

const AgentChatBody = z.object({
  messages: z.array(z.object({ role: z.string(), content: z.string() })).min(1),
  stream: z.boolean().optional(),
});
const ValidateAgentBody = z.object({
  name: zNonEmptyString,
  title: z.string().optional(),
  bio: z.string().optional(),
  skills: z.union([z.array(z.string()), z.string()]).optional(),
  base_model: zNonEmptyString,
  r2_artifact_key: z.string().nullable().optional(),
  /** The candidate's stored artifact (`model_artifacts`); its format sets the inference mode. */
  artifact_id: zOptionalUuid,
  mamba_state: z.unknown().optional(),
  prompt: z.string().optional(),
});

export function createIdeAgentInferenceRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // Any signed-in member of the workspace may use an agent, a Viewer included (user, 2026-12-25). The
  // spend is the workspace's, recorded in the usage ledger below. Validating a candidate stays Developer.
  router.post('/agents/:id/chat', async (c) => {
    const agentId = c.req.param('id');
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const body = await parseBody(c, AgentChatBody);
    if (!c.env.OPENROUTER_API_KEY?.trim()) {
      return c.json({ error: 'LLM not configured' }, 503);
    }
    const agent = await findPublicAgent(db, agentId);
    if (!agent) return c.json({ error: 'Agent not found' }, 404);

    // Recall grounded context from the agent's ingested proprietary knowledge,
    // keyed on the latest user message. '' when the agent has no knowledge or
    // nothing is relevant (read-through cached; invalidated on re-ingest).
    const latestUser = [...body.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const recalledContext = await recallAgentKnowledge(c.env, db, tenantId, agentId, latestUser);
    const descriptor: AgentDescriptor = {
      name: agent.name as string,
      title: agent.title as string,
      bio: agent.bio as string,
      skills: agent.skills as string[] | string | null,
      r2_artifact_key: agent.r2_artifact_key as string | null,
      mamba_state: agent.mamba_state,
      recalledContext,
    };
    const inferenceMode = (agent.inference_mode as string) ?? resolveInferenceMode(descriptor);
    const baseMessages = body.messages.map((m) => ({ role: m.role as 'system' | 'user' | 'assistant', content: m.content }));
    // Persona + recalled-knowledge + Mamba-memory system prompt is built by the
    // shared lowering (same helper as validate / the gateway).
    const messages = applyAgentSystem(baseMessages, buildAgentSystemPrompt(descriptor));

    const logId = crypto.randomUUID();
    const startMs = Date.now();
    // Workforce/hired-agent inference is the tenant's agent doing its job → run on the
    // tenant's connected BYO account when present (connected flagship leads), else the
    // operator pool. No explicit model here, so complete() seeds the BYO flagship.
    const { proxy: service, plan } = await tenantProxyForPlan(c.env, tenantId);
    let status = 'ok';
    let errorMessage: string | null = null;
    const traceId = newTraceId();
    try {
      const streamed = body.stream !== false;
      const result = await service.complete({ messages, ...(streamed ? TENANT_CHAT_STREAM : { stream: false }) }, undefined, traceId);
      const latencyMs = Date.now() - startMs;
      const meter = tenantChatMeter(c.env, c.executionCtx, {
        tenantId, userId: requestActor(c).actorUserId ?? null, useCase: 'workforce_agent_chat', traceId, streamed, result,
        autoOnly: plan.autoOnly, agentRef: agentId,
      });
      // Diagnostic trace for workforce/hired-agent inference (surface `agent`) so these
      // runs are as observable in the superadmin trace view as gateway/IDE-chat traffic
      // — the `agent_inference_logs` row below is the product metric, this is the raw
      // model/vendor/attempt telemetry keyed to the same traceId.
      // A streamed turn is written ONCE at stream end with its tokens and completion
      // body (the shared tee); a non-streamed one (null source) is written now.
      const tracedStream = logStreamedTrace(c.env, c.executionCtx, {
        traceId, surface: 'agent',
        tenantId: optionalTenantId(c),
        userId: c.get('userId') ?? null,
        result, streamed,
        requestIp: getClientIp(c),
        origin: c.req.header('Origin') ?? null,
        userAgent: getUserAgent(c),
        requestBody: { agentId, messages, stream: streamed } as unknown as Record<string, unknown>,
        responseBody: null, errorMessage: null,
      }, streamed ? result.response.body : null, meter);
      // A stream is metered by the tee when it ends; a whole answer already knows its usage.
      if (!tracedStream) meter(result.usage);
      await recordAgentInference(db, { id: logId, agentId, latencyMs, status, inferenceMode });
      await countAgentUse(db, agentId, Number(agent.tenant_id));
      if (!result.response.body) return c.json({ error: 'No stream body' }, 502);
      const responseStream = tracedStream ?? result.response.body;
      return new Response(responseStream, {
        headers: {
          'Content-Type': body.stream !== false ? 'text/event-stream' : 'application/json',
          'Cache-Control': 'no-cache',
          'X-Inference-Mode': inferenceMode,
        },
      });
    } catch (err) {
      status = 'error';
      errorMessage = errorMessageOf(err);
      await recordAgentInference(db, { id: logId, agentId, latencyMs: Date.now() - startMs, status, inferenceMode, errorMessage });
      const errorId = reportServerError(c, err, { source: 'presentation/routes/ideAgentInferenceRoutes.ts', operation: 'agentChat' });
      return c.json({ error: `The agent call failed. Reference: ${errorId}`, errorId }, 502);
    }
  });

  // ── Pre-publish validation ───────────────────────────────────────────────
  // A user validates a freshly-trained model by CALLING it via API before it can
  // be published to the Workforce Registry. Runs one non-streaming test inference
  // against the CANDIDATE descriptor (no agent row required yet) and returns the
  // sample output + latency + resolved inference mode. The publish UI gates the
  // "Publish" button on a successful response here. Uses the SAME persona/memory
  // prompt builder as the live chat endpoint, so a green validate predicts live
  // behaviour rather than testing a different code path.
  router.post('/agents/validate', requireRole(TenantRole.DEVELOPER), async (c) => {
    const body = await parseBody(c, ValidateAgentBody);
    if (!c.env.OPENROUTER_API_KEY?.trim()) return c.json({ ok: false, error: 'LLM not configured' }, 503);
    // The candidate's artifact labels it as it will publish (a LoRA artifact validates as lora).
    let artifactFormat: string | null = null;
    if (body.artifact_id) {
      const services = modelArtifactServices(c.env, requestDb(c));
      if (!services) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
      artifactFormat = await candidateArtifactFormat(services.store.repo, c.get('tenantId') as number, body.artifact_id);
      if (!artifactFormat) return c.json({ ok: false, error: 'Artifact not found', code: 'artifact_not_found' }, 404);
    }

    const descriptor: AgentDescriptor = {
      name: body.name,
      title: body.title ?? '',
      bio: body.bio ?? '',
      skills: body.skills ?? [],
      r2_artifact_key: body.r2_artifact_key ?? null,
      artifact_format: artifactFormat,
      mamba_state: body.mamba_state,
    };
    const inferenceMode = resolveInferenceMode(descriptor);
    const prompt = body.prompt?.trim() || 'In one sentence, introduce yourself and your single strongest skill.';
    const messages = applyAgentSystem([{ role: 'user', content: prompt }], buildAgentSystemPrompt(descriptor));

    const startMs = Date.now();
    try {
      const result = await ideProxy(c.env).complete({ messages, stream: false });
      const latencyMs = Date.now() - startMs;
      const sample = (await readProxyChoice(result)).content;
      // The validation RAN; an empty/failed model response is a validation result
      // (ok:false), not a transport error — return 200 so the client reads it
      // uniformly and the publish gate stays closed.
      if (!sample) return c.json({ ok: false, error: 'Model returned an empty response', latency_ms: latencyMs });
      return c.json({
        ok: true,
        inference_mode: inferenceMode,
        latency_ms: latencyMs,
        model_ref: 'builderforce/workforce-candidate',
        sample,
      });
    } catch (err) {
      // Still a validation RESULT (200, ok:false — the publish gate stays closed), but the failure is reported and
      // the caller reads a fixed sentence with its reference, never the provider's raw text.
      const errorId = reportServerError(c, err, { source: 'presentation/routes/ideAgentInferenceRoutes.ts', operation: 'validateAgent' });
      return c.json({ ok: false, error: `The validation call failed. Reference: ${errorId}`, errorId });
    }
  });

  return router;
}
