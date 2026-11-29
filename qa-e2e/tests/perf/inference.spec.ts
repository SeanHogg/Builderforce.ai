/**
 * On-device inference: the brain-embedded page engines (`bfi` on WebGPU and on CPU,
 * WebLLM, the browser's built-in Prompt API model) measured for time to first token,
 * decode and prefill throughput, peak JS heap, cold download vs warm load, and KV prefix
 * reuse. Targets (~1B Q4): time to first token < 5 s after load, decode >= 5 tok/s.
 * Drives: the harness page `/page/inference` (tests/perf/pages/inference.mjs), which builds
 * `createPageEngineSet` exactly as `frontend/src/lib/brain/localFirst.ts` does.
 *
 * An engine this browser/machine cannot reach is recorded `skipped: <reason>`, never failed.
 */
import { expect, openPerfPage, recordArea, test } from './lib/fixtures';
import { measureVariant } from './lib/inferenceMeasure';
import { INFERENCE_VARIANTS } from './lib/pageApi';
import { perfConfig } from './lib/config';
import type { SubjectResult } from './lib/result';

const startedAt = new Date().toISOString();
const subjects: SubjectResult[] = [];

test.describe.serial('inference', () => {
  for (const variant of INFERENCE_VARIANTS) {
    test(`measure ${variant}`, async ({ browser, harness, config }) => {
      const measuredSubjects = await measureVariant({ browser, harness, variant, config });
      subjects.push(...measuredSubjects);
      expect(measuredSubjects.length).toBeGreaterThan(0);
    });
  }

  test.afterAll(async ({ browser, harness }) => {
    const context = await browser.newContext();
    try {
      const { page } = await openPerfPage(context, harness, 'inference');
      await recordArea('inference', page, perfConfig(), subjects, startedAt);
    } finally {
      await context.close();
    }
  });
});
