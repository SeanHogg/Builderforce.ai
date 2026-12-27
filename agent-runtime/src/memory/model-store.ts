/**
 * Which database file a memory index of this machine's own embedder lives in: one per provider and model, named by the rule the
 * knowledge index names its files by (`defaultModelInfixes`). The first default keeps the configured name; a later one adds
 * its model to it. The general recipe has a separate generation starting at r4.
 *
 * WHY a whole file and not only the vectors: every runtime rebuilds the file it opens when the model in it is not its own, and
 * a rebuild REPLACES that file. So nothing a newer runtime keeps in an older one's file survives, whichever table it is in. All
 * of it is derived (the notes and the transcripts are the source), so a second copy loses nothing.
 *
 * The older file is only read: the new one starts as a copy of it, and answers by its texts until this model's vectors exist.
 */

import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { QWEN3_EMBEDDING } from "@seanhogg/builderforce-memory/knowledge";
import { acceptedRevisions, defaultModelInfixes, nativeEmbedderChain } from "@builderforce/agent-tools/knowledge-index.js";
import { openLocalSqlite } from "@builderforce/agent-tools/node-local-sqlite.js";
import { createSubsystemLogger } from "../logging/subsystem.js";
import type { EmbeddingProvider } from "./embeddings.js";

const log = createSubsystemLogger("memory");

/** An older runtime may be writing its file: the copy waits this long for it. */
const COPY_BUSY_TIMEOUT_MS = 2_000;

/** The files of the default models at `storePath`, oldest first; the last one is this build's. */
function modelStorePaths(storePath: string): string[] {
  const { dir, name, ext } = path.parse(storePath);
  return defaultModelInfixes(nativeEmbedderChain()).map((infix) => path.join(dir, `${name}${infix}${ext}`));
}

// The build chooses the database generation even when the addon is cold. The engine
// still chooses the fingerprint and cache key of every vector inside that database.
// A runtime predating r4 can replace its entire database during sync, so leave the
// original in place for it and seed a sibling for local general-recipe models.
const GENERAL_SUFFIX = ".r4";

function generalStore(file: string, ext: string): string {
  const general = nativeEmbedderChain().find((link) => link.id === "bonsai");
  if (!general || !acceptedRevisions(general).includes("r4")) return file;
  // Parse the configured extension once. A model hash can look like an extension.
  return file.slice(0, file.length - ext.length) + GENERAL_SUFFIX + ext;
}

/** Keep the original default file and give every other provider/model pair a stable sibling. */
export function modelStorePath(
  storePath: string,
  provider: Pick<EmbeddingProvider, "id" | "model"> | null,
): string {
  if (!provider) return storePath;
  const { dir, name, ext } = path.parse(storePath);
  if (provider.id === "local") {
    const declared = nativeEmbedderChain().filter((link) => link.engine === "bfi").reverse();
    const index = declared.findIndex((link) => link.model === provider.model);
    if (index >= 0) {
      const file = modelStorePaths(storePath)[index]!;
      return declared[index]!.id === "bonsai" ? generalStore(file, ext) : file;
    }
    if (provider.model === QWEN3_EMBEDDING.model) return path.join(dir, `${name}.${QWEN3_EMBEDDING.model}${ext}`);
  }
  // Custom model names may contain path separators or differ only by case.
  const key = createHash("sha256").update(JSON.stringify([provider.id, provider.model])).digest("hex");
  const file = path.join(dir, `${name}.${key}${ext}`);
  return provider.id === "local" ? generalStore(file, ext) : file;
}

/**
 * Makes the file at `own` from the newest file an earlier default model left, when there is none yet. A copy that cannot be
 * made is reported, and the index then starts empty.
 */
export function startFromEarlierStore(storePath: string, own: string): void {
  if (own === storePath || fs.existsSync(own)) {
    return;
  }
  const paths = modelStorePaths(storePath);
  const target = paths.indexOf(own);
  const ext = path.extname(storePath);
  const suffix = GENERAL_SUFFIX + ext;
  const earlier = own.endsWith(suffix)
    ? own.slice(0, -suffix.length) + ext
    : paths.slice(0, Math.max(0, target))
        .flatMap((file, i) => i === 0 ? [file, generalStore(file, ext)] : [file])
        .findLast((file) => fs.existsSync(file));
  if (!earlier || !fs.existsSync(earlier)) {
    return;
  }
  const part = `${own}.tmp-${randomUUID()}`;
  try {
    const source = openLocalSqlite(earlier, { readOnly: true, busyTimeoutMs: COPY_BUSY_TIMEOUT_MS }).db;
    try {
      // One consistent snapshot, whatever another runtime writes meanwhile.
      source.prepare("VACUUM INTO ?").run(part);
    } finally {
      source.close();
    }
    const copy = openLocalSqlite(part, { busyTimeoutMs: 0 }).db;
    try {
      // The other model's cached vectors: this one never looks them up.
      copy.exec("DELETE FROM embedding_cache");
    } finally {
      copy.close();
    }
    // Another runtime of this build may have made it meanwhile: its file stays.
    fs.linkSync(part, own);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST" && fs.existsSync(own)) {
      log.debug("memory index: using the database another runtime created");
      return;
    }
    log.warn(`memory index: could not start from ${earlier}, so it is built from the notes: ${String(err)}`);
  } finally {
    fs.rmSync(part, { force: true });
  }
}
