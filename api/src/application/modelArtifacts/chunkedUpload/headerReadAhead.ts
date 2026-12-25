/**
 * Reads the next few files' kept headers while the format validator works through the current one:
 * the validator asks for ONE header at a time (`validateArtifactHeadersLazily`), and a 64-file
 * bundle otherwise pays 64 database round trips end to end.
 *
 * Memory budget: a kept header is at most ARTIFACT_HEADER_BYTES (1 MiB) and costs about 4.7 MiB of
 * heap while it is read (its base64 answer, as bytes, as text and as a parsed string, then the bytes).
 * {@link HEADERS_HELD} of them peak near 19 MiB, inside the 24 MiB a complete may take of the
 * isolate's 128 MB; 8 would take 37.
 */
import type { ArtifactHeaderReader } from '../validateArtifactFiles';

/** The most headers held or in flight at once. */
export const HEADERS_HELD = 4;

type Settled = { header: Uint8Array | null } | { error: unknown };

/**
 * `read` over `files`, reading ahead in their order. A failed read is thrown to whoever asks for
 * that file. Files are told apart by path (unique in an upload): the validator asks with copies.
 * A file already served is never read AHEAD again (a GGUF's primary is asked for first, wherever it
 * is listed); one asked for twice (a LoRA bundle's config) is read twice, not held in between.
 */
export function headerReadAhead<F extends { path: string }>(files: readonly F[], read: ArtifactHeaderReader<F>): ArtifactHeaderReader<F> {
  const held = new Map<string, Promise<Settled>>();
  const served = new Set<string>();
  const position = new Map(files.map((file, i) => [file.path, i]));
  const start = (file: F): Promise<Settled> => {
    // Settled to a value: a header nobody asks for (the set was already refused) is not an unhandled rejection.
    const reading = read(file).then((header): Settled => ({ header }), (error: unknown): Settled => ({ error }));
    held.set(file.path, reading);
    return reading;
  };
  return async (file) => {
    const wanted = held.get(file.path) ?? start(file);
    served.add(file.path);
    for (let i = (position.get(file.path) ?? -1) + 1; i < files.length && held.size < HEADERS_HELD; i++) {
      const next = files[i]!;
      if (!held.has(next.path) && !served.has(next.path)) void start(next);
    }
    const settled = await wanted;
    held.delete(file.path);
    if ('error' in settled) throw settled.error;
    return settled.header;
  };
}
