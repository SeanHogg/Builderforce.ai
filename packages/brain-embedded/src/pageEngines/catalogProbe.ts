/**
 * A catalog-backed engine's probe: the `LOCAL_MODEL_CATALOG` rows for its runtime that
 * this device can run AND that are already downloaded, reported exactly like an HTTP
 * runtime's `/v1/models`. Shared by the WebLLM and `bfi` engines, so "what does a page
 * engine serve" is answered one way. `isReady` must only LOOK in a cache — never fetch.
 * `contextOf` lets an engine report the window it will SERVE when that is smaller than
 * the trained one (`bfi` sizes its KV cache to the device — and to the backend the fit
 * chose, WebGPU or its CPU); hand-off packs to it.
 */

import {
  formatLocalModelRef,
  localCatalogFor,
  localModelFit,
  type LocalBackend,
  type LocalCatalogModel,
  type LocalDeviceSupport,
  type LocalRuntimeId,
  type LocalRuntimeProbe,
} from '@seanhogg/builderforce-local-inference';
import { reportPageEngineFailure } from './engineFailure';

export async function catalogProbe(
  runtime: LocalRuntimeId,
  baseUrl: string,
  support: LocalDeviceSupport,
  isReady: (row: LocalCatalogModel) => Promise<boolean>,
  contextOf: (row: LocalCatalogModel, backend: LocalBackend) => number = (row) => row.contextTokens,
  /** Rows beyond the static catalog this engine also serves (the tenant's own models). */
  extraRows: readonly LocalCatalogModel[] = [],
): Promise<LocalRuntimeProbe | null> {
  // The fit decides — WebGPU, or (for a row that declares one) the engine's CPU backend.
  const rowsOfRuntime = [...localCatalogFor(runtime), ...extraRows.filter((row) => row.runtime === runtime)];
  const fitting = rowsOfRuntime.flatMap((row) => {
    const fit = localModelFit(row, support);
    return fit.fits ? [{ row, backend: fit.backend }] : [];
  });
  // One row whose cache lookup fails is not offered — and the reason is reported — while
  // the rest still are.
  const ready = await Promise.all(
    fitting.map(({ row }) =>
      isReady(row).catch((e: unknown) => {
        reportPageEngineFailure(runtime, 'cache_lookup', e);
        return false;
      }),
    ),
  );
  const rows = fitting.filter((_, i) => ready[i]);
  if (rows.length === 0) return null;
  return {
    provider: runtime,
    endpoint: { baseUrl },
    reachable: true,
    models: rows.map(({ row, backend }) => ({
      ref: formatLocalModelRef(runtime, row.model),
      provider: runtime,
      model: row.model,
      label: row.label,
      tools: row.tools,
      contextTokens: contextOf(row, backend),
    })),
  };
}
