/**
 * THE local model store — the ONE API the picker drives for every on-device model a page
 * engine can run, whichever engine and whichever cache holds it.
 *
 * Each catalog row's `source` picks the backend: an `hf-file` model streams into our own
 * store (`createHfModelStore`); a `webllm` model goes through the engine library's own
 * cache APIs (an {@link EngineModelCache} the host that carries the library supplies). The
 * picker never sees the difference: it lists rows with a state (`absent`, `downloading`,
 * `ready`, `unsupported`), starts and cancels downloads, removes models and subscribes to
 * changes. A finished download or a removal invalidates the engines' memoized probes, so
 * the very next turn can be served by the new model.
 *
 * Downloads start only here (PRD 34 §3.4) — a chat turn never downloads.
 */

import { LOCAL_MODEL_CATALOG, type LocalCatalogModel } from '../catalog.js';
import { localModelFit, type LocalDeviceSupport } from '../fit.js';
import type { LocalRuntimeId } from '../runtimes.js';
import type { LocalModelRow, LocalModelStore, LocalModelStoreOptions } from './localModelStoreTypes.js';

export type {
  BuiltInModelEntry,
  BuiltInModelsPort,
  EngineModelCache,
  LocalModelRow,
  LocalModelState,
  LocalModelStore,
  LocalModelStoreOptions,
} from './localModelStoreTypes.js';

/** How often a `downloading` built-in row (a download another tab or an earlier page load
 *  started, so no progress events reach us) is re-probed while someone is listening. */
const BUILT_IN_POLL_MS = 3000;

/** One backend's view of a model, by the row's source. */
interface Backend {
  ready(row: LocalCatalogModel): Promise<boolean>;
  download(row: LocalCatalogModel, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
  remove(row: LocalCatalogModel): Promise<void>;
}

function backendFor(row: LocalCatalogModel, options: LocalModelStoreOptions): Backend | undefined {
  const { hf, webllm, builtIn } = options;
  if (row.source.kind === 'browser') {
    // The browser owns the model's bytes: it is downloaded here, never removed here.
    return builtIn
      ? { ready: async () => (await builtIn.entry())?.state === 'ready', download: (_r, onProgress, signal) => builtIn.download(onProgress, signal), remove: async () => undefined }
      : undefined;
  }
  if (row.source.kind === 'hf-file') {
    return hf
      ? {
          ready: async (r) => (await hf.status(r.ref)) === 'ready',
          download: (r, onProgress, signal) => hf.download(r.ref, onProgress, signal),
          remove: (r) => hf.remove(r.ref),
        }
      : undefined;
  }
  if (row.source.kind !== 'webllm') return undefined;
  const { modelId } = row.source;
  return webllm
    ? {
        ready: () => webllm.has(modelId),
        download: (_r, onProgress, signal) => webllm.download(modelId, onProgress, signal),
        remove: () => webllm.remove(modelId),
      }
    : undefined;
}

export function createLocalModelStore(options: LocalModelStoreOptions): LocalModelStore {
  const catalog = options.catalog ?? LOCAL_MODEL_CATALOG;
  const listeners = new Set<() => void>();
  const inFlight = new Map<string, { progress: number; done: Promise<void> }>();
  const emit = (): void => {
    for (const listener of listeners) listener();
  };
  const changed = (): void => {
    for (const engine of options.engines ?? []) engine.invalidate();
    emit();
  };
  /** The built-in row last listed — `download` runs synchronously inside the click's user
   *  activation, so it must not wait on a probe to find its row. */
  let builtInRow: LocalCatalogModel | undefined;
  let builtInPoll: ReturnType<typeof setTimeout> | undefined;
  const rowOf = (ref: string): LocalCatalogModel => {
    const row = catalog.find((m) => m.ref === ref) ?? (builtInRow?.ref === ref ? builtInRow : undefined);
    if (!row) throw new Error(`unknown_model: ${ref}`);
    return row;
  };

  async function describe(row: LocalCatalogModel, supports: Map<LocalRuntimeId, LocalDeviceSupport | null>) {
    const pending = inFlight.get(row.ref);
    if (pending) return { ...row, state: 'downloading' as const, progress: pending.progress };
    const backend = backendFor(row, options);
    const support = supports.get(row.runtime);
    if (!backend || !support) return { ...row, state: 'unsupported' as const, reason: 'engine_unavailable' as const };
    // Fit first, as the engines' probes do: a model this device cannot run is never
    // offered, even when its bytes are cached (`remove` still clears them).
    const fit = localModelFit(row, support);
    const ready = await backend.ready(row).catch((e: unknown) => {
      options.onFailure?.(row.runtime, 'cache_lookup', e);
      return false;
    });
    if (!fit.fits) return { ...row, state: 'unsupported' as const, reason: fit.reason, ...(ready ? { downloaded: true } : {}) };
    const { backend: placed, readsFromDisk } = fit;
    return { ...row, state: ready ? ('ready' as const) : ('absent' as const), backend: placed, ...(readsFromDisk ? { readsFromDisk } : {}) };
  }

  /** The built-in model's row in the probe's state: `ready` = installed, `downloadable` =
   *  Download offered, `downloading` = in flight (no progress known after a reload). */
  async function describeBuiltIn(): Promise<LocalModelRow[]> {
    const entry = await options.builtIn?.entry().catch((e: unknown) => {
      options.onFailure?.('browser', 'cache_lookup', e);
      return null;
    });
    builtInRow = entry?.row;
    if (!entry) return [];
    const pending = inFlight.get(entry.row.ref);
    if (pending) return [{ ...entry.row, state: 'downloading', progress: pending.progress }];
    if (entry.state === 'downloading' && !builtInPoll && listeners.size > 0) {
      // Someone else is downloading it: no events reach us, so look again shortly.
      builtInPoll = setTimeout(() => {
        builtInPoll = undefined;
        changed();
      }, BUILT_IN_POLL_MS);
    }
    return [{ ...entry.row, state: entry.state === 'ready' ? 'ready' : entry.state === 'downloading' ? 'downloading' : 'absent' }];
  }

  return {
    async listLocalModels() {
      const runtimes = [...new Set(catalog.map((m) => m.runtime))];
      const answers = await Promise.all(
        runtimes.map(async (runtime) => {
          const probe = options.support[runtime];
          return [runtime, probe ? await probe() : null] as const;
        }),
      );
      const supports = new Map<LocalRuntimeId, LocalDeviceSupport | null>(answers);
      const [rows, builtIn] = await Promise.all([
        Promise.all(catalog.map((row) => describe(row, supports))),
        describeBuiltIn(),
      ]);
      return [...rows, ...builtIn];
    },

    download(ref, onProgress, signal) {
      const existing = inFlight.get(ref);
      if (existing) return existing.done;
      const row = rowOf(ref);
      const backend = backendFor(row, options);
      if (!backend) return Promise.reject(new Error(`engine_unavailable: ${row.runtime}`));
      const entry = { progress: 0, done: Promise.resolve() };
      entry.done = backend
        .download(
          row,
          (fraction) => {
            entry.progress = fraction;
            onProgress?.(fraction);
            emit();
          },
          signal,
        )
        .finally(() => {
          inFlight.delete(ref);
          changed();
        });
      inFlight.set(ref, entry);
      emit();
      return entry.done;
    },

    async remove(ref) {
      const row = rowOf(ref);
      await backendFor(row, options)?.remove(row);
      changed();
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
