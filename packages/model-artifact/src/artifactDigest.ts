/**
 * ONE digest per artifact (`EvalSummary.artifactDigest`, docs/specs/own-model.md §2): sha256 of
 * the manifest's file list — each `path`, `sha256` and `bytes`, sorted by path — so an eval is
 * tied to the exact bytes it scored, and a client posting an eval must name the same digest the
 * server computes. A backfilled manifest has no per-file digests; its digest still pins the
 * file list it was registered with.
 *
 * Lives beside `digest.ts` so every surface (api, clients) computes it the same way. Pure: the
 * sha256 primitive is injected, as in `digest.ts`.
 */
import { bytesToHex, type Sha256 } from './digest.js';
import type { ArtifactManifest } from './manifest.js';

/** The canonical text the artifact digest is taken over: one `path\tsha256\tbytes` line per file, sorted. */
export function artifactDigestInput(manifest: Pick<ArtifactManifest, 'files'>): string {
  return [...manifest.files]
    .map((f) => `${f.path}\t${f.sha256 ?? ''}\t${f.bytes ?? 0}`)
    .sort()
    .join('\n');
}

/** The artifact digest (lowercase hex sha256 of {@link artifactDigestInput}). */
export async function artifactDigest(manifest: Pick<ArtifactManifest, 'files'>, sha256: Sha256): Promise<string> {
  return bytesToHex(await sha256(new TextEncoder().encode(artifactDigestInput(manifest))));
}
