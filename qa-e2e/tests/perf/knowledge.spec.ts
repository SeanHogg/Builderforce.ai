/**
 * Knowledge memory: embedding latency and retrieval p50/p95 at 1k and 10k chunks, on the
 * exact and the HNSW dense index, through `createKnowledgeMemory`.
 * Drives: the harness page `/page/knowledge` (tests/perf/pages/knowledge.mjs).
 */
import { callPage, type KnowledgeRunResult } from './lib/pageApi';
import { expect, openPerfPage, recordArea, test } from './lib/fixtures';
import { KNOWLEDGE_METRICS, knowledgeMetrics } from './lib/knowledgeMetrics';
import { skippedSubject, subject, type SubjectResult } from './lib/result';

const INDEXES = ['exact', 'hnsw'] as const;
const QUERIES_PER_RUN = 100;

test('knowledge memory: embedding and retrieval latency', async ({ browser, harness, config }) => {
  const startedAt = new Date().toISOString();
  const context = await browser.newContext();
  const { page, loadError } = await openPerfPage(context, harness, 'knowledge');
  const subjects: SubjectResult[] = [];

  for (const chunks of config.knowledgeSizes) {
    for (const index of INDEXES) {
      const name = `${index}@${chunks}`;
      if (loadError) {
        subjects.push(skippedSubject(name, KNOWLEDGE_METRICS, `harness page failed to load: ${loadError}`));
        continue;
      }
      try {
        const runs: KnowledgeRunResult[] = [];
        for (let run = 0; run < config.runs; run += 1) {
          runs.push(await callPage(page, 'perfKnowledge', 'run', { index, chunks, queries: QUERIES_PER_RUN }));
        }
        const last = runs[runs.length - 1]!;
        const entry = subject(name, { index, chunks: last.chunks, indexKind: last.indexKind, queriesPerRun: QUERIES_PER_RUN, embedder: last.embedder });
        entry.metrics = knowledgeMetrics(runs);
        subjects.push(entry);
      } catch (error) {
        subjects.push(skippedSubject(name, KNOWLEDGE_METRICS, `run failed: ${error instanceof Error ? error.message : String(error)}`));
      }
    }
  }

  const result = await recordArea('knowledge', page, config, subjects, startedAt);
  await context.close();
  expect(result.subjects.length).toBe(config.knowledgeSizes.length * INDEXES.length);
});
