/**
 * What a read of many roots holds at once when the roots exist only as legacy per-source R2 objects: the ledger counts none
 * of their sources, so one batch takes them all, and the roots that wait for the index must be let go as they add up.
 */
import { expect, it } from 'vitest';
import type { KnowledgeLedgerPort } from './knowledgeLedger';
import { r2ExtractedCache } from './knowledgeBlobs';
import { ROOTS_PER_QUERY, ROOT_FAN_OUT, ROWS_PER_QUERY } from './knowledgeRootBatches';

const FILES = 500;
const rootIds = Array.from({ length: ROOTS_PER_QUERY }, (_, i) => `r${i + 1}`);

it('regression: legacy roots waiting for the index hold a bounded number of sources, and every root is still read once, whole', async () => {
  let held = 0;
  let peak = 0;
  const located: number[] = [];
  const ref = (root: string, f: number) => `src:${root}::docs/${f}.md`;
  const body = (root: string, f: number) => [{ sourceRef: ref(root, f), sourceHash: 'x', nodes: [], edges: [], keys: [] }];
  const bucket = {
    list: async ({ prefix }: { prefix: string }) => {
      const root = /\/(r\d+)\/src\/$/.exec(prefix)![1]!;
      return { truncated: false, objects: Array.from({ length: FILES }, (_, f) => ({ key: `${prefix}${f}`, customMetadata: { path: `docs/${f}.md`, hash: `${root}-${f}` } })) };
    },
    get: async (key: string) => {
      const bundleOf = /\/(r\d+)\/bundle\.json$/.exec(key)?.[1];
      if (bundleOf) {
        // Every root lacks ONE body, so every root waits, holding the rest of its bundle.
        held += FILES;
        peak = Math.max(peak, held);
        return { json: async () => Object.fromEntries(Array.from({ length: FILES - 1 }, (_, f) => [`${bundleOf}-${f + 1}`, body(bundleOf, f + 1)])) };
      }
      const [, root, f] = /extracted\/(r\d+)-(\d+)\.json$/.exec(key) ?? [];
      return root ? { json: async () => body(root, Number(f)) } : null;
    },
    put: async () => undefined,
  } as unknown as R2Bucket;
  const ledger = {
    index: { locate: async (hashes: readonly string[]) => { if (hashes.length > 0) located.push(hashes.length); return []; } },
    sources: { counts: async () => new Map(), listMany: async () => new Map() },
  } as unknown as KnowledgeLedgerPort;

  const seen = new Map<string, number>();
  await r2ExtractedCache({ UPLOADS: bucket }, 1, 1, ledger).eachRoot!(rootIds, async (rootId, extracted) => {
    held -= FILES;
    expect(seen.has(rootId)).toBe(false);
    seen.set(rootId, new Set(extracted.map((e) => e.sourceRef)).size);
  });

  expect(seen).toEqual(new Map(rootIds.map((id) => [id, FILES])));
  // What passes the bound, plus the roots being read when it did.
  expect(peak).toBeLessThanOrEqual(ROWS_PER_QUERY + ROOT_FAN_OUT * FILES);
  // Still shared lookups, for one hash per root: never one lookup per root.
  expect(located.reduce((a, b) => a + b, 0)).toBe(ROOTS_PER_QUERY);
  expect(located.length).toBeLessThanOrEqual(Math.ceil((ROOTS_PER_QUERY * FILES) / ROWS_PER_QUERY));
});
