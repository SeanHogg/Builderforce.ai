/**
 * Code size around a run: the repository's whole-tree {@link CodeSizeSummary} when a WORK run starts, and what it is when
 * the run ends — the start summary plus the run delta's own `code.lines` / `code.godFiles` metric changes (no second
 * walk). CHAT runs (research, answering questions) never measure: neither step runs for them.
 *
 * START. Fire-and-forget, so it can never delay the run's first model call (the rule `runChangeBaseline.ts` documents).
 * The summary is of the COMMITTED tree at HEAD (`measureHeadCodeSize`), cached per (repository, HEAD commit) in the
 * local-first store, so a second run on the same commit does not walk the tree again.
 *
 * RECORDS. Device-only `run-delta` rows (put, never journaled: nothing here syncs) whose payload deliberately has NO
 * `runId` / `chatId` / `repository` key, so the run-delta record indexes never see them.
 */
import { newLocalRecord, type LocalFirstStore } from "@builderforce/local-first";
import { normalizeChatMode } from "@seanhogg/builderforce-brain-embedded";
import { diffCodeSize, type CodeSizeDelta, type CodeSizeSummary } from "@builderforce/code/measure";
import type { CodeSizeMeasurement } from "@builderforce/agent-tools";
import { normalizePath } from "../git/gitChangeModel";
import { sha, type StoredRunDelta } from "./runDeltaRecords";

export interface CodeSizeCacheValue { kind: "code-size-cache"; summary: CodeSizeSummary }
/** What a work run records: the tree before, after, and the signed difference. */
export interface CodeSizeRunValue { kind: "code-size-run"; run: string; before: CodeSizeSummary; after: CodeSizeSummary; delta: CodeSizeDelta }

export interface CodeSizeAtRunDeps {
  store: LocalFirstStore;
  deviceId(): string;
  /** The repository top-level folders the run covers, for a workspace folder (empty when it is not in a git repository). */
  repositoryRoot(folder: string): Promise<string | undefined>;
  headOf(root: string): Promise<string | undefined>;
  /** The repository's durable identity (remote URL, else its root). */
  identityOf(root: string): Promise<string>;
  /** The committed tree at HEAD, whole (`maxFiles` at its hard ceiling). */
  measure(root: string): Promise<CodeSizeMeasurement | { error: string }>;
  log(what: string, error: unknown): void;
  now?(): Date;
}

export interface CodeSizeAtRun {
  /** A run started. Work only; returns at once, the measurement continues in the background. */
  begin(run: { runId: string; chatMode?: string; folders: readonly string[] }): void;
  /** A run's delta was stored. Work only; the record, or undefined (chat run, nothing measured, the metrics unmeasured). */
  finish(run: { runId: string; chatMode?: string }, stored: StoredRunDelta): Promise<CodeSizeRunValue | undefined>;
}

/** Whether a run measures: a missing mode is work (the vocabulary's own default); `chat` never measures. */
export const measuresCodeSize = (chatMode: string | undefined): boolean => normalizeChatMode(chatMode ?? "work") === "work";

const cacheId = (identity: string, head: string): string => `code-size-cache:${sha(identity)}:${head}`;
export const runRecordId = (runId: string, root: string): string => `code-size-run:${runId}:${sha(normalizePath(root))}`;

const metricOf = (stored: StoredRunDelta, id: string): { before: number; after: number } | undefined => {
  const m = stored.value.delta.dimensions.flatMap((d) => d.metrics).find((x) => x.metricId === id);
  return m && m.before !== null && m.after !== null ? { before: m.before, after: m.after } : undefined;
};

export function createCodeSizeAtRun(deps: CodeSizeAtRunDeps): CodeSizeAtRun {
  const now = deps.now ?? (() => new Date());
  /** runId → its repositories' start summaries by normalized root (undefined when one could not be had), and when the lookups settled. */
  const starts = new Map<string, { byRoot: Map<string, Promise<CodeSizeSummary | undefined>>; readonly settled: Promise<unknown> }>();
  /** The most runs remembered: a run's entry is only read by its own end. */
  const MAX_REMEMBERED_RUNS = 20;

  const startSummary = async (root: string): Promise<CodeSizeSummary | undefined> => {
    const head = await deps.headOf(root);
    if (!head) return undefined;
    const id = cacheId(await deps.identityOf(root), head);
    const cached = await deps.store.read((tx) => tx.get<CodeSizeCacheValue>("run-delta", id));
    if (cached && !cached.deletedAt && cached.payload.kind === "code-size-cache") return cached.payload.summary;
    const measured = await deps.measure(root);
    if ("error" in measured) throw new Error(measured.error);
    // A capped walk is not the tree: it is neither a baseline nor cached.
    if (measured.truncated) throw new Error("the repository has more measured files than the ceiling");
    await deps.store.transact(async (tx) => {
      if (await tx.get("run-delta", id)) return;
      await tx.put(newLocalRecord<CodeSizeCacheValue>({
        id, entityType: "run-delta", deviceId: deps.deviceId(), occurredAt: now().toISOString(), schemaVersion: 1,
        payload: { kind: "code-size-cache", summary: measured.summary },
      }));
    });
    return measured.summary;
  };

  return {
    begin({ runId, chatMode, folders }) {
      if (!measuresCodeSize(chatMode)) return;
      const byRoot = new Map<string, Promise<CodeSizeSummary | undefined>>();
      const lookups: Array<Promise<void>> = [];
      // A getter: `lookups` fills as the folders resolve, so it is read when asked, never copied now.
      starts.set(runId, { byRoot, get settled() { return Promise.all(lookups); } });
      if (starts.size > MAX_REMEMBERED_RUNS) starts.delete(starts.keys().next().value!);
      for (const folder of folders) {
        lookups.push((async () => {
          const root = await deps.repositoryRoot(folder).catch((error: unknown) => (deps.log(`code size ${runId}`, error), undefined));
          if (!root) return;
          const key = normalizePath(root);
          if (byRoot.has(key)) return;
          const summary = startSummary(root).catch((error: unknown) => (deps.log(`code size ${runId}`, error), undefined));
          byRoot.set(key, summary);
          await summary;
        })());
      }
    },

    async finish({ runId, chatMode }, stored) {
      if (!measuresCodeSize(chatMode)) return undefined;
      const root = stored.local.root;
      // The start's repository lookups run detached, so the run's repository may still be resolving: wait for the lookups to settle.
      const start = starts.get(runId);
      await start?.settled;
      const before = await start?.byRoot.get(normalizePath(root));
      if (!before) return undefined;
      const lines = metricOf(stored, "code.lines");
      const gods = metricOf(stored, "code.godFiles");
      if (!lines || !gods) return undefined;
      const after: CodeSizeSummary = {
        ...before,
        codeLines: Math.max(0, before.codeLines + lines.after - lines.before),
        godFiles: Math.max(0, before.godFiles + gods.after - gods.before),
      };
      const value: CodeSizeRunValue = { kind: "code-size-run", run: runId, before, after, delta: diffCodeSize(before, after) };
      const id = runRecordId(runId, root);
      await deps.store.transact(async (tx) => {
        if (await tx.get("run-delta", id)) return;
        await tx.put(newLocalRecord<CodeSizeRunValue>({
          id, entityType: "run-delta", deviceId: deps.deviceId(), occurredAt: now().toISOString(), schemaVersion: 1, payload: value,
        }));
      });
      return value;
    },
  };
}
