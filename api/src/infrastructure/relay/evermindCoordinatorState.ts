/**
 * The Evermind coordinator's storage VOCABULARY: the shapes it persists, the keys it persists
 * them under, the caps that bound them, and the small storage reads every handler shares.
 *
 * `ProjectEvermindCoordinatorDO` is a thin router over handler modules (`evermindDrain`,
 * `evermindCoordinatorReads`, `evermindMemoryStore`); all of them speak THIS vocabulary, so a
 * key or a cap is spelled once. Storage keys here are LIVE DATA in every project's Durable
 * Object: renaming one orphans what the room has learned.
 */
import type { PreDistilledLearnText } from '../../application/llm/evermindDistillation';
import type { RecordedSkipReason } from '../../application/llm/evermindTeacher';
import type { Db } from '../database/connection';
import type { DurableErrorReporter } from '../../application/observability/durableErrorReporter';
import type { Env } from '../../env';
import type { EvermindMemoryStore } from './evermindMemoryStore';

/** Debounce window — a burst of learns within this window folds into one merge. */
export const DEBOUNCE_MS = 15_000;
/** Hard cap on queued contributions (oldest dropped past this) — cost guard. */
export const MAX_PENDING = 512;
/** Max accepted run-text length (chars) — a text-path push is capped up front. */
export const MAX_TEXT_CHARS = 8000;
/** Max text-path adaptations (fits) run in ONE alarm — bounds the DO's per-alarm
 *  CPU; any beyond this stay queued and fold into the next debounced merge. */
export const MAX_FITS_PER_ALARM = 8;
/** Default page size for the inspection surface — how many memories the console
 *  shows without asking for more. NOT a retention cap: every merged contribution is
 *  kept durably under its own `mem:` key (see {@link memKey}). It was a retention
 *  cap until 2026-08-19, which meant knowledge older than the last 24 merges could
 *  not be reviewed, corrected or forgotten — it was still in the weights and still
 *  recallable, just invisible to the audit. */
export const RECENT_PAGE_MAX = 24;
/** Hard ceiling on ONE page, so a caller cannot ask the DO to materialise the whole
 *  history in a single response. The analyzer pages through instead. */
export const RECENT_PAGE_LIMIT = 200;
/**
 * How many of the most recent memories RECALL scans.
 *
 * Recall is a per-turn hot path that pays one cosine comparison per memory, so it is
 * deliberately bounded where the AUDIT is not — an unbounded scan would put the
 * Worker's CPU budget at the mercy of how long the project has been learning. The
 * bound is on recall alone; nothing is deleted, and the analyzer still walks
 * everything.
 */
export const RECALL_SCAN_MAX = 256;
export const RECALL_REEMBED_MAX = 8;
/** How many memories ONE reindex call re-embeds. Reindexing runs a forward pass per
 *  memory, so a project with thousands would blow the request's CPU budget; the
 *  handler returns a cursor and `remaining` so the caller continues where it left
 *  off rather than silently doing part of the job. */
export const REINDEX_BATCH_MAX = 64;
/** Chars of the task prompt kept per recent entry — enough for the console's
 *  "view detail" to show the whole task, not a truncated teaser. */
export const RECENT_PROMPT_CHARS = 800;
/** Chars of the learned run/exemplar text kept per recent entry — generous enough
 *  that "view detail" is meaningful. Each memory is now its OWN storage value, so
 *  the 128 KiB per-value cap applies per memory (800 + 2000 chars + one packed
 *  embedding ≈ 3.5 KB) rather than to the whole history — which is what let the
 *  retention cap go. */
export const RECENT_TEXT_CHARS = 2000;
/** How many per-merge training points to retain for the Knowledge Map's training
 *  readout (a small sparkline of loss + weight movement across recent versions). */
export const TRAINING_MAX = 40;
/** How many held-out taught examples to keep for the automatic regression check. */
export const EVAL_MAX = 6;
/** Chars of each held-out example's text kept (eval only reads the first tokens). */
export const EVAL_TEXT_CHARS = 1000;
/** How many per-version eval points to retain (the ▲/▼ history). */
export const EVAL_POINTS_MAX = 40;

