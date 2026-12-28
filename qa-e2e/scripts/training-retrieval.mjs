/** Node 24 fixture for the deterministic runtime scanner. No project inputs. */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const entry = new URL('../../packages/model-studio/src/engine/containerRetrieval.ts', import.meta.url);
const aliases = new Map([
  ['@builderforce/model-artifact', new URL('../../packages/model-artifact/src/evalMetrics.ts', import.meta.url)],
  ['./containerTypes', new URL('containerTypes.ts', entry)],
]);
let trainingEvidence;

export const startup = {
  name: 'Model Studio retrieval',
  limit: 3,
  async run() {
    // Resolve the two source-only imports for plain Node, without loading the host UI.
    const hook = registerHooks({
      resolve(specifier, context, next) {
        const file = context.parentURL === entry.href && aliases.get(specifier);
        return file ? { url: file.href, shortCircuit: true } : next(specifier, context);
      },
    });
    try { ({ trainingEvidence } = await import(entry.href)); }
    finally { hook.deregister(); }
  },
};

export const queries = [{
  name: 'one matching prompt among unrelated training examples',
  small: 8, large: 200,
  prepare(size) {
    const rows = Array.from({ length: size }, (_, i) => ({ instruction: 'topic' + i, output: 'answer' + i }));
    rows[1].instruction = 'zebra';
    rows[5].instruction = 'apple';
    const lookup = trainingEvidence(rows);
    return {
      *run() { return lookup('topic3'); },
      verify(result) {
        assert.equal(result, rows[3]);
        assert.equal(lookup('absent'), undefined);
        // Regression: posting order opposes row order, so an equal score must still pick the first row.
        assert.equal(lookup('apple zebra'), rows[1]);
        assert.equal(lookup('topic3'), rows[3]);
      },
    };
  },
}];
