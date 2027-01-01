/**
 * The `EvaluationRecord`: ONE immutable, versioned record of a created model's evaluation
 * (docs/specs/own-model.md §4, Eval). Where `EvalSummary` is the few numbers the server stores,
 * this is the full account a client-side evaluator (the VSIX native `bfi` loop) produces: which
 * artifact — and which base and adapter, by DIGEST — answered which held-out split of which
 * dataset, on which engine, backend and hardware, and what the paired comparison measured.
 *
 * A record is written once and never amended: a re-evaluation is a new record with a new
 * `createdAt`. It is never folded into the artifact's `ArtifactManifest` (the manifest stays the
 * bytes' description; the record is one RUN's account of them).
 *
 * Pure — no I/O. `evaluationRecordProblems` is the one validator every writer and reader shares.
 */
import { isSha256Hex } from './digest.js';
import { ENGINE_IDS, type EngineId } from './formats.js';

/** The record layout's version. Readers refuse anything else; writers always write this one. */
export const EVALUATION_RECORD_VERSION = 1;

/** The largest record a reader accepts (serialized). A record holds identities and means, never rows. */
export const EVALUATION_RECORD_MAX_BYTES = 32 * 1024;

/**
 * The floor of the control comparison: each arm — candidate, base, retrieval — must have
 * answered at least this many held-out rows for a win to stand (the server's held-out floor).
 */
export const EVALUATION_MIN_ARM_ROWS = 10;

/** The win margin: the candidate's mean ROUGE-L must clear EVERY control's by at least this. */
export const EVALUATION_MIN_ROUGEL_MARGIN = 0.02;

/**
 * One arm of the paired comparison, all answering the SAME held-out prompts:
 *   - `base`      the base model alone (the job's base artifact, or an adapter's base);
 *   - `candidate` the artifact under evaluation (a GGUF, or the base with its adapter merged);
 *   - `retrieval` the base with the nearest training rows as context (the RAG control);
 *   - `combined`  the candidate with the same retrieval context.
 */
export type EvaluationArmId = 'base' | 'candidate' | 'retrieval' | 'combined';

export const EVALUATION_ARM_IDS: readonly EvaluationArmId[] = ['base', 'candidate', 'retrieval', 'combined'];

export interface EvaluationArmMetrics {
  /** Held-out rows this arm answered (a row it failed on counts in `EvaluationRecord.counts.failures`, not here). */
  rows: number;
  /** Mean exact match (0..1) over the rows EVERY comparison arm answered (the paired set; absent when it is empty). */
  exact?: number;
  /** Mean ROUGE-L (0..1) over the paired set, so no arm is scored only on its own successes. */
  rougeL?: number;
  /** Rows whose output matched the expected text exactly. */
  passes: number;
  /** Time to first token, ms: nearest-rank percentiles over the answered rows. */
  ttftMsP50: number;
  ttftMsP95: number;
  /** Mean decode rate (tokens/s) over the answered rows. */
  decodeTokensPerSec: number;
  /** The bytes this arm loaded to run (the weights; an adapter arm adds its adapter's). */
  memoryBytes: number;
  /** Wall time of the model load, ms. */
  loadMs: number;
}

/**
 * What the comparison concluded. `beats-controls` means the candidate out-scored the base AND the
 * retrieval control (the promotion gate's `beatsBothControls` rule) — a LOCAL reading, recorded;
 * it never promotes anything by itself.
 */
export type EvaluationDecision = 'beats-controls' | 'does-not-beat-controls' | 'no-control';

export const EVALUATION_DECISIONS: readonly EvaluationDecision[] = ['beats-controls', 'does-not-beat-controls', 'no-control'];

/**
 * The comparison's floor and margin. As the decision's INPUT they override the defaults (the
 * server's); as the record's `decisionLimits` they name what the writer enforced, so a reader
 * never has to know the evaluator's version to read a verdict.
 */
export interface EvaluationDecisionLimits {
  minRows?: number;
  minRougeLMargin?: number;
  /** The rows every comparison arm answered, over which the arms' ROUGE-L means were computed. */
  pairedRows?: number;
}

