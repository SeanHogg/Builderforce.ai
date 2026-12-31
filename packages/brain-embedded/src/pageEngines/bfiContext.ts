/**
 * The window `bfi` will serve before anything is loaded — split out of `bfiEngine.ts`.
 * `BfiEngine.contextFor` over the row's KV shape is the engine's own formula, never a copy.
 */
import type { LocalBackend, LocalCatalogModel, LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import type { BfiEngineStatic } from './bfiEngine';
import { kvDtypeOf } from './bfiKvPlan';

/** `bfi`'s context floor — a load never goes below it — so a row with no KV shape, and no
 *  window the engine read from its file, is predicted at the honest minimum, never at its trained window. */
const BFI_CONTEXT_FLOOR = 2_048;

/** The window `bfi` will serve for `row` on this device and backend, before anything
 *  is loaded. */
export function predictedContext(
  engine: BfiEngineStatic,
  row: LocalCatalogModel,
  support: LocalDeviceSupport,
  backend: LocalBackend,
): number {
  const cpuBudget = support.backends?.cpu?.kvBudgetBytes;
  // What the load will ask for (`planBfiLoad`); f32 is the engine's own rule for the CPU.
  const kvDtype = kvDtypeOf(row, backend, support);
  // A tenant's row has no shape; of a downloaded model with experts the engine read the window from the file.
  const read = backend === 'cpu' ? support.backends?.cpu?.expertSizes?.[row.ref]?.contextTokens : undefined;
  const planned = !row.kv
    ? (read ?? 0)
    : backend === 'cpu'
      ? engine.contextFor({
          ...row.kv,
          trainedContext: row.contextTokens,
          backend: 'cpu',
          ...(kvDtype === 'q8_0' ? { kvDtype } : {}),
          ...(cpuBudget ? { kvBudgetBytes: cpuBudget } : {}),
        })
      : engine.contextFor({
          ...row.kv,
          trainedContext: row.contextTokens,
          f16: support.f16,
          maxStorageBufferBindingSizeBytes: support.maxStorageBufferBindingSizeBytes ?? support.maxBufferBytes,
        });
  return planned > 0 ? planned : Math.min(BFI_CONTEXT_FLOOR, row.contextTokens);
}
