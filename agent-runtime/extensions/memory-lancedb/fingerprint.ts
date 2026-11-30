/**
 * The memory fingerprint of the LanceDB store: ONE policy (`@seanhogg/builderforce-memory/knowledge`),
 * recorded beside the table and checked when it is opened. The model is the chain link of the
 * configured hosted provider (`hostedEmbedderLink`) at the width the API answered, so a store
 * written by another model or width, or by a version that recorded none, is re-embedded, never
 * searched across two vector spaces.
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import {
  declaredEmbedderFingerprint,
  hostedEmbedderLink,
  isFingerprintCurrent,
} from "@seanhogg/builderforce-memory/knowledge";

/** The file beside the LanceDB table that records the fingerprint. */
export const FINGERPRINT_FILE = "embedding.fingerprint";

export function lancedbFingerprint(model: string, dimension: number): string {
  return declaredEmbedderFingerprint(hostedEmbedderLink("openai", model), dimension);
}

export async function readStoredFingerprint(dbPath: string): Promise<string | undefined> {
  try {
    return (await fs.readFile(path.join(dbPath, FINGERPRINT_FILE), "utf8")).trim() || undefined;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw err;
  }
}

export async function writeStoredFingerprint(dbPath: string, fingerprint: string): Promise<void> {
  await fs.mkdir(dbPath, { recursive: true });
  await fs.writeFile(path.join(dbPath, FINGERPRINT_FILE), `${fingerprint}\n`, "utf8");
}

/** Whether rows stored under `stored` must be re-embedded for `current`. Missing ⇒ stale. */
export function storeIsStale(stored: string | undefined, current: string): boolean {
  return !isFingerprintCurrent(stored, current);
}

/** The rows with their vectors recomputed from their text; everything else is kept. */
export async function reembedRows<T extends { text: string; vector: number[] }>(
  rows: readonly T[],
  embed: (text: string) => Promise<number[]>,
): Promise<T[]> {
  const out: T[] = [];
  for (const row of rows) {
    out.push({ ...row, vector: await embed(row.text) });
  }
  return out;
}
