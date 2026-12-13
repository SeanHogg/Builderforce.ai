/**
 * Per-turn credits on a chat's messages: `creditsCharged` and `auto` for each assistant reply
 * that names its gateway trace (`metadata.provenance.traceId`, stamped by the run that
 * persisted it). A stream cannot carry a figure known only at close, so the reply is read
 * back against its settled usage rows, charged by the SAME rule as the debit (`creditsByKey`).
 *
 * One query per page of messages (every trace id of the page at once), cached on the chat
 * and its newest traced message, so a poll that finds nothing new costs no Neon statement.
 */
import { isFreeModelId } from '@builderforce/model-catalog';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { nonEmptyStr } from '../../domain/shared/coerce';
import { creditsByKey } from '../credits/usageRowsCredits';
import { readTraceUsageRows } from '../llm/traceUsageRows';

/** What a settled turn cost: credits charged, and whether Auto served it (included, so 0). */
export interface TurnCredits {
  creditsCharged: number;
  auto: boolean;
}

/**
 * Did Auto serve this row? The stamp the gateway wrote when it chose the route; a row written
 * before the stamp falls back to the model id (a free-tier id), which misses an Auto model whose
 * id carries no `:free`.
 */
export const servedByAuto = (row: { model: string; autoRouted?: boolean | null }): boolean =>
  row.autoRouted ?? isFreeModelId(row.model);

/** The gateway trace id a persisted message carries in its provenance, or null. */
export function traceIdOfMetadata(metadata: string | null | undefined): string | null {
  if (!metadata) return null;
  try {
    const traceId = (JSON.parse(metadata) as { provenance?: { traceId?: unknown } }).provenance?.traceId;
    return nonEmptyStr(traceId) ?? null;
  } catch {
    return null; // not a provenance-bearing message
  }
}

/** Credits per trace id for a set of traces — one usage read, one charge pass. */
export async function turnCreditsByTrace(
  env: Env | undefined,
  db: Db,
  tenantId: number,
  traceIds: readonly string[],
): Promise<Record<string, TurnCredits>> {
  const rows = await readTraceUsageRows(db, tenantId, traceIds);
  const charged = await creditsByKey(env, db, tenantId, rows.map((row) => ({
    key: row.traceId,
    costUsdMillicents: row.costUsdMillicents,
    byo: row.byo,
    surface: row.surface,
    freeRoute: servedByAuto(row),
  })));
  const out: Record<string, TurnCredits> = {};
  for (const traceId of new Set(rows.map((row) => row.traceId))) {
    const turn = rows.filter((row) => row.traceId === traceId);
    out[traceId] = { creditsCharged: charged.get(traceId) ?? 0, auto: turn.every(servedByAuto) };
  }
  return out;
}

type MessageLike = { id: number; metadata: string | null };

/** A page whose turns have not all settled yet: answered, but never cached. */
class Unsettled {
  constructor(readonly value: Record<string, TurnCredits>) {}
}

async function cachedTurnCredits(
  env: Env | undefined, db: Db, tenantId: number, scope: string, traceIds: readonly string[],
): Promise<Record<string, TurnCredits>> {
  try {
    return await getOrSetCached(env, `chat-turn-credits:${scope}`, async () => {
      const value = await turnCreditsByTrace(env, db, tenantId, traceIds);
      // A trace with no usage row yet is still settling: a cached gap would hide its credits for the TTL.
      if (traceIds.some((traceId) => !(traceId in value))) throw new Unsettled(value);
      return value;
    }, { kvTtlSeconds: 300, l1TtlMs: 5_000 });
  } catch (error) {
    if (error instanceof Unsettled) return error.value;
    throw error;
  }
}

/**
 * The page's messages with `creditsCharged` / `auto` added to every reply that names a
 * settled trace; every other message is returned untouched (same object).
 */
export async function withTurnCredits<M extends MessageLike>(
  env: Env | undefined,
  db: Db,
  tenantId: number,
  chatId: number,
  messages: readonly M[],
): Promise<Array<M & Partial<TurnCredits>>> {
  const traced = messages.flatMap((m) => {
    const traceId = traceIdOfMetadata(m.metadata);
    return traceId ? [{ id: m.id, traceId }] : [];
  });
  if (traced.length === 0) return [...messages];

  const traceIds = [...new Set(traced.map((t) => t.traceId))];
  const lastId = Math.max(...traced.map((t) => t.id));
  const byTrace = await cachedTurnCredits(env, db, tenantId, `${tenantId}:${chatId}:${lastId}:${traceIds.length}`, traceIds);
  return messages.map((m) => {
    const traceId = traceIdOfMetadata(m.metadata);
    const turn = traceId ? byTrace[traceId] : undefined;
    return turn ? { ...m, ...turn } : m;
  });
}
