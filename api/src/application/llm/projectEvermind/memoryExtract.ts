import { stripReasoningScratchpad } from '@builderforce/agent-loop';
import { importProjectMemoryFacts } from '../../memory/importProjectMemoryFacts';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { getProjectEvermindHead } from './head';
import { dispatchProjectEvermindLearnText, flushProjectEvermind } from './coordinator';

/** One raw memory to fold into the model — the `key` is echoed back so the caller
 *  (the VS Code importer) knows exactly which snapshot entries were absorbed and can
 *  safely compact THOSE to stubs. `text` is the fact body; `prompt` its optional cue. */
export interface MemoryExtractEntry {
  key: string;
  text: string;
  prompt?: string;
  weight?: number;
}

/** Outcome of an extract-memories run: which keys were absorbed (queued for learning),
 *  which were skipped and why, and the merged version after a single closing flush — so
 *  the caller only compacts entries the model has actually taken in. */
interface MemoryExtractResult {
  /** Keys accepted into the learn queue — the safe-to-compact set. */
  absorbed: string[];
  /** Number of accepted memories written to project facts on explicit import. */
  factsWritten?: number;
  /** Keys the coordinator rejected (too short / dispatch failure), with a reason. */
  skipped: Array<{ key: string; reason: string }>;
  /** Contributions merged by the closing flush. */
  merged: number;
  /** The model version after the flush (the version stamped into each stub). */
  version: number;
}

/** Hard cap on entries folded per request — bounds the batch (and the serialized
 *  coordinator calls behind it) so one import can't wedge the DO. */
export const MEMORY_EXTRACT_MAX_ENTRIES = 500;

/**
 * Fold a batch of raw memories into ONE project Evermind, then flush once so the
 * knowledge is actually merged (not just queued) before the caller compacts the
 * source. This is the server half of the VS Code Evermind console's "Import from
 * builderforce-memory" action: the editor reads the local memory snapshot and POSTs
 * the entries here; each is enqueued via {@link dispatchProjectEvermindLearnText}
 * (the same producer door "Teach" uses), and a single closing {@link flushProjectEvermind}
 * merges them. Only a SEEDED + CONNECTED Evermind can learn — an unseeded/frozen target
 * is rejected up-front so the UI explains rather than silently absorbing nothing.
 */
export async function extractMemoriesToEvermind(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  entries: MemoryExtractEntry[],
  opts?: { persistProjectFacts?: boolean },
): Promise<{ ok: true; result: MemoryExtractResult } | { ok: false; status: number; error: string }> {
  const head = await getProjectEvermindHead(env, db, tenantId, projectId);
  if (head.version < 1) return { ok: false, status: 400, error: 'this project’s Evermind is not set up yet — enable it before importing memories' };
  if (head.mode !== 'connected') return { ok: false, status: 400, error: 'learning is frozen for this Evermind — set it to Connected before importing' };

  const capped = entries.slice(0, MEMORY_EXTRACT_MAX_ENTRIES);
  const absorbed: string[] = [];
  const accepted: Array<{ key: string; text: string }> = [];
  const skipped: Array<{ key: string; reason: string }> = [];

  // Serialized on purpose: the coordinator is a single DO that adapts each exemplar in
  // its alarm, so firing these concurrently just contends on the same lock. One
  // client→gateway round-trip carries the whole batch (the N+1 we avoid is on the WIRE).
  for (const e of capped) {
    const text = (e.text ?? '').trim();
    if (text.length < 20) { skipped.push({ key: e.key, reason: 'too short (min 20 chars)' }); continue; }
    const res = await dispatchProjectEvermindLearnText(env, tenantId, projectId, text, e.weight, e.prompt);
    if (res.ok) {
      absorbed.push(e.key);
      if (opts?.persistProjectFacts) accepted.push({ key: e.key, text: stripReasoningScratchpad(text) });
      continue;
    }
    const err = res.body['error'];
    skipped.push({ key: e.key, reason: typeof err === 'string' ? err : `dispatch failed (${res.status})` });
  }

  // Merge the queued contributions now so the caller compacts only truly-absorbed facts.
  let merged = 0;
  let version = head.version;
  if (absorbed.length > 0) {
    const flush = await flushProjectEvermind(env, tenantId, projectId);
    if (flush.ok) {
      const m = flush.body['merged'];
      const v = flush.body['version'];
      merged = typeof m === 'number' ? m : 0;
      version = typeof v === 'number' ? v : head.version;
    }
  }

  const factsWritten = opts?.persistProjectFacts
    ? await importProjectMemoryFacts(env, db, tenantId, projectId, accepted)
    : undefined;
  return { ok: true, result: { absorbed, skipped, merged, version, ...(factsWritten !== undefined ? { factsWritten } : {}) } };
}
