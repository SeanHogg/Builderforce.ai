/**
 * WebContainers: cold start-up to a ready preview, and Next.js first-page time with the
 * warm spare process worker on and off (`node: { warmWorker }`).
 * Drives: the harness page `/page/webcontainer` (tests/perf/pages/webcontainer.mjs), which
 * boots `startPreviewRuntime` against the preview relay (BF_PERF_RELAY_URL), as the app's
 * `frontend/src/lib/browserRuntime/previewRuntime.ts` does.
 */
import { callPage } from './lib/pageApi';
import { expect, openPerfPage, recordArea, test } from './lib/fixtures';
import { metricOf, repeat } from './lib/repeat';
import { skippedSubject, subject, type SubjectResult } from './lib/result';

const START_METRICS = ['coldBootMs', 'coldPreviewReadyMs', 'warmBootMs', 'warmPreviewReadyMs'] as const;
const NEXT_METRICS = ['firstPageMs', 'installMs', 'bootMs'] as const;

test('webcontainer: start-up and Next.js first page', async ({ browser, harness, config }) => {
  const startedAt = new Date().toISOString();
  const subjects: SubjectResult[] = [];
  const probe = await browser.newContext();
  const { page: environmentPage, loadError } = await openPerfPage(probe, harness, 'webcontainer');

  if (loadError) {
    const reason = `harness page failed to load: ${loadError}`;
    subjects.push(skippedSubject('cold-start', START_METRICS, reason), skippedSubject('next-dev warmWorker=on', NEXT_METRICS, reason), skippedSubject('next-dev warmWorker=off', NEXT_METRICS, reason));
  } else {
    // Cold: a fresh browser context (no service worker, no HTTP cache). Warm: a second page in that same context.
    const start = await repeat(config.runs, async () => {
      const context = await browser.newContext();
      try {
        const cold = await openPerfPage(context, harness, 'webcontainer');
        if (cold.loadError) throw new Error(cold.loadError);
        const first = await callPage(cold.page, 'perfWebContainer', 'coldStart', { relayUrl: config.relayUrl });
        const warm = await openPerfPage(context, harness, 'webcontainer');
        if (warm.loadError) throw new Error(warm.loadError);
        const second = await callPage(warm.page, 'perfWebContainer', 'coldStart', { relayUrl: config.relayUrl });
        return { first, second };
      } finally {
        await context.close();
      }
    });
    const startSubject = subject('cold-start', { relayUrl: config.relayUrl, project: 'static index.html, preview reported ready via its console', frameReloads: start.results.reduce((sum, r) => sum + r.first.reloads + r.second.reloads, 0) });
    startSubject.metrics = {
      coldBootMs: metricOf(start, 'ms', (r) => r.first.bootMs),
      coldPreviewReadyMs: metricOf(start, 'ms', (r) => r.first.readyMs),
      warmBootMs: metricOf(start, 'ms', (r) => r.second.bootMs),
      warmPreviewReadyMs: metricOf(start, 'ms', (r) => r.second.readyMs),
    };
    subjects.push(startSubject);

    for (const warmWorker of [true, false]) {
      const series = await repeat(config.runs, async () => {
        const context = await browser.newContext();
        try {
          const opened = await openPerfPage(context, harness, 'webcontainer');
          if (opened.loadError) throw new Error(opened.loadError);
          return await callPage(opened.page, 'perfWebContainer', 'nextFirstPage', { relayUrl: config.relayUrl, warmWorker });
        } finally {
          await context.close();
        }
      });
      const entry = subject(`next-dev warmWorker=${warmWorker ? 'on' : 'off'}`, { warmWorker, next: '14.2.15', relayUrl: config.relayUrl, partialRuns: series.error !== undefined && series.results.length > 0 });
      entry.metrics = {
        firstPageMs: metricOf(series, 'ms', (r) => r.firstPageMs),
        installMs: metricOf(series, 'ms', (r) => r.installMs),
        bootMs: metricOf(series, 'ms', (r) => r.bootMs),
      };
      subjects.push(entry);
    }
  }

  const result = await recordArea('webcontainer', environmentPage, config, subjects, startedAt);
  await probe.close();
  expect(result.subjects).toHaveLength(3);
});
