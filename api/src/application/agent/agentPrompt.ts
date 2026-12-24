/**
 * Shared agent persona/memory prompt builder + workforce-model resolver.
 *
 * One source of truth for turning a trained Workforce agent into an inference call,
 * used by THREE paths so they behave identically:
 *   • the dedicated chat endpoint   POST /api/ide/agents/:id/chat   (ideRoutes)
 *   • the pre-publish validate call  POST /api/ide/agents/validate   (ideRoutes)
 *   • the OpenAI-standard gateway    POST /v1/chat/completions       (llmRoutes)
 *
 * The OpenAI-standard path lets callers address a published model by the id
 * `builderforce/workforce-<id>` — the gateway expands it (like a `tenant_model:`
 * ref) into the agent's base model + persona/memory system directives, so the
 * stock OpenAI SDKs call a user's model verbatim.
 */

import { and, eq, sql as dsql } from 'drizzle-orm';
import {
  agentMemorySignal,
  compilePsychometricProfile,
  lowerAgentSpec,
  recalledKnowledgeBlock,
  type AgentExecParams,
  type AgentSpec,
  type PsychProfile,
} from '@builderforce/agent-tools';
import type { Env } from '../../env';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { ideAgents, modelArtifacts, tenantModels } from '../../infrastructure/database/schema';
import { formatTenantModelRef } from '@builderforce/model-artifact';
import { getCacheVersion, getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { recallAgentKnowledge } from './agentKnowledge';
import { tenantModelsVersionKey } from '../llm/tenantModelService';
import { artifactsVersionKey } from '../modelArtifacts/artifactReads';
import { agentTenantModelJoin, tenantModelArtifactJoin } from './agentModelJoins';

/** OpenAI-standard model id prefix for a published Workforce model. */
export const WORKFORCE_MODEL_REF_PREFIX = 'builderforce/workforce-';

export type AgentDescriptor = {
  name: string;
  title: string;
  bio: string;
  skills: string[] | string | null;
  /** @deprecated (1422) The raw adapter key; read only for an agent with no registered model. */
  r2_artifact_key?: string | null;
  /** The format of the agent's registered model's artifact (`ide_agents.tenant_model_id`), when it has one. */
  artifact_format?: string | null;
  mamba_state?: unknown;
  /**
   * Compiled persona directives (system-prompt lines). Optional — when a caller
   * has a psychometric/persona profile for the agent it passes the compiled
   * directives here and they render through the shared lowering.
   */
  personaDirectives?: string[];
  /** Compiled persona execution levers (think/reasoning/temperature). */
  execParams?: AgentExecParams;
  /** Grounded context recalled from the agent's memory (hybrid retrieval). */
  recalledContext?: string;
};

/** Build the canonical {@link AgentSpec} for an agent descriptor. */
function specFromDescriptor(d: AgentDescriptor): AgentSpec {
  return {
    identity: { name: d.name, title: d.title, bio: d.bio, skills: d.skills },
    persona:
      d.personaDirectives?.length || d.execParams
        ? { directives: d.personaDirectives, execParams: d.execParams }
        : undefined,
    memory: {
      recalledContext: d.recalledContext,
      stateSignal: agentMemorySignal(d.mamba_state),
    },
  };
}

export type AgentChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

/** The artifact format a LoRA agent's registered model carries. */
const LORA_ADAPTER_FORMAT = 'lora-adapter';

export function resolveInferenceMode(d: AgentDescriptor): 'base' | 'lora' | 'hybrid' {
  // The registered artifact decides. The raw key is read only for an agent the 1422 backfill
  // has not given a registered model (removed with the column in the contract push).
  const hasLora = d.artifact_format ? d.artifact_format === LORA_ADAPTER_FORMAT : !!d.r2_artifact_key;
  const hasMamba = !!d.mamba_state;
  return hasLora && hasMamba ? 'hybrid' : hasLora ? 'lora' : 'base';
}

/**
 * Builds the persona (+ persona directives + recalled/Mamba memory) system prompt
 * for an agent, via the shared {@link lowerAgentSpec} so every surface assembles
 * it identically (compile primitive; recorded in DONE.md, 2026-10-25 docs-cleanup entry).
 */
export function buildAgentSystemPrompt(d: AgentDescriptor): string {
  return lowerAgentSpec(specFromDescriptor(d)).systemPrompt;
}

/**
 * Lower a descriptor to the full inference shape — system prompt **and** the
 * persona execution levers (think/reasoning/temperature) an engine should apply.
 * `buildAgentSystemPrompt` is the system-prompt-only convenience over this.
 */
export function buildAgentInference(d: AgentDescriptor): { systemPrompt: string; execParams: AgentExecParams } {
  const lowered = lowerAgentSpec(specFromDescriptor(d));
  return { systemPrompt: lowered.systemPrompt, execParams: lowered.execParams };
}

/** Prepends/merges the persona system prompt into a message list. */
export function applyAgentSystem(messages: AgentChatMessage[], system: string): AgentChatMessage[] {
  const existing = messages.find((m) => m.role === 'system');
  if (existing) return messages.map((m) => (m.role === 'system' ? { ...m, content: system + '\n\n' + m.content } : m));
  return [{ role: 'system', content: system }, ...messages];
}

export interface ResolvedWorkforceModel {
  /** The agent's base model — what actually dispatches to a vendor. */
  baseModel: string | null;
  /** Persona + memory system directives to prepend to the request. */
  directives: string;
  inferenceMode: 'base' | 'lora' | 'hybrid';
  /** Execution levers (think/reasoning/temperature) compiled from the agent's own
   *  psychometric personality, so a caller applies the persona's temperature/reasoning
   *  instead of a hardcoded default. Empty object when the agent has no profile. */
  execParams: AgentExecParams;
  /** The agent's registered model as a `tenant_model:<slug>` ref, when it has one: the
   *  caller resolves it through `resolveTenantModel` (an adapter artifact runs on device). */
  tenantModelRef?: string;
  /** The recalled-knowledge block, when the caller asked for it SEPARATELY
   *  (`recall: 'separate'`) — then `directives` carries none of it. '' when nothing was
   *  recalled; absent when the recall is folded into `directives` (the default). */
  recallBlock?: string;
}

/** Where {@link resolveWorkforceModel} puts the recalled knowledge: folded into the
 *  system `directives` (the default — a one-shot reply), or returned as its own
 *  `recallBlock` so a multi-turn caller keeps the system prompt byte-stable. */
export interface WorkforceRecallOptions {
  recall?: 'system' | 'separate';
}

/** Parse the stored `ide_agents.psychometric` JSON into a profile, or `undefined`
 *  when absent/malformed/traitless (a fully neutral vector compiles to nothing). */
function parseAgentPsychometric(raw: unknown): PsychProfile | undefined {
  if (typeof raw !== 'string' || !raw) return undefined;
  try {
    const p = JSON.parse(raw) as PsychProfile;
    return p && typeof p === 'object' && p.vector ? p : undefined;
  } catch {
    return undefined;
  }
}

/** The published agent's base config — query-INDEPENDENT, so it is read-through
 *  cached by tenant + id (agents change rarely post-publish). Grounded recall is layered on
 *  per request (query-dependent) by {@link resolveWorkforceModel}. */
type WorkforceAgentBase = {
  baseModel: string | null;
  descriptor: AgentDescriptor;
  inferenceMode: 'base' | 'lora' | 'hybrid';
  /** `tenant_model:<slug>` of the agent's registered model; absent when it has none. */
  tenantModelRef?: string;
};

/**
 * EXPORTED so the persona-brief resolver (`agentPersonaBrief.ts`) compiles a sub-agent's
 * persona from the SAME cached base every other surface runs the agent on. A second
 * loader would be a second answer to "who is Ada", and the two would drift the first time
 * a descriptor field is added.
 */
/**
 * The resolve cache key. `v2` = the shape with the registered model (1422); an entry the previous
 * Worker cached is never read as one. It carries the tenant's tenant-model and artifact version
 * tokens, so re-pointing a model (or storing an artifact) is seen at once, not after the TTL.
 */
export function workforceResolveCacheKey(tenantId: number, agentId: string, modelsVersion: string, artifactsVersion: string): string {
  return `workforce_model:resolve:v2:${tenantId}:${agentId}:m${modelsVersion}:a${artifactsVersion}`;
}

export async function loadWorkforceAgentBase(env: Env, tenantId: number, agentId: string): Promise<WorkforceAgentBase | null> {
  const [modelsVersion, artifactsVersion] = await Promise.all([
    getCacheVersion(env, tenantModelsVersionKey(tenantId)),
    getCacheVersion(env, artifactsVersionKey(tenantId)),
  ]);
  return getOrSetCached(
    env,
    workforceResolveCacheKey(tenantId, agentId, modelsVersion, artifactsVersion),
    async (): Promise<WorkforceAgentBase | null> => {
      const [a] = await buildDatabase(env)
        .select({
          name: ideAgents.name,
          title: ideAgents.title,
          bio: ideAgents.bio,
          skills: ideAgents.skills,
          base_model: ideAgents.baseModel,
          r2_artifact_key: ideAgents.r2ArtifactKey,
          mamba_state: ideAgents.mambaState,
          inference_mode: ideAgents.inferenceMode,
          psychometric: ideAgents.psychometric,
          tenant_model_slug: tenantModels.slug,
          artifact_format: modelArtifacts.format,
        })
        .from(ideAgents)
        // The agent's registered model and its artifact, both within the agent's tenant (the ONE join).
        .leftJoin(tenantModels, agentTenantModelJoin)
        .leftJoin(modelArtifacts, tenantModelArtifactJoin)
        .where(and(eq(ideAgents.tenantId, tenantId), eq(ideAgents.id, agentId)))
        .limit(1);
      if (!a) return null;
      // Compile the agent's OWN personality (ide_agents.psychometric) into persona
      // directives + exec levers so a Workforce agent executes UNDER its traits on every
      // path that resolves it (team-chat reply, dedicated chat, OpenAI-standard gateway) —
      // previously these descriptor fields existed but were never filled here, so the
      // personality was silently dropped. Compiled ONCE per cached agent base (no per-turn
      // recompute).
      const profile = parseAgentPsychometric(a.psychometric);
      const compiled = profile ? compilePsychometricProfile(profile) : undefined;
      const descriptor: AgentDescriptor = {
        name: String(a.name ?? ''),
        title: String(a.title ?? ''),
        bio: String(a.bio ?? ''),
        skills: (a.skills as string[] | string | null) ?? null,
        r2_artifact_key: (a.r2_artifact_key as string | null) ?? null,
        artifact_format: a.artifact_format ?? null,
        mamba_state: a.mamba_state,
        ...(compiled && compiled.directives.length ? { personaDirectives: compiled.directives } : {}),
        ...(compiled ? { execParams: compiled.params } : {}),
      };
      return {
        baseModel: (a.base_model as string | null) ?? null,
        descriptor,
        // A registered artifact's format is the truth; the stored label is kept only for an agent without one.
        inferenceMode: a.artifact_format
          ? resolveInferenceMode(descriptor)
          : (a.inference_mode as 'base' | 'lora' | 'hybrid') ?? resolveInferenceMode(descriptor),
        ...(a.tenant_model_slug ? { tenantModelRef: formatTenantModelRef(a.tenant_model_slug) } : {}),
      };
    },
    { kvTtlSeconds: 300, l1TtlMs: 60_000 },
  );
}

/**
 * Expands a `builderforce/workforce-<id>` model ref into the agent's base model +
 * persona/memory directives. Returns null for a non-workforce ref or an unknown id.
 *
 * When a `query` is supplied (the caller's latest user message), the agent's ingested
 * proprietary knowledge is recalled (Phase C3, BM25 over `agent_knowledge_chunks`)
 * and folded into the directives through the SAME `lowerAgentSpec` lowering every
 * other surface uses — so a stock OpenAI-SDK caller addressing the model by id gets
 * the agent grounded on its own docs, exactly like the dedicated chat path. The agent
 * base is cached by tenant + id; recall is layered per request (chunk load is itself cached,
 * selection is pure) so the keyspace stays bounded.
 */
export async function resolveWorkforceModel(
  env: Env,
  tenantId: number,
  ref: string | undefined | null,
  query?: string,
  opts: WorkforceRecallOptions = {},
): Promise<ResolvedWorkforceModel | null> {
  if (!ref || !ref.startsWith(WORKFORCE_MODEL_REF_PREFIX)) return null;
  const agentId = ref.slice(WORKFORCE_MODEL_REF_PREFIX.length).trim();
  if (!agentId) return null;

  const base = await loadWorkforceAgentBase(env, tenantId, agentId);
  if (!base) return null;

  const recalledContext = query?.trim()
    ? await recallAgentKnowledge(env, buildDatabase(env), tenantId, agentId, query)
    : '';
  const separate = opts.recall === 'separate';

  // `buildAgentInference` lowers the descriptor to BOTH the system prompt (now carrying
  // the compiled persona directives) AND the persona exec levers — so a caller injects
  // the personality into the prompt AND applies its temperature/reasoning, from one lowering.
  const { systemPrompt, execParams } = buildAgentInference({
    ...base.descriptor,
    recalledContext: separate ? undefined : recalledContext || undefined,
  });

  return {
    baseModel: base.baseModel,
    directives: systemPrompt,
    inferenceMode: base.inferenceMode,
    execParams,
    ...(base.tenantModelRef ? { tenantModelRef: base.tenantModelRef } : {}),
    ...(separate ? { recallBlock: recalledKnowledgeBlock(recalledContext) } : {}),
  };
}
