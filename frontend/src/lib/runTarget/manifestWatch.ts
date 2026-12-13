/**
 * The run's manifest file, watched through the runtime's filesystem (`runtime.fs.watch`, the same watch the preview checkpoint
 * uses; nothing polls). A change to it is re-read and handed on as the manifest the workforce launch reads: the environment's
 * resolved manifest, so a live edit (the budget) reaches the running workforce (`followManifestBudget`).
 */
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';

export interface ManifestWatchFs {
  watch(listener: (change: { path: string; type: string; /** A rename's old path. */ from?: string }) => void): () => void;
  /** `undefined` when the file is not there (the virtual filesystem's own read). */
  readText(path: string): Promise<string | undefined> | string | undefined;
}

/** The environment's own manifest out of a parsed file (the shape `resolveEnvironment` gives). */
export type ResolveManifest = (text: string) => Promise<unknown | undefined> | unknown | undefined;

/**
 * Who hears a re-read manifest. A plain function hears every result in the order the reads finish; a sink (the workforce's
 * `ManifestFollower`) begins each read first, so a read that finishes AFTER a newer one began is dropped, not applied.
 */
export type ManifestListener = ((manifest: unknown) => void) | { read(): (manifest: unknown) => void };

/**
 * A change that puts (new) manifest content at a path: a save, a create, or a rename onto it. A removal is nothing to read. For a
 * rename the path judged is the RESULTING one (`change.path`): a rename of the manifest AWAY (its `from`) leaves nothing to read.
 */
const WRITES = new Set(['write', 'create', 'rename']);

const bare = (path: string) => path.replace(/^\/+/, '');

/**
 * Hear every saved change of the manifest. A file that cannot be read or parsed is reported through `onError` and skipped (the
 * workforce keeps the budget it has). Returns the unsubscribe.
 */
export function watchManifest(
  fs: ManifestWatchFs,
  resolve: ResolveManifest,
  listener: ManifestListener,
  onError: (error: unknown) => void,
): () => void {
  const watched = new Set(MANIFEST_READ_PATHS.map(bare));
  return fs.watch((change) => {
    if (!WRITES.has(change.type) || !watched.has(bare(change.path))) return;
    // The read is numbered when it BEGINS (before its awaits), which is what makes "latest write wins" decidable.
    const deliver = typeof listener === 'function' ? listener : listener.read();
    void (async () => {
      try {
        const text = await fs.readText(change.path);
        if (text === undefined) throw new Error(`The manifest at "${change.path}" could not be read.`);
        const manifest = await resolve(text);
        if (manifest !== undefined) deliver(manifest);
      } catch (error) {
        onError(error);
      }
    })();
  });
}