/**
 * THE decision rule, recomputed from the per-arm metrics — the ONE function every host derives
 * `decision` with, so a posted decision is a claim that can be checked, never trusted:
 *
 *   - `no-control`            there was no base arm to compare against;
 *   - `does-not-beat-controls` any of: a held-out row the candidate FAILED on (`counts.failures`),
 *                             a MISSING retrieval arm (it cannot count as beaten), an arm under
 *                             the row floor, a missing ROUGE-L, or a win under the margin;
 *   - `beats-controls`        the candidate's mean ROUGE-L clears the base's AND the retrieval
 *                             control's by the margin, on enough rows, with no failures.
 */
export function recomputeEvaluationDecision(
  record: Pick<EvaluationRecord, 'arms' | 'counts'>,
  limits: EvaluationDecisionLimits = {},
): EvaluationDecision {
  const minRows = limits.minRows ?? EVALUATION_MIN_ARM_ROWS;
  const margin = limits.minRougeLMargin ?? EVALUATION_MIN_ROUGEL_MARGIN;
  const candidate = record.arms.candidate;
  const base = record.arms.base;
  if (!candidate || !base) return 'no-control';
  const retrieval = record.arms.retrieval;
  if (!retrieval || record.counts.failures > 0) return 'does-not-beat-controls';
  if (candidate.rows < minRows || base.rows < minRows || retrieval.rows < minRows) return 'does-not-beat-controls';
  const c = candidate.rougeL;
  const b = base.rougeL;
  const r = retrieval.rougeL;
  if (c === undefined || b === undefined || r === undefined) return 'does-not-beat-controls';
  // A hair of slack for binary floating point at the margin boundary.
  return c - b >= margin - 1e-9 && c - r >= margin - 1e-9 ? 'beats-controls' : 'does-not-beat-controls';
}

/** The decoding the arms ran with, pinned so a record says HOW its answers were produced. */
export interface EvaluationGeneration {
  /** 0 is greedy (deterministic) decoding. */
  temperature: number;
  /** The bound one generation was allowed. */
  maxTokens: number;
}

/** Which dataset, which predetermined split of it, and how many of its rows were scored. */
export interface EvaluationDatasetIdentity {
  id: string;
  /** Lowercase hex sha256 of the downloaded JSONL the split was computed from. */
  digest: string;
  split: 'eval';
  seed: string;
  evalRatio: number;
  /** The held-out rows this evaluation ran (a capped run records the rows it used). */
  rows: number;
}

export interface EvaluationHardware {
  /** The backend the candidate loaded on, as the engine reported it (`cpu`, `webgpu`). */
  backend: string;
  deviceMemoryBytes?: number;
  gpu?: string;
}

