/** MEM-09 round 6: the load-time signature recording of a stored index yields through the host's budget. */

import { describe, expect, it, vi } from 'vitest';
import { createKnowledgeIndex } from '@seanhogg/builderforce-memory/knowledge';
import { cardSignature, recordStoredSignatures, type GraphRecords } from './hostIndexGraph.js';

describe('recordStoredSignatures', () => {
    it('regression: with a budget always due, it pauses once per stored id and records each card\'s signature', async () => {
        const engine = createKnowledgeIndex();
        const docs = Array.from({ length: 7 }, (_, i) => ({ id: `src:repo/f${i}.ts`, text: `file ${i}`, ...(i % 2 ? { keys: [`k${i}`] } : {}) }));
        await engine.upsert(docs);
        const records: GraphRecords = { hashes: new Map(), meta: new Map(), adjacency: new Map() };
        const pause = vi.fn(async () => {});

        await recordStoredSignatures(records, engine, { due: () => true, pause });

        expect(pause).toHaveBeenCalledTimes(docs.length);
        expect(records.hashes.size).toBe(docs.length);
        for (const id of engine.ids()) {
            const stored = engine.entry(id)!;
            expect(records.hashes.get(id)).toBe(cardSignature({ id, text: '', hash: stored.hash, keys: [...stored.keys] }));
        }
    });
});
