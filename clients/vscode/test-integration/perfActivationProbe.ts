import { startHostLag } from '../src/knowledge/review/reviewHostLag';
import { startHeapPeakSampler } from '../src/diagnostics/heapPeakSampler';
import { createStepLagMeter } from './perfStepLag';

export const ACTIVATE_STEP = 'activate';
export const HEAP_SAMPLE_MS = 250;

interface ProductEntry {
  activate(context: unknown): unknown;
  deactivate?(): unknown;
}

/** The disposable perf installation calls this wrapper regardless of who activated the
 * product. The recorded interval starts BEFORE require(productMain) and ends after every
 * registration has finished. The scenario keeps these same whole-run monitors through idle. */
export function instrumentActivation(load: () => ProductEntry) {
  const stepLag = createStepLagMeter();
  let product: ProductEntry | undefined;
  let evidence: { lag: ReturnType<typeof startHostLag>; heap: ReturnType<typeof startHeapPeakSampler>; stepLag: typeof stepLag; activationMs: number } | undefined;
  return {
    async activate(context: unknown) {
      const lag = startHostLag();
      const heap = startHeapPeakSampler(HEAP_SAMPLE_MS);
      try {
        return await stepLag.measure(ACTIVATE_STEP, async () => {
          const start = performance.now();
          product = load();
          const api = await product.activate(context);
          evidence = { lag, heap, stepLag, activationMs: performance.now() - start };
          return api;
        });
      } catch (error) {
        heap.stop();
        lag.stop();
        stepLag.dispose();
        throw error;
      }
    },
    deactivate: () => product?.deactivate?.(),
    measurements() {
      if (!evidence) throw new Error('The installed product did not finish measured activation');
      return evidence;
    },
  };
}