export interface PendingEntry {
  id: number;
  /** The head version this delta/text was taken against (must match at merge time). */
  baseVersion: number;
  /** base64 serialized RowDelta — a PRE-DIFFED contribution from the `/learn` door
   *  (the on-prem runner fitted it locally). Undefined for a text-path entry. */
  diffB64?: string;
  /** Raw run text the coordinator adapts+diffs IN THE ALARM; the default producer
   *  path so IDE/cloud never pay training CPU themselves. */
  text?: string;
  /** Optional task prompt (the ticket) the run addressed. When present AND a teacher
   *  is pinned, the teacher ANSWERS this prompt so the SSM learns (task → ideal
   *  answer) rather than refining the raw output. */
  prompt?: string;
  /** Provenance for a DELTA entry (the run's ticket). A pre-diffed weight delta has no
   *  text, so this is the only thing that makes its merged row inspectable. */
  label?: string;
  /** Optional sample weight (e.g. tokens learned) for the FedAvg merge. */
  weight: number;
  /** The Brain chat this contribution came from. Carried through the queue so the
   *  merged memory keeps its provenance — see {@link RecentEntry.chatId}. */
  chatId?: number;
  /** Present when `text` ALREADY went through distillation (a deferred teacher's batch
   *  settled): the alarm adapts on it as is and records this provenance — no teacher. */
  distillation?: PreDistilledLearnText['distillation'];
}

export interface CoordMeta {
  tenantId: number;
  projectId: number;
}

export interface LearnTextBody {
  tenantId: number;
  projectId: number;
  text: string;
  /** Optional task prompt threaded for teacher distillation (task → ideal answer). */
  prompt?: string;
  weight?: number;
  /** The Brain chat this contribution came from, when it came from one. Recall uses it
   *  to put a conversation's OWN memories first — see {@link RecentEntry.chatId}. */
  chatId?: number;
  /** Set by the deferred-teacher batch handler: the text is already distilled. */
  distillation?: unknown;
  /** Set with `distillation`: the contribution id whose teacher call was deferred. */
  deferredContributionId?: number;
}

/** A contribution whose teacher call went to a provider batch: the job it waits on, and
 *  — once the batch answer was posted back — the contribution it became. */
export interface DeferredContribution {
  batchJobId?: number;
  replacedBy?: number;
}

/** One inspectable record of a contribution the coordinator merged into a version.
 *  The `text`/`prompt` are short snippets (the full run is not retained), so this is
 *  a human-readable trail of what the model learned, not a replayable corpus. */
