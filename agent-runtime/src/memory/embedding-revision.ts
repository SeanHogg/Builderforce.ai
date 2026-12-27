/**
 * Which embedding revision a memory sync works under, where this machine's own engine makes the vectors (OWN-G035). The
 * index's provider key (and with it every embedding-cache row) carries the revision the ENGINE states, so vectors of two
 * revisions never share a key. Three states do not start a rebuild:
 *
 *   - the revision is UNKNOWN (the native addon did not load): nothing can be embedded, and nothing is labelled by a guess;
 *   - the engine states another revision but cannot embed now (model not loaded, no usable backend);
 *   - the index holds a NEWER revision than the engine's (`newerRevisions`, the knowledge index's rule): another app on this
 *     store made them, and two apps replacing each other's vectors would embed everything at every change of app.
 *
 * In each the stored index stays under its own key for that sync, and no text is embedded ({@link SettledRevision.held}).
 * A hosted provider has no engine here: its key and label are what they were.
 */

import { acceptedRevisions, generalEmbedderLink, nativeEmbedderChain, newerRevisions } from "@builderforce/agent-tools/knowledge-index.js";

/** The local engine behind a provider. */
export interface EmbeddingEngine {
  /** A supplied file can change weights without changing path or recipe. */
  readonly fileStamp?: string;
  /** The embedding revision it states; undefined when it cannot be asked. */
  revision(): Promise<string | undefined>;
  /** Whether it can embed right now. */
  warm(): Promise<boolean>;
}

/** Labels what is written while the revision is unknown: no vector ever carries it, since none is made. */
export const UNKNOWN_REVISION = "unknown";

export interface SettledRevision {
  /** The revision this sync's vectors have; undefined for a provider without an engine here. */
  revision: string | undefined;
  providerKey: string;
  /** Embed nothing in this sync. */
  held: boolean;
}

type KeyFor = (revision: string | undefined) => string;

/**
 * Settles the revision and key of one sync. `storedKey` is the stored index's, given only when nothing but its revision
 * could ask for a rebuild: the index is then kept while the engine cannot make the vectors a rebuild needs.
 */
export async function settleEmbeddingRevision(
  engine: EmbeddingEngine | undefined,
  keyFor: KeyFor,
  storedKey: string | undefined,
  model?: string,
): Promise<SettledRevision> {
  if (!engine) {
    return { revision: undefined, providerKey: keyFor(undefined), held: false };
  }
  const stated = await engine.revision();
  const revision = stated ?? UNKNOWN_REVISION;
  const providerKey = keyFor(revision);
  const link = nativeEmbedderChain().find((item) => item.engine === "bfi" && item.model === model)
    ?? generalEmbedderLink();
  const other =
    storedKey === providerKey
      ? undefined
      : acceptedRevisions(link).find((accepted) => keyFor(accepted) === storedKey);
  if (
    storedKey &&
    other !== undefined &&
    (stated === undefined || newerRevisions(link, stated).includes(other) || !(await engine.warm()))
  ) {
    return { revision: other, providerKey: storedKey, held: true };
  }
  return { revision, providerKey, held: stated === undefined };
}

/**
 * Whether a query can be embedded now and compared with the vectors stored under `storedKey` (undefined: nothing stored yet).
 * It cannot while the model is not loaded, or its file is refused: the stored texts answer then.
 */
export async function queryComparable(
  engine: EmbeddingEngine | undefined,
  keyFor: KeyFor,
  storedKey: string | undefined,
): Promise<boolean> {
  if (!engine || !storedKey) {
    return true;
  }
  const revision = await engine.revision();
  return revision !== undefined && keyFor(revision) === storedKey && (await engine.warm());
}
