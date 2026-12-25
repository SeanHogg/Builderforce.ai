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
 * The families (`general.architecture`) the shipped engine loads: the ONE list, read by the API
 * (which cannot ask an engine), by a listing made before an engine runs, and for an installed
 * engine whose `support()` does not list its own (`backends.<name>.architectures`).
 *
 * A family is added here only when the VENDORED engine builds (`packages/bfi-node`,
 * `packages/bfi-web`) load a real file of it; the engine registering the name is not enough.
 * `qwen35` is registered, but real files of it were tested to fail with a missing tensor on
 * release bfi-v2026.12.23. The bundled builds register the same families and are only ASSUMED
 * to fail on it too. Being listed does not promise that every file of the family loads: a load
 * error is still handled where the load happens.
 */
export const LOADABLE_GGUF_ARCHITECTURES: readonly string[] = ['qwen3'];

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
 * `runsOn`: gguf and LoRA adapters) and its family is not loadable, else undefined. Formats of
 * other engines (onnx, evermind) are never refused here.
 */
export function localEngineRefusal(
  artifact: EngineArtifact,
  loadable?: readonly string[],
): typeof MODEL_ARCHITECTURE_UNSUPPORTED | undefined {
  if (!isArtifactFormat(artifact.format) || !artifactFormat(artifact.format).runsOn.includes('bfi')) return undefined;
  return isLoadableArchitecture(artifact.architecture, loadable) ? undefined : MODEL_ARCHITECTURE_UNSUPPORTED;
}