export interface RecentEntry {
  /** Stable unique id (the source contribution's sequence id) — lets the console
   *  target a specific learned memory (e.g. highlight it on a Validate recall). */
  id: number;
  /** 'text' = a run/exemplar adapted here; 'delta' = a pre-diffed weight delta pushed
   *  through `/learn` by an on-prem runner that ran the fit itself (its `prompt` slot
   *  carries the push's label, since a diff has no text). */
  kind: 'text' | 'delta';
  /** The version this contribution was merged INTO (head.version + 1 at merge time). */
  version: number;
  /** Epoch ms the merge landed. */
  at: number;
  /** FedAvg sample weight (tokens learned / caller-supplied). */
  weight: number;
  /** True when this contribution's weights were actually fitted and pushed into the
   *  FedAvg batch — i.e. it MOVED the neocortex, not merely got recorded. Stamped at
   *  the point the checkpoint diff is pushed, so region attribution in the Knowledge
   *  Map rests on data rather than on the ordering of statements in the drain.
   *  Absent on rows written before this field existed; every such row was fitted (the
   *  merge loop had no path that recorded an unfitted contribution), so consumers must
   *  read `fitted !== false`, not `fitted === true`. */
  fitted?: boolean;
  /** Readable snippet of the task prompt the run addressed (text-path only). */
  prompt?: string;
  /** Readable snippet of the run/exemplar text that was learned (text-path only).
   *  ABSENT when a pinned teacher failed on a teach-a-task: the only text available
   *  there is the question itself, and recording that would present the question as
   *  its own answer. `skipReason` carries what to show instead. */
  text?: string;
  /** True when a frontier teacher shaped what was learned (text-path only). A teach-a-task
   *  is only meaningful when this is true — it's the frontier answer that got distilled. */
  distilled?: boolean;
  /** The frontier model that distilled this entry (present when `distilled`). */
  teacherModel?: string;
  /** Why distillation did NOT happen (present when a text entry wasn't distilled).
   *  Surfaced in the console so a silently-broken teacher is visible, not guessed at.
   *  Widened to {@link RecordedSkipReason} because the legacy-provenance backfill also
   *  writes here — a merge itself can only ever produce a `TeacherSkipReason`. */
  skipReason?: RecordedSkipReason;
  /** Operator-facing detail behind `skipReason` (HTTP status, exception message). */
  skipDetail?: string;
  /** The teacher model that was pinned but failed (present on a distillation fault). */
  attemptedTeacherModel?: string;
  /** base64-packed SSM embedding of this memory (text-path only), computed at merge
   *  time from the merged model so recall only has to embed the QUERY. Never returned
   *  to callers — it lives here purely to power recall. */
  emb?: string;
  /** Immutable model and embedding recipe used to produce emb. */
  embeddingFingerprint?: string;
  /**
   * The Brain chat that contributed this memory, when one did.
   *
   * Recall was scoped to (tenant, project, query) and nothing else, so reopening a
   * conversation surfaced whatever the WHOLE project had ever learned that matched
   * lexically — including turns from unrelated chats, which reads to the user as the
   * assistant "remembering" things that were never said in this conversation. A
   * memory could not be attributed to its source because nothing recorded one.
   *
   * ABSENT on every memory merged before this field existed, and on contributions
   * that genuinely have no chat (agent task runs, incident post-mortems, imports).
   * Absent therefore means "project-wide", never "belongs to no chat" — recall must
   * treat it as a broader TIER, not as a non-match.
   */
  chatId?: number;
}

/** What a merge records about one contribution, before the merge stamps its version and time. */
export type MergedMemory = Omit<RecentEntry, 'version' | 'at'>;

/** One inspectable record of the ACTUAL training that produced a version — the real
 *  signal the Knowledge Map surfaces so "teaching" reads as the weight update it is,
 *  not a black box. All fields are measured, never fabricated: `loss` is the mean
 *  next-token cross-entropy the trainer reported this merge, `moved`/`deltaNorm` are
 *  how many neocortex weights changed and how far they moved (base→merged L2). */
export interface TrainingPoint {
  /** The version this training run produced (head.version + 1 at merge time). */
  version: number;
  /** Epoch ms the merge landed. */
  at: number;
  /** Mean training loss across the adaptations folded into this merge (0 when the
   *  merge was pure pre-diffed deltas, i.e. no local fit ran here to measure loss). */
  loss: number;
  /** Training sequences (token windows) fed to the trainer this merge. */
  seqs: number;
  /** How many distinct neocortex weights the merged delta changed. */
  moved: number;
  /** L2 norm of the weight movement base→merged — magnitude of the update. */
  deltaNorm: number;
  /** How many contributions were folded into this version. */
  merged: number;
}

/** One automatic pre/post regression check: the PREVIOUS vs the MERGED model scored on
 *  the SAME held-out set of the project's prior taught examples. `delta = baseLoss -
 *  newLoss` (positive = the merge improved / retained on prior tasks; negative = it
 *  regressed). Measured, never fabricated — the ▲/▼ the Knowledge Map + console show. */
export interface EvalPoint {
  /** The version this check evaluated (the merge's result version). */
  version: number;
  /** Epoch ms the merge landed. */
  at: number;
  /** Mean held-out loss of the PREVIOUS version's model. */
  baseLoss: number;
  /** Mean held-out loss of the MERGED (new) version's model. */
  newLoss: number;
  /** baseLoss - newLoss (positive = improved / retained, negative = regressed). */
  delta: number;
  /** How many held-out examples the check scored. */
  evalSize: number;
}

