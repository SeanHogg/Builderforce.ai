/**
 * `detectManifest` — the app in a set of files, as the `builderforce.json` v1 manifest `/launch` would run:
 * `detectApp` then `emitManifest`, in the ONE place both hosts (the VS Code `/launch` and `/manifest init`, the
 * web's agent-team tool) read it from. Pure.
 */
import { detectApp } from './detectApp';
import { emitManifest } from './manifest/emitManifest';

export function detectManifest(files: Map<string, string>) {
  const detection = detectApp(files);
  const { manifest, text, notes } = emitManifest(detection.blueprint, {
    composeResources: detection.composeResources,
    // The /api ingress is written only on what the files show (a dev proxy, backend routes).
    ingressEvidence: detection.ingressEvidence,
  });
  return {
    manifest,
    text,
    /** Detection's own warnings, then `emitManifest`'s notes: never dropped silently. */
    notes: [...detection.metadata.warnings, ...notes],
    /** False when detection recognised nothing (the manifest is only its defaults: nothing runnable). */
    recognised: detection.metadata.confidence > 0,
  };
}
