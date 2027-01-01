/**
 * THE MODELS ON THE STAGE, each file read and built once however many pieces show it. A piece holds a model while it is mounted; once
 * nobody holds it for a moment, its geometry and textures are freed. No React and no three of its own: the engine is loaded with the
 * first model that is asked for.
 */

import type { RoomFurnitureModel } from '@builderforce/creation-canvas-contract';
import type { ImportedModel } from '../models/index';

/**
 * The host's way to a model file's bytes: authenticated on the web, through the host process in an editor. It reads the answer with
 * `modelFileBytes` (`@builderforce/stage3d/models/mesh`), which ends a download that is over the limit or no longer wanted (`signal`).
 */
export type ReadModelFile = (url: string, signal?: AbortSignal) => Promise<ArrayBuffer>;

/** How long a model nobody shows is kept, so dragging, undoing or switching a tab does not read it again. */
const LINGER_MS = 5_000;

interface Entry {
  model: Promise<ImportedModel>;
  /** Ends the download or the reading, if it still goes on. */
  stop: () => void;
  holders: number;
  freeing: ReturnType<typeof setTimeout> | null;
}

/** By the reader first: another account's reader may not be handed this one's files. */
const byReader = new WeakMap<ReadModelFile, Map<string, Entry>>();

async function load(readFile: ReadModelFile, { url, format }: RoomFurnitureModel, signal: AbortSignal): Promise<ImportedModel> {
  const [{ importModel }, data] = await Promise.all([import('../models/index'), readFile(url, signal)]);
  return importModel({ data, format }, { signal, asPiece: true });
}

function newEntry(readFile: ReadModelFile, model: RoomFurnitureModel): Entry {
  const stopping = new AbortController();
  return { model: load(readFile, model, stopping.signal), stop: () => stopping.abort(), holders: 0, freeing: null };
}

/** Hold a model. `release` must be called once, whether it loaded or not. */
export function holdModel(readFile: ReadModelFile, model: RoomFurnitureModel): { model: Promise<ImportedModel>; release: () => void } {
  const entries = byReader.get(readFile) ?? new Map<string, Entry>();
  byReader.set(readFile, entries);
  const key = `${model.format}|${model.url}`;
  const entry = entries.get(key) ?? newEntry(readFile, model);
  entries.set(key, entry);
  entry.holders += 1;
  if (entry.freeing !== null) clearTimeout(entry.freeing);
  entry.freeing = null;

  const free = (): void => {
    entries.delete(key);
    // A model that never loaded has nothing to free, and its holders were told why.
    entry.model.then((loaded) => loaded.dispose(), () => undefined);
    entry.stop();
  };
  return {
    model: entry.model,
    release: () => {
      entry.holders -= 1;
      if (entry.holders === 0) entry.freeing = setTimeout(free, LINGER_MS);
    },
  };
}
