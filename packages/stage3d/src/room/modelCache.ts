/**
 * THE MODELS ON THE STAGE, each file read and built once however many pieces show it. A piece holds a model while it is mounted; once
 * nobody holds it for a moment, its geometry and textures are freed. No React and no three of its own: the engine is loaded with the
 * first model that is asked for.
 *
 * Their pictures together are held to one total. Who gets a part of it is settled in the order the models were asked for, which is the
 * order of the pieces, not the order the files arrive in: so a model with pictures waits until those of the ones before it are known,
 * but not longer than `ORDER_MS`: a download that hangs holds nobody up.
 * One that finds no room stands as a box, and is read again as soon as there is room for it.
 */

import type { RoomFurnitureModel } from '@builderforce/creation-canvas-contract';
import type { ImportedModel } from '../models/index';
import { withinModelLimit, MODEL_LIMITS } from '../models/modelLimits';

/**
 * The host's way to a model file's bytes: authenticated on the web, through the host process in an editor. It reads the answer with
 * `modelFileBytes` (`@builderforce/stage3d/models/mesh`), which ends a download that is over the limit or no longer wanted (`signal`).
 */
export type ReadModelFile = (url: string, signal?: AbortSignal) => Promise<ArrayBuffer>;

/** How long a model nobody shows is kept, so dragging, undoing or switching a tab does not read it again. */
const LINGER_MS = 5_000;
/** How long the models behind a file wait for it. When it comes later than that, it gets what room there is then. */
const ORDER_MS = 10_000;

/** Told of every further try to read a model there was no room for. */
type Retried = (model: Promise<ImportedModel>) => void;

interface Entry {
  model: Promise<ImportedModel>;
  /** One for each piece that shows it. */
  holders: Set<{ retried: Retried | undefined }>;
  /** `in`: its pictures have their part of the total. `waiting`: there was no room for them. */
  stage: 'reading' | 'in' | 'waiting' | 'failed';
  /** Pixels its pictures keep in memory; null until the file is read. */
  pixels: number | null;
  /** It took so long to read that nobody waits for it any more. */
  late: boolean;
  /** Ends its import's wait for room: with 0 when it is in, else with the total there would be. Null when it does not wait. */
  answer: ((total: number) => void) | null;
  freeing: ReturnType<typeof setTimeout> | null;
  /** Read the file again. */
  retry: () => void;
  /** Ends the download or the reading, if it still goes on, and frees what was loaded. */
  free: () => void;
}

/** By the reader first: another account's reader may not be handed this one's files. */
const byReader = new WeakMap<ReadModelFile, Map<string, Entry>>();
/** Every model that is loaded or loading, for any reader, in the order they were asked for: they share one graphics memory. */
const held = new Set<Entry>();

const pixelsOf = (entries: readonly Entry[]): number => entries.reduce((sum, { pixels }) => sum + (pixels ?? 0), 0);
const isShown = ({ holders }: Entry): boolean => holders.size > 0;

/**
 * Give an entry its part of the total (0), or answer with the total there would be. Models nobody shows any more make room for it: as
 * many as that takes, and only when it is enough. With no other pictures shown it is always let in, whatever it has.
 */
function letIn(entry: Entry, pixels: number): number {
  const others = [...held].filter((other) => other !== entry && other.stage === 'in');
  const shown = pixelsOf(others.filter(isShown));
  if (shown > 0 && shown + pixels > MODEL_LIMITS.roomPixels) return shown + pixels;
  let total = pixelsOf(others) + pixels;
  for (const idle of others.filter((other) => !isShown(other) && other.pixels)) {
    if (total <= MODEL_LIMITS.roomPixels) break;
    total -= idle.pixels ?? 0;
    idle.free();
  }
  entry.stage = 'in';
  return 0;
}

