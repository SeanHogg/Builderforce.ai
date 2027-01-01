/**
 * Which GGUF families the shipped local engine (`bfi`) can load, and the ONE check over them.
 *
 * `readGgufArchitecture` (`gguf.ts`) reads a file's family at upload and it is stored on the
 * artifact. Every place that would run the artifact on `bfi` (the local catalog's fit, the
 * editor's routing, the API's routing rows and its `tenant_model:` resolution) asks here first,
 * so a family the engine cannot load is refused before a download. Uploading, storing and
 * evaluating a file of any family never asks.
 *
 * Pure, constant time per call: one lookup in a list of a few names.
 */
import { artifactFormat, isArtifactFormat } from './formats.js';

/**
 * CPU families of the shipped engine: five verified with real GGUFs on bfi 2026.12.26 (release
 * probe 52047687293), and from 2026.12.32 the mixture-of-experts `qwen3moe` and `glm4moe`.
 * Mamba-1 GGUFs use the streamed CPU loader and keep fixed recurrent state.
 * The API and preflight listings use this set because CPU is always available in the
 * shipped engine. An installed engine supplies its own list for each supported backend.
 * A supported family can still have individual files the loader refuses, or that a device has no memory for.
 */
export const LOADABLE_GGUF_ARCHITECTURES: readonly string[] = ['qwen3', 'qwen35', 'llama', 'phi3', 'gemma3', 'mamba', 'qwen3moe', 'glm4moe'];

/** Engines predating per-backend lists were only verified with Qwen3. */
export const LEGACY_GGUF_ARCHITECTURES: readonly string[] = ['qwen3'];

/**
 * The mixture-of-experts families of `bfi`. The native engine can read their experts from disk, so a model of one can
 * run without all of it in memory. This says nothing about whether an engine loads the family: that is the list above.
 */
export const EXPERT_GGUF_ARCHITECTURES: readonly string[] = ['qwen3moe', 'glm4moe'];

/** The typed reason a model is refused for its family: the code a picker, a route and the API share. */
export const MODEL_ARCHITECTURE_UNSUPPORTED = 'architecture_unsupported';

/**
 * Whether the engine can load `architecture`, compared EXACTLY as the engine compares it (a file
 * that says `Qwen3` does not load). An unknown one (null, undefined, blank) is NOT refused: older
 * artifacts record none. `loadable` is the engine's own list when a host has one.
 */
export function isLoadableArchitecture(
  architecture: string | null | undefined,
  loadable: readonly string[] = LOADABLE_GGUF_ARCHITECTURES,
): boolean {
  return !architecture?.trim() || loadable.includes(architecture);
}

/** What the local engine would load: the artifact's format, and the family of its GGUF (an adapter's BASE's). */
export interface EngineArtifact {
  format: string;
  architecture?: string | null;
}

/**
 * {@link MODEL_ARCHITECTURE_UNSUPPORTED} when the artifact runs on `bfi` (the format registry's
 * `runsOn`: gguf and LoRA adapters) and its family is not loadable, or it is an adapter over a family
 * with experts or Mamba-1 (the engine has no adapter support for either), else undefined. Formats of
 * other engines (onnx, evermind) are never refused here.
 */
export function localEngineRefusal(
  artifact: EngineArtifact,
  loadable?: readonly string[],
): typeof MODEL_ARCHITECTURE_UNSUPPORTED | undefined {
  if (!isArtifactFormat(artifact.format) || !artifactFormat(artifact.format).runsOn.includes('bfi')) return undefined;
  const { architecture } = artifact;
  if (artifact.format === 'lora-adapter' && (architecture === 'mamba' || EXPERT_GGUF_ARCHITECTURES.includes(architecture ?? ''))) {
    return MODEL_ARCHITECTURE_UNSUPPORTED;
  }
  return isLoadableArchitecture(architecture, loadable) ? undefined : MODEL_ARCHITECTURE_UNSUPPORTED;
}
