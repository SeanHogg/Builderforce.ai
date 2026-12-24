/**
 * The `evermind-cloud` eval engine: the SAME in-Worker Evermind runtime the gateway serves
 * with (`llm/evermindRuntime.ts`), so an artifact is scored by exactly the code that will run
 * it. `load` reads and validates the artifact's `.evermind` package and tokenizer from its R2
 * prefix (the prefix IS the runtime ref) and throws when either is missing or invalid.
 */
import { benchmarkEvermind, evermindGenerate, loadEvermindModel, type ArtifactStore } from '../llm/evermindRuntime';
import type { CloudEvalEngine } from './evalServeAdapters';

/** Per-row generation bounds: a held-out answer, not an essay, inside the Worker's CPU budget. */
const EVAL_MAX_TOKENS = 128;
const EVAL_ROW_DEADLINE_MS = 2_000;

export function evermindCloudEvalEngine(store: ArtifactStore): CloudEvalEngine {
  return {
    async load(artifact) {
      const ref = artifact.r2Prefix;
      await loadEvermindModel(store, ref);
      return {
        async generate(prompt) {
          const out = await evermindGenerate(store, ref, [{ role: 'user', content: prompt }], {
            maxTokens: EVAL_MAX_TOKENS,
            temperature: 0,
            seed: 1,
            deadlineMs: EVAL_ROW_DEADLINE_MS,
          });
          return { text: out.content, completionTokens: out.usage.completion_tokens };
        },
        async perplexity(corpus) {
          if (corpus.trim().length === 0) return null;
          const report = await benchmarkEvermind(store, ref, corpus, { topK: 5 });
          return Number.isFinite(report.perplexity) ? report.perplexity : null;
        },
      };
    },
  };
}