export const PENDING_KEY = 'pending';
/** `deferred:<id>` — a contribution whose teacher call was queued on a provider batch. */
export const deferredKey = (id: number): string => `deferred:${id}`;
export const META_KEY = 'meta';
export const SEQ_KEY = 'seq';
/** LEGACY single-value ring. Retained only so the memory store can fold it into the
 *  per-memory keys on first touch; never written again. */
export const RECENT_KEY = 'recent';
/** Prefix for the per-memory durable keys — ONE storage value per memory, which is
 *  what lifts the 24-entry cap: the old ring was a single value under a 128 KiB
 *  limit, so retention was bounded by the value size rather than by any product
 *  requirement. */
export const MEM_PREFIX = 'mem:';
/** Denormalised count of `mem:` keys. Justified: DO storage has no key-only list, so
 *  counting otherwise means materialising every memory; and the DO is the SINGLE
 *  writer, so the counter cannot drift behind a concurrent writer. Recomputed
 *  whenever a read finds it absent (which is also how it is seeded at migration). */
export const MEM_COUNT_KEY = 'memCount';

/** Zero-padded so lexicographic key order is numeric id order is chronological order
 *  — which is what lets `storage.list({ reverse: true })` page newest-first without
 *  loading anything it is not returning. 12 digits covers any plausible id. */
export function memKey(id: number): string {
  return `${MEM_PREFIX}${String(id).padStart(12, '0')}`;
}

/**
 * Per-DO storage schema marker. DO storage has no migration runner and ring rows are
 * never rewritten, so a shape change that has to reach ALREADY-STORED rows needs its
 * own versioned, resumable walk — this key is what makes that walk run once per DO
 * instead of on every read. `provenance` is the highest backfill version applied;
 * `provenanceCursor` is where a partially-completed walk resumes.
 */
export const SCHEMA_KEY = 'schema';

export interface CoordSchema {
  /** Highest applied provenance-backfill version (see PROVENANCE_SCHEMA_VERSION). */
  provenance?: number;
  /** Resume cursor (an exclusive memory id) for an in-progress provenance walk. */
  provenanceCursor?: number;
}

export const TRAINING_KEY = 'training';
/** Held-out taught examples (rolling) used by the automatic regression check. */
export const EVAL_KEY = 'eval';
/** Per-version eval points (the ▲/▼ history). */
export const EVAL_POINTS_KEY = 'evalPoints';

/** What every handler module needs from the coordinator DO. */
export interface CoordinatorHost {
  readonly state: DurableObjectState;
  readonly env: Env;
  readonly db: Db;
  /** Bound once by the DO so no call site can forget the runtime override. */
  readonly reportError: DurableErrorReporter;
  readonly memories: EvermindMemoryStore;
  /** Persist a merge's contributions as durable per-memory rows. */
  recordRecent(entries: RecentEntry[]): Promise<void>;
}

/** The queued-but-unmerged contributions (empty when there are none). */
export async function readPending(storage: DurableObjectStorage): Promise<PendingEntry[]> {
  return (await storage.get<PendingEntry[]>(PENDING_KEY)) ?? [];
}

/** Append `point` to a newest-first ring stored under `key`, capped at `max`. */
export async function pushRing<T>(storage: DurableObjectStorage, key: string, point: T, max: number): Promise<void> {
  const current = (await storage.get<T[]>(key)) ?? [];
  await storage.put(key, [point, ...current].slice(0, max));
}

/** Remove processed entries by id, preserving any that arrived concurrently. */
export async function dropProcessed(storage: DurableObjectStorage, ids: number[]): Promise<void> {
  const idSet = new Set(ids);
  const remaining = (await readPending(storage)).filter((e) => !idSet.has(e.id));
  if (remaining.length > 0) await storage.put(PENDING_KEY, remaining);
  else await storage.delete(PENDING_KEY);
}

/** A positive number from a query parameter, or undefined when absent or not one. */
export function positiveParam(url: URL, name: string): number | undefined {
  const asked = Number(url.searchParams.get(name));
  return Number.isFinite(asked) && asked > 0 ? asked : undefined;
}
