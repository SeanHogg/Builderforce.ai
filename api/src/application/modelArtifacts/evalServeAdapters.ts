/**
 * Which engine scores an artifact, by format — DATA derived from the `ARTIFACT_FORMATS`
 * registry, never a branch (docs/specs/own-model.md §4, Eval + Serve). The cloud scores what
 * an in-Worker engine can load (Evermind on `evermind-cloud`); every other format is scored by
 * a client — the VSIX/web `bfi`, `onnx-web`, or a notebook — which posts its `EvalSummary`.
 */
import { SERVER_EVAL_ENGINES, artifactFormat, reachableEngines, type ArtifactFormat, type EngineId } from '@builderforce/model-artifact';
import type { ArtifactRecord } from './artifactRepository';

/** The engines the Worker can run in-process: the package's one list. */
const CLOUD_EVAL_ENGINES = SERVER_EVAL_ENGINES;

/** One loaded artifact, ready to answer held-out prompts. */
export interface LoadedEvalModel {
  generate(prompt: string): Promise<{ text: string; completionTokens: number }>;
  /** Held-out perplexity of `corpus` when the engine exposes token losses; else absent. */
  perplexity?(corpus: string): Promise<number | null>;
}

/** An in-Worker engine. `load` THROWS when the artifact cannot be loaded — eval then refuses. */
export interface CloudEvalEngine {
  load(artifact: ArtifactRecord): Promise<LoadedEvalModel>;
}

/** The cloud engine that loads `format` as it is, or null when only a client can score it. */
export function cloudEvalEngineFor(format: ArtifactFormat): EngineId | null {
  return artifactFormat(format).runsOn.find((engine) => CLOUD_EVAL_ENGINES.includes(engine)) ?? null;
}

/**
 * Every engine that can score `format`: the serving engines it reaches (directly, or after its
 * one conversion/merge step) first, then the registry's eval-only engines (`evalOn`: the
 * notebook PyTorch for weights scored before their serving export).
 */
function evalEnginesFor(format: ArtifactFormat): EngineId[] {
  return [...new Set<EngineId>([...reachableEngines(format), ...artifactFormat(format).evalOn])];
}

/** The engines a client may score `format` on. */
export function clientEvalEnginesFor(format: ArtifactFormat): EngineId[] {
  return evalEnginesFor(format).filter((engine) => !CLOUD_EVAL_ENGINES.includes(engine));
}

/** An eval posted for `format` must name an engine that can actually run or evaluate it. */
export function engineAllowedFor(format: ArtifactFormat, engine: string): engine is EngineId {
  return evalEnginesFor(format).includes(engine as EngineId);
}
