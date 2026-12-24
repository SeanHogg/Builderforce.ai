/**
 * `/v1/chat/completions` request-side model-ref expansion — carved out of
 * `gatewayChatSupport.ts` (which re-exports it) so the support module stays a set of small
 * response-side derivations.
 *
 *   • `project_evermind:<projectId>` → the project's CURRENT Evermind version
 *     (evermind/<ref>) at call time — the cloud/IDE replica pulling the latest learned
 *     model on each run (pull-on-boundary). The pin's callers are coding surfaces, so
 *     expansion applies the coding-quality gate; closed → plan default, not an error.
 *   • `tenant_model:<slug>` (migration 0211) → its configured base model + system
 *     directives + sampling params. The gateway-side half of the shared resolver, so the
 *     Designer Brain, on-prem hosts, and any external caller honour a tenant's named
 *     model the same way the cloud agent loop does.
 *   • `builderforce/workforce-<id>` → a user's PUBLISHED model: the agent's registered
 *     tenant model when it has one (`ide_agents.tenant_model_id`, resolved through the SAME
 *     tenant-model resolver, so an adapter artifact is refused as device-only), else the
 *     agent's base model; plus persona/memory directives, grounded on the caller's latest
 *     user message. Unknown id → the ref is dropped so the plan default resolves.
 *   • a resolved `evermind/<ref>` is OUR OWN model (served in-Worker from R2): it is
 *     hard-pinned so a hiccup never cascades a tenant's published Evermind out to an
 *     external frontier vendor, and it must be the CALLER's — another tenant's prefix is
 *     refused here, typed, before dispatch (the vendor checks again before loading).
 *
 * `getDb` is a thunk so a body with no ref never builds a database handle.
 */
import type { Env } from '../../env';
import type { DbHandle } from '../shared/dbHandle';
import { resolveWorkforceModel, WORKFORCE_MODEL_REF_PREFIX, type ResolvedWorkforceModel } from '../agent/agentPrompt';
import { isVolatileContent } from '@seanhogg/builderforce-memory/handoff';
import { resolveTenantModel, TENANT_MODEL_REF_PREFIX } from './tenantModelService';
import { assertCloudServable } from './tenantModelResolution';
import { PROJECT_EVERMIND_PREFIX } from '@builderforce/model-artifact';
import { resolveProjectEvermindModelPin } from './projectEvermind';
import { ownModelRefScopeFor } from '../../infrastructure/modelArtifacts/ownModelRefScopeBinding';
import { evermindRefOf, OwnModelNotOwnedError } from '../modelArtifacts/ownedEvermindRef';

export { OwnModelNotOwnedError };

type ChatMessage = { role?: string; content?: unknown };

/** Prepend `directives` to the conversation's system message (or add one). */
function prependSystemDirectives(messages: ChatMessage[], directives: string): void {
  const sysIdx = messages.findIndex((m) => m.role === 'system');
  const sysMsg = sysIdx >= 0 ? messages[sysIdx] : undefined;
  if (sysMsg) {
    const prev = typeof sysMsg.content === 'string' ? sysMsg.content : '';
    messages[sysIdx] = { ...sysMsg, content: `${directives}\n\n${prev}`.trim() };
  } else {
    messages.unshift({ role: 'system', content: directives });
  }
}

export async function expandGatewayModelRefs(
  env: Env,
  getDb: () => DbHandle,
  tenantId: number,
  body: Record<string, unknown>,
): Promise<void> {
  if (typeof body.model === 'string' && body.model.startsWith(PROJECT_EVERMIND_PREFIX)) {
    const expanded = await resolveProjectEvermindModelPin(env, getDb(), tenantId, body.model, { purpose: 'coding' });
    body.model = expanded.model; // undefined when unseeded / off / gate closed → plan default
  }
  if (typeof body.model === 'string' && body.model.startsWith(TENANT_MODEL_REF_PREFIX)) {
    const tm = await resolveTenantModel(env, getDb(), tenantId, body.model);
    // A device-only artifact (gguf, onnx, an adapter) is refused here, typed — never answered on a plan default.
    assertCloudServable(tm);
    // null base → let the plan default resolve; unknown ref → drop the bad id too.
    body.model = tm?.baseModel ?? undefined;
    if (tm?.directives) prependSystemDirectives(body.messages as ChatMessage[], tm.directives);
    if (tm) {
      if (typeof tm.params.temperature === 'number' && body.temperature == null) body.temperature = tm.params.temperature;
      if (typeof tm.params.top_p === 'number' && body.top_p == null) body.top_p = tm.params.top_p;
    }
  }

  if (typeof body.model === 'string' && body.model.startsWith(WORKFORCE_MODEL_REF_PREFIX)) {
    await expandWorkforceModel(env, getDb, tenantId, body);
  }

  const ref = typeof body.model === 'string' ? evermindRefOf(body.model) : null;
  if (ref !== null) {
    if (!(await ownModelRefScopeFor(env, tenantId).owns(ref))) throw new OwnModelNotOwnedError();
    body.modelStrict = true;
  }
}

