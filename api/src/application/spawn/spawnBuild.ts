/**
 * ONE SPAWN BUILD — a creator's request in, operations for their place out.
 *
 *   1. Gate: old enough, a member, and a wallet that can start a build. Checked
 *      BEFORE the model call, because a build that is refused afterwards has
 *      already cost the platform the model call.
 *   2. Ask the coding pool for operations against the place as it is now.
 *   3. Read the operations through the safety gate (`spawnOps.ts`).
 *   4. Report. The build's credits are NOT debited here: the model call writes its
 *      usage row through the shared usage writer, which debits the one AI-credit
 *      wallet keyed on that row (`credits/usageCreditDebit.ts`). Spawn has no debit
 *      of its own, so a build is charged the same unit, by the same rule, as every
 *      other paid call and can never be charged twice.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { completeJson, JSON_OBJECT_FORMAT } from '../llm/completeJson';
import { aiCreditsWallet } from '../credits/creditLedger';
import { MIN_BUILD_CREDITS } from './spawnCatalog';
import { SpawnError } from './spawnErrors';
import { assertSpawnMember } from './spawnMembership';
import { readSpawnOps, type RejectedOp, type SpawnOp } from './spawnOps';
import { readBuildRequest, renderBuildUserMessage, SPAWN_SYSTEM_PROMPT } from './spawnPrompt';
import { estimateTokensFromChars } from '@builderforce/workload';

const MAX_OUTPUT_TOKENS = 12_000;

interface SpawnBuildResult {
  buildId: string;
  reply: string;
  refused: boolean;
  ops: SpawnOp[];
  rejected: RejectedOp[];
  next: string[];
  /** Model tokens the build used — informational; what it cost is debited as credits by the usage writer. */
  tokensUsed: number;
  balance: number;
}

interface ModelAnswer {
  reply: string;
  refused: boolean;
  ops: unknown;
  next: string[];
}

function readAnswer(value: unknown): ModelAnswer | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  const reply = typeof raw.reply === 'string' ? raw.reply.trim().slice(0, 2_000) : '';
  if (!reply && !Array.isArray(raw.ops)) return null;
  return {
    reply,
    refused: raw.refused === true,
    ops: raw.ops,
    next: (Array.isArray(raw.next) ? raw.next : [])
      .filter((n): n is string => typeof n === 'string' && !!n.trim())
      .slice(0, 3)
      .map((n) => n.trim().slice(0, 140)),
  };
}

export async function runSpawnBuild(
  db: Db,
  env: Env,
  input: { tenantId: number; userId: string; body: unknown },
): Promise<SpawnBuildResult> {
  const request = readBuildRequest(input.body);
  if (!request.prompt) throw new SpawnError('Tell us what to build', 400, 'prompt_empty');

  await assertSpawnMember(db, env, { tenantId: input.tenantId, userId: input.userId });
  const affordable = await aiCreditsWallet.reserve(db, env, input.tenantId, MIN_BUILD_CREDITS);
  if (!affordable.ok) throw new SpawnError('You are out of AI credits', 402, 'insufficient_credits');

  const buildId = crypto.randomUUID();
  const userMessage = renderBuildUserMessage(request);
  const out = await completeJson(
    { kind: 'tenant', env, tenantId: input.tenantId, opts: { codingOnly: true, meterUseCase: 'spawn_build', userId: input.userId } },
    {
      system: SPAWN_SYSTEM_PROMPT,
      user: userMessage,
      schema: JSON_OBJECT_FORMAT,
      temperature: 0.3,
      maxTokens: MAX_OUTPUT_TOKENS,
      useCase: 'spawn_build',
    },
    readAnswer,
  );

  if (!out.ok) {
    if (out.reason === 'gateway') throw new SpawnError('The Roblox builder could not be reached. Try again in a moment.', 502, 'generator_unavailable');
    throw new SpawnError('The Roblox builder got muddled on that one. Try saying it a different way.', 502, 'generator_unreadable');
  }

  const answer = out.value;
  const { ops, rejected } = answer.refused ? { ops: [], rejected: [] } : readSpawnOps(answer.ops);
  const proposedAny = Array.isArray(answer.ops) && answer.ops.length > 0;
  // Every operation refused: nothing reaches the place, so the build is not delivered.
  if (!answer.refused && proposedAny && ops.length === 0) {
    throw new SpawnError('The Roblox builder could not build that safely. Try asking a different way.', 502, 'generator_unreadable');
  }

  const usage = out.result?.usage;
  const tokensUsed = usage?.totalTokens
    || (usage ? usage.promptTokens + usage.completionTokens : 0)
    || estimateTokensFromChars(SPAWN_SYSTEM_PROMPT.length + userMessage.length + JSON.stringify(answer).length);

  return {
    buildId,
    reply: answer.reply,
    refused: answer.refused,
    ops,
    rejected,
    next: answer.next,
    tokensUsed: answer.refused ? 0 : tokensUsed,
    balance: await aiCreditsWallet.balance(db, env, input.tenantId),
  };
}