/** Let in who can be, in order. Whoever comes after a file that is still being read waits for it, but not for one that is late. */
function settle(): void {
  for (const entry of [...held]) {
    const { stage, pixels, answer } = entry;
    if (!isShown(entry) || stage === 'in' || stage === 'failed') continue;
    if (pixels === null) {
      if (entry.late) continue;
      return;
    }
    const total = letIn(entry, pixels);
    if (stage === 'waiting') {
      if (total > 0) continue;
      entry.retry();
      for (const { retried } of entry.holders) retried?.(entry.model);
    } else {
      if (total > 0) entry.stage = 'waiting';
      entry.answer = null;
      answer?.(total);
    }
  }
}

/** Wait until the pictures of a model have their part of the total. Throws the refusal when there is no room for them. */
async function admit(entry: Entry, pixels: number): Promise<void> {
  // It was let in before it was read again.
  if (entry.stage === 'in') return;
  entry.pixels = pixels;
  if (pixels === 0) {
    // It takes nothing from anyone, so it waits for nobody.
    entry.stage = 'in';
    settle();
    return;
  }
  const answered = new Promise<number>((resolve) => { entry.answer = resolve; });
  settle();
  withinModelLimit('roomPixels', await answered);
}

async function load(readFile: ReadModelFile, { url, format }: RoomFurnitureModel, signal: AbortSignal, take: (pixels: number) => Promise<void>): Promise<ImportedModel> {
  const [{ importModel }, data] = await Promise.all([import('../models/index'), readFile(url, signal)]);
  return importModel({ data, format }, { signal, asPiece: true, stored: true, admit: take });
}

function newEntry(readFile: ReadModelFile, model: RoomFurnitureModel, forget: () => void): Entry {
  const stopping = new AbortController();
  const read = (): Promise<ImportedModel> => {
    const tried = load(readFile, model, stopping.signal, (pixels) => admit(entry, pixels));
    tried.catch(() => {
      // Its holders are told why. One that only found no room keeps its place, and waits for it.
      if (entry.model !== tried || entry.stage === 'waiting') return;
      entry.stage = 'failed';
      entry.pixels = 0;
      settle();
    });
    return tried;
  };
  const waited = setTimeout(() => {
    if (entry.pixels !== null) return;
    entry.late = true;
    settle();
  }, ORDER_MS);
  const entry: Entry = {
    model: read(), holders: new Set(), stage: 'reading', pixels: null, late: false, answer: null, freeing: null,
    retry: () => { entry.model = read(); },
    free: () => {
      clearTimeout(waited);
      if (entry.freeing !== null) clearTimeout(entry.freeing);
      held.delete(entry);
      forget();
      // A model that never loaded has nothing to free, and its holders were told why.
      entry.model.then((loaded) => loaded.dispose(), () => undefined);
      stopping.abort();
      // An import that waits for room goes on, and finds that it is over.
      entry.answer?.(0);
    },
  };
  held.add(entry);
  return entry;
}

/**
 * Hold a model. `release` must be called once, whether it loaded or not. `model` is refused when there is no room for its pictures;
 * `retried` is then handed every further try.
 */
export function holdModel(readFile: ReadModelFile, model: RoomFurnitureModel, retried?: Retried): { model: Promise<ImportedModel>; release: () => void } {
  const entries = byReader.get(readFile) ?? new Map<string, Entry>();
  byReader.set(readFile, entries);
  const key = `${model.format}|${model.url}`;
  const entry = entries.get(key) ?? newEntry(readFile, model, () => { entries.delete(key); });
  entries.set(key, entry);
  const holder = { retried };
  entry.holders.add(holder);
  if (entry.freeing !== null) clearTimeout(entry.freeing);
  entry.freeing = null;
  // It was passed over while nobody showed it, or a piece that held the room is gone. Asked once all pieces of this render hold theirs.
  if (entry.answer || entry.stage === 'waiting') queueMicrotask(settle);
  return {
    model: entry.model,
    release: () => {
      entry.holders.delete(holder);
      if (isShown(entry)) return;
      // Not settled before: pieces that are taken down and put up again keep what they had.
      entry.freeing = setTimeout(() => {
        entry.free();
        settle();
      }, LINGER_MS);
    },
  };
}