/** One evaluation of one artifact. Immutable once written. */
export interface EvaluationRecord {
  version: typeof EVALUATION_RECORD_VERSION;
  /** The artifact under evaluation and its digest (`artifactDigest` over its manifest's files). */
  artifactId: string;
  artifactDigest: string;
  /** The base the comparison ran against, when there was one (its own artifact id and digest). */
  baseArtifactId?: string;
  baseDigest?: string;
  /** The adapter the candidate merges over the base (it IS the artifact when the artifact is one). */
  adapterArtifactId?: string;
  adapterDigest?: string;
  /** The prompt template every arm rendered with (a template id, never the prompts themselves). */
  template: string;
  dataset: EvaluationDatasetIdentity;
  engine: EngineId;
  /** The backend the candidate loaded on, as the engine reported it. */
  backend: string;
  /** The engine build's version (the native addon's SOURCE revision). */
  engineVersion: string;
  /** The evaluator's own version: which code produced this record. */
  evaluatorVersion: string;
  hardware: EvaluationHardware;
  /** Per-arm metrics; `candidate` is always present, the controls when the job's data supports them. */
  arms: Partial<Record<EvaluationArmId, EvaluationArmMetrics>>;
  counts: {
    /** Rows the candidate answered with an exact match (its arm's `passes`). */
    functionalPasses: number;
    /** Rows the base passed and the candidate did not. */
    lostPasses: number;
    /** Held-out rows the candidate could not answer at all. Never silently scored. */
    failures: number;
  };
  decision: EvaluationDecision;
  /** The limits {@link decision} enforced (minimum paired rows, RougeL margin). */
  decisionLimits?: EvaluationDecisionLimits;
  /** The decoding every arm ran with; a record whose pinned mode differs from what ran is rejected by its writer. */
  generation?: EvaluationGeneration;
  /** ISO-8601 time the evaluation completed. */
  createdAt: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

const isNonNegativeInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

const isNonNegativeNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

const isUnitInterval = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;

const RECORD_KEYS: readonly string[] = [
  'version', 'artifactId', 'artifactDigest', 'baseArtifactId', 'baseDigest', 'adapterArtifactId', 'adapterDigest',
  'template', 'dataset', 'engine', 'backend', 'engineVersion', 'evaluatorVersion', 'hardware', 'arms', 'counts',
  'decision', 'decisionLimits', 'generation', 'createdAt',
];
const DATASET_KEYS: readonly string[] = ['id', 'digest', 'split', 'seed', 'evalRatio', 'rows'];
const HARDWARE_KEYS: readonly string[] = ['backend', 'deviceMemoryBytes', 'gpu'];
const ARM_KEYS: readonly string[] = ['rows', 'exact', 'rougeL', 'passes', 'ttftMsP50', 'ttftMsP95', 'decodeTokensPerSec', 'memoryBytes', 'loadMs'];
const COUNTS_KEYS: readonly string[] = ['functionalPasses', 'lostPasses', 'failures'];
const LIMITS_KEYS: readonly string[] = ['minRows', 'minRougeLMargin', 'pairedRows'];
const GENERATION_KEYS: readonly string[] = ['temperature', 'maxTokens'];

/** The keys of `value` the contract does not name; a strict record carries nothing else. */
function unknownKeys(value: Record<string, unknown>, allowed: readonly string[]): string[] {
  return Object.keys(value).filter((key) => !allowed.includes(key));
}

function armProblems(name: string, arm: unknown, out: string[]): void {
  if (!isRecord(arm)) {
    out.push(`arm ${name} is not an object`);
    return;
  }
  for (const key of unknownKeys(arm, ARM_KEYS)) out.push(`arm ${name} has unknown key ${key}`);
  if (!isNonNegativeInt(arm.rows)) out.push(`arm ${name}.rows must be a non-negative integer`);
  if (!isNonNegativeInt(arm.passes)) out.push(`arm ${name}.passes must be a non-negative integer`);
  if (isNonNegativeInt(arm.rows) && isNonNegativeInt(arm.passes) && (arm.passes as number) > (arm.rows as number)) {
    out.push(`arm ${name}.passes exceeds its rows`);
  }
  if (arm.exact !== undefined && !isUnitInterval(arm.exact)) out.push(`arm ${name}.exact must be between 0 and 1`);
  if (arm.rougeL !== undefined && !isUnitInterval(arm.rougeL)) out.push(`arm ${name}.rougeL must be between 0 and 1`);
  for (const key of ['ttftMsP50', 'ttftMsP95', 'decodeTokensPerSec', 'memoryBytes', 'loadMs'] as const) {
    if (!isNonNegativeNumber(arm[key])) out.push(`arm ${name}.${key} must be a non-negative number`);
  }
}

/**
 * Every problem `value` has as an `EvaluationRecord`, in words a log can print; empty when it is
 * one. Required identities (artifact, digests, dataset, engine, versions, template, `createdAt`)
 * must be present and well-formed, every metric must sit in its range, the shape is STRICT (an
 * unknown key at any level, or a payload over {@link EVALUATION_RECORD_MAX_BYTES}, is refused),
 * and the decision must equal what {@link recomputeEvaluationDecision} derives from the arms —
 * the server's row floor and ROUGE-L margin included.
 */
export function evaluationRecordProblems(value: unknown): string[] {
  const out: string[] = [];
  if (!isRecord(value)) return ['an evaluation record is an object'];
  let serialized: number | null = null;
  try {
    serialized = JSON.stringify(value).length;
  } catch {
    out.push('an evaluation record must be JSON-serializable');
  }
  if (serialized !== null && serialized > EVALUATION_RECORD_MAX_BYTES) {
    out.push(`an evaluation record must be at most ${EVALUATION_RECORD_MAX_BYTES} bytes`);
  }
  for (const key of unknownKeys(value, RECORD_KEYS)) out.push(`unknown key ${key}`);
  if (value.version !== EVALUATION_RECORD_VERSION) out.push(`version must be ${EVALUATION_RECORD_VERSION}`);
  if (!isNonEmptyString(value.artifactId)) out.push('artifactId must be a non-empty string');
  if (!isSha256Hex(value.artifactDigest)) out.push('artifactDigest must be 64 lowercase hex characters');
  if (value.baseArtifactId !== undefined && !isNonEmptyString(value.baseArtifactId)) out.push('baseArtifactId must be a non-empty string');
  if (value.baseDigest !== undefined && !isSha256Hex(value.baseDigest)) out.push('baseDigest must be 64 lowercase hex characters');
  if (value.adapterArtifactId !== undefined && !isNonEmptyString(value.adapterArtifactId)) out.push('adapterArtifactId must be a non-empty string');
  if (value.adapterDigest !== undefined && !isSha256Hex(value.adapterDigest)) out.push('adapterDigest must be 64 lowercase hex characters');
  if (!isNonEmptyString(value.template)) out.push('template must be a non-empty string');
  if (typeof value.engine !== 'string' || !ENGINE_IDS.includes(value.engine as EngineId)) out.push('engine must be a known engine id');
  if (!isNonEmptyString(value.backend)) out.push('backend must be a non-empty string');
  if (!isNonEmptyString(value.engineVersion)) out.push('engineVersion must be a non-empty string');
  if (!isNonEmptyString(value.evaluatorVersion)) out.push('evaluatorVersion must be a non-empty string');
  if (typeof value.createdAt !== 'string' || Number.isNaN(Date.parse(value.createdAt))) out.push('createdAt must be an ISO-8601 timestamp');
  if (typeof value.decision !== 'string' || !EVALUATION_DECISIONS.includes(value.decision as EvaluationDecision)) out.push('decision must be a known evaluation decision');
  if (value.decisionLimits !== undefined) {
    if (!isRecord(value.decisionLimits)) {
      out.push('decisionLimits is not an object');
    } else {
      const limits = value.decisionLimits;
      for (const key of unknownKeys(limits, LIMITS_KEYS)) out.push(`unknown decisionLimits key ${key}`);
      if (limits.minRows !== undefined && !isNonNegativeInt(limits.minRows)) out.push('decisionLimits.minRows must be a non-negative integer');
      if (limits.minRougeLMargin !== undefined && !isUnitInterval(limits.minRougeLMargin)) out.push('decisionLimits.minRougeLMargin must be between 0 and 1');
      if (limits.pairedRows !== undefined && !isNonNegativeInt(limits.pairedRows)) out.push('decisionLimits.pairedRows must be a non-negative integer');
    }
  }
  if (value.generation !== undefined) {
    if (!isRecord(value.generation)) {
      out.push('generation is not an object');
    } else {
      for (const key of unknownKeys(value.generation, GENERATION_KEYS)) out.push(`unknown generation key ${key}`);
      if (!isNonNegativeNumber(value.generation.temperature)) out.push('generation.temperature must be a non-negative number');
      if (!isNonNegativeInt(value.generation.maxTokens) || (value.generation.maxTokens as number) === 0) out.push('generation.maxTokens must be a positive integer');
    }
  }

  if (!isRecord(value.dataset)) {
    out.push('dataset is not an object');
  } else {
    const ds = value.dataset;
    for (const key of unknownKeys(ds, DATASET_KEYS)) out.push(`unknown dataset key ${key}`);
    if (!isNonEmptyString(ds.id)) out.push('dataset.id must be a non-empty string');
    if (!isSha256Hex(ds.digest)) out.push('dataset.digest must be 64 lowercase hex characters');
    if (ds.split !== 'eval') out.push('dataset.split must be eval');
    if (!isNonEmptyString(ds.seed)) out.push('dataset.seed must be a non-empty string');
    if (!isNonNegativeNumber(ds.evalRatio) || (ds.evalRatio as number) >= 1) out.push('dataset.evalRatio must be in [0, 1)');
    if (!isNonNegativeInt(ds.rows)) out.push('dataset.rows must be a non-negative integer');
  }

  if (!isRecord(value.hardware)) {
    out.push('hardware is not an object');
  } else {
    for (const key of unknownKeys(value.hardware, HARDWARE_KEYS)) out.push(`unknown hardware key ${key}`);
    if (!isNonEmptyString(value.hardware.backend)) out.push('hardware.backend must be a non-empty string');
    if (value.hardware.deviceMemoryBytes !== undefined && !isNonNegativeInt(value.hardware.deviceMemoryBytes)) {
      out.push('hardware.deviceMemoryBytes must be a non-negative integer');
    }
    if (value.hardware.gpu !== undefined && !isNonEmptyString(value.hardware.gpu)) out.push('hardware.gpu must be a non-empty string');
  }

  const arms = isRecord(value.arms) ? value.arms : undefined;
  if (!arms) {
    out.push('arms is not an object');
  } else {
    if (arms.candidate === undefined) out.push('arms.candidate is required');
    for (const id of EVALUATION_ARM_IDS) {
      if (arms[id] !== undefined) armProblems(id, arms[id], out);
    }
    for (const name of Object.keys(arms)) {
      if (!EVALUATION_ARM_IDS.includes(name as EvaluationArmId)) out.push(`unknown arm ${name}`);
    }
  }

  if (!isRecord(value.counts)) {
    out.push('counts is not an object');
  } else {
    const counts = value.counts;
    for (const key of unknownKeys(counts, COUNTS_KEYS)) out.push(`unknown counts key ${key}`);
    for (const key of ['functionalPasses', 'lostPasses', 'failures'] as const) {
      if (!isNonNegativeInt(counts[key])) out.push(`counts.${key} must be a non-negative integer`);
    }
    const candidate = arms?.candidate;
    // The counts are the candidate arm's own account: passes match it, a failure is a row it did
    // not answer, and a lost pass needs a base to have been lost from.
    if (isRecord(candidate) && isNonNegativeInt(candidate.rows) && isNonNegativeInt(candidate.passes)) {
      if (counts.functionalPasses !== candidate.passes) out.push('counts.functionalPasses must equal the candidate arm passes');
      if (isNonNegativeInt(counts.failures) && isRecord(value.dataset) && isNonNegativeInt(value.dataset.rows)
        && (counts.failures as number) + (candidate.rows as number) !== (value.dataset.rows as number)) {
        out.push('counts.failures plus the candidate rows must equal the dataset rows');
      }
    }
    const base = arms?.base;
    if (isNonNegativeInt(counts.lostPasses)) {
      if (isRecord(base) && isNonNegativeInt(base.passes)) {
        if ((counts.lostPasses as number) > (base.passes as number)) out.push('counts.lostPasses exceeds the base arm passes');
      } else if ((counts.lostPasses as number) !== 0) {
        out.push('counts.lostPasses without a base arm must be 0');
      }
    }
  }

  // The decision is derived, never trusted: on an otherwise well-formed record it must equal what
  // the arms recompute to under the server's floor and margin (`recomputeEvaluationDecision`).
  if (out.length === 0) {
    const recomputed = recomputeEvaluationDecision(value as unknown as Pick<EvaluationRecord, 'arms' | 'counts'>);
    if (value.decision !== recomputed) {
      out.push(`decision ${value.decision} contradicts the per-arm metrics (recomputed ${recomputed})`);
    }
  }
  return out;
}

/** Whether `value` is a well-formed `EvaluationRecord` (the problems list, as a guard). */
export function isEvaluationRecord(value: unknown): value is EvaluationRecord {
  return evaluationRecordProblems(value).length === 0;
}