/** A workforce agent's served base: its registered tenant model when it has one, else its base model. */
async function workforceBaseModel(
  env: Env,
  getDb: () => DbHandle,
  tenantId: number,
  wf: ResolvedWorkforceModel,
): Promise<string | undefined> {
  if (!wf.tenantModelRef) return wf.baseModel ?? undefined;
  const tm = await resolveTenantModel(env, getDb(), tenantId, wf.tenantModelRef);
  // The SAME refusal a direct `tenant_model:` pin gets: an adapter / gguf / onnx runs on device.
  assertCloudServable(tm);
  return tm?.baseModel ?? wf.baseModel ?? undefined;
}

async function expandWorkforceModel(env: Env, getDb: () => DbHandle, tenantId: number, body: Record<string, unknown>): Promise<void> {
  // The caller's latest user message grounds the agent's recall (Phase C3), so a
  // stock OpenAI-SDK call to a workforce model id gets the agent's own docs too.
  const messages = body.messages as ChatMessage[];
  // The request, never a loop's per-turn volatile tail (`<run-state>`) that rides after it.
  const latestUserIdx = latestUserIndex(messages);
  const latestUser = latestUserIdx >= 0 ? messages[latestUserIdx] : undefined;
  const recallQuery = messageText(latestUser?.content);
  // The recall is per REQUEST (it follows the latest user message), so it never goes in
  // the system prompt: there it changed the very first bytes of the prompt whenever the
  // request did, and no turn could read the persona + history from the prefix cache.
  // It rides the latest user message instead — the same per-run placement the Brain
  // uses (`packages/brain-embedded/src/runStore/turnContext.ts`) — so every turn of a tool loop
  // on that message sends identical bytes up to and including it. That holds because
  // the recall is MEMOISED per (agent, normalised query, knowledge version token)
  // (`recallAgentKnowledge`): this expansion re-runs on every tool-loop turn, and a
  // recomputed recall that drifted (a chunk expired, the chunk cache refreshed) would
  // rewrite this message every turn. Cost, stated plainly: the cached prefix breaks at
  // this message ONCE PER USER TURN — a new user message is a new query, a new recall,
  // and the message carrying it is new anyway. An ingest bumps the token (a fresh
  // recall, once); nothing else moves it.
  const wf = await resolveWorkforceModel(env, tenantId, body.model as string, recallQuery, { recall: 'separate' });
  body.model = wf ? await workforceBaseModel(env, getDb, tenantId, wf) : undefined;
  // Before the persona: prepending a system message shifts every index after it.
  if (wf?.recallBlock && latestUser) messages[latestUserIdx] = withBlock(latestUser, wf.recallBlock);
  if (wf?.directives) prependSystemDirectives(messages, wf.directives);
}

/** Index of the latest real user message (never a `<run-state>` tail), or -1. */
function latestUserIndex(messages: readonly ChatMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.role === 'user' && !isVolatileContent(messages[i]!.content)) return i;
  }
  return -1;
}

/** A message's text: the string, or a vision message's text parts joined. Undefined when none. */
function messageText(content: unknown): string | undefined {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return undefined;
  const text = content
    .map((part) => (part && typeof part === 'object' && (part as { type?: unknown }).type === 'text' ? (part as { text?: unknown }).text : undefined))
    .filter((t): t is string => typeof t === 'string' && t.length > 0)
    .join('\n');
  return text || undefined;
}

/** A copy of `message` with `block` appended — a trailing text part for array content. */
function withBlock(message: ChatMessage, block: string): ChatMessage {
  if (typeof message.content === 'string') return { ...message, content: `${message.content}\n\n${block}` };
  if (Array.isArray(message.content)) return { ...message, content: [...message.content, { type: 'text', text: block }] };
  return message;
}
