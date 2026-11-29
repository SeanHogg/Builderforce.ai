/**
 * Harness page: runs the REAL knowledge memory (`createKnowledgeMemory` from
 * `@seanhogg/builderforce-memory/knowledge-memory`) at a chosen chunk count, on the exact
 * or the HNSW dense index, timing every embed and every retrieval.
 * Exposes `window.perfKnowledge` (contract: tests/perf/lib/pageApi.ts).
 *
 * The embedder is a deterministic feature-hashing one: the neural embedder needs a trained
 * model this harness does not ship, and the question measured here is the index and the
 * pipeline, not a model. The result records the embedder's name beside the numbers.
 */
import { createKnowledgeMemory } from '@seanhogg/builderforce-memory/knowledge-memory';

const DIMENSIONS = 256;
const EMBEDDER_NAME = `feature-hashing-${DIMENSIONS} (synthetic, deterministic; not a neural model)`;
const VOCABULARY_SIZE = 2_000;
const WORDS_PER_DOC = 36;
const INGEST_BATCH = 200;

/** A small seeded PRNG (mulberry32) so every run builds the same corpus. */
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const word = (index) => `w${index.toString(36)}`;

function sentence(random) {
  return Array.from({ length: WORDS_PER_DOC }, () => word(Math.floor(random() * VOCABULARY_SIZE))).join(' ');
}

function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function hashEmbedding(text) {
  const vector = new Float32Array(DIMENSIONS);
  for (const token of text.split(/\s+/)) {
    if (!token) continue;
    const hash = fnv1a(token);
    vector[hash % DIMENSIONS] += (hash & 0x80000000) === 0 ? 1 : -1;
  }
  let norm = 0;
  for (const value of vector) norm += value * value;
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < DIMENSIONS; i += 1) vector[i] /= norm;
  return vector;
}

async function run({ index, chunks, queries }) {
  const embedMs = [];
  const embedder = {
    dimensions: DIMENSIONS,
    fingerprint: 'perf-feature-hash-256',
    async embed(text) {
      const start = performance.now();
      const vector = hashEmbedding(text);
      embedMs.push(performance.now() - start);
      return vector;
    },
  };
  const memory = createKnowledgeMemory({ embedder, index });
  const random = seeded(1);
  let docId = 0;
  while (memory.stats().chunks < chunks) {
    const batch = Array.from({ length: Math.min(INGEST_BATCH, chunks - memory.stats().chunks) }, () => ({
      id: `doc-${docId++}`,
      text: sentence(random),
    }));
    await memory.ingestMany(batch);
  }
  const queryRandom = seeded(2);
  const retrieveMs = [];
  for (let i = 0; i < queries; i += 1) {
    const text = sentence(queryRandom);
    const start = performance.now();
    await memory.retrieve(text, { topK: 10 });
    retrieveMs.push(performance.now() - start);
  }
  return { index, chunks: memory.stats().chunks, embedMs, retrieveMs, indexKind: memory.indexKind(), embedder: EMBEDDER_NAME };
}

window.perfKnowledge = { run };
window.perfReady = true;
