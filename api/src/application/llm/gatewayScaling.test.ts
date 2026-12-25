import { afterEach, describe, expect, it, vi } from 'vitest';
import { tierLookup } from './catalogIndex';
import { sanitizeMessageShape, type ChatMessageLike } from './messageShapeSanitizer';
import { parseVendorPrefixFrom, vendorPrefixParser } from './vendorPrefix';
import { getCatalog, parseVendorPrefix, tierForModel } from './vendors';
import { getModule, VENDOR_PREFIXES } from './vendors/registry/lookups';

// Operation counts, not timings: what one request costs as its input grows 10x and 100x.
const SIZES = [100, 1_000, 10_000];

afterEach(() => vi.restoreAllMocks());

describe('vendor and tier lookup', () => {
  it('regression: a vendor prefix is found in at most two probes, however many vendors there are', () => {
    for (const n of SIZES) {
      const parse = vendorPrefixParser(Array.from({ length: n }, (_, i) => ({ prefix: `direct/v${i}/`, vendor: `v${i}` })));
      const probes = vi.spyOn(Map.prototype, 'get');
      expect(parse(`direct/v${n - 1}/some/model`)).toEqual({ vendor: `v${n - 1}`, modelId: 'some/model' });
      expect(probes).toHaveBeenCalledTimes(2);
      probes.mockClear();
      expect(parse('unknown/org/model')).toBeNull();
      expect(probes).toHaveBeenCalledTimes(2);
      probes.mockRestore();
    }
  });

  it('regression: a tier is read without walking the catalog', () => {
    for (const n of SIZES) {
      let idReads = 0;
      const tierOf = tierLookup(Array.from({ length: n }, (_, i) => ({ get id() { idReads += 1; return `m${i}`; }, tier: i % 2 ? 'B' : 'A' })), 'none');
      idReads = 0;
      expect([tierOf(`m${n - 1}`), tierOf('m0'), tierOf('missing')]).toEqual(['B', 'A', 'none']);
      expect(idReads).toBe(0);
    }
  });

  it('regression: every registered prefix and catalog id resolves exactly as the table scan did', () => {
    const ids = getCatalog().map((entry) => entry.id);
    const samples = [
      ...ids, ...VENDOR_PREFIXES.flatMap(({ prefix }) => [prefix, prefix.slice(0, -1), `${prefix}a/b`, ...ids.slice(0, 5).map((id) => prefix + id)]),
      '', '/', 'direct/', 'direct/nobody/x', 'x/direct/groq/y', 'plain',
    ];
    for (const id of samples) {
      const scanned = parseVendorPrefixFrom(id, VENDOR_PREFIXES);
      expect(parseVendorPrefix(id), id).toEqual(scanned);
      if (!scanned) continue;
      const mod = getModule(scanned.vendor);
      expect(tierForModel(id), id).toBe(mod.tierFor(mod.catalog.some((entry) => entry.id === id) ? id : scanned.modelId));
    }
  });
});

describe('sanitizeMessageShape', () => {
  const run = (n: number): ChatMessageLike[] => Array.from({ length: n }, (_, i) => ({ role: 'user', content: [{ type: 'text', text: `t${i}` }] }));

  /** Array elements copied by spreads, which is how merged parts used to be rebuilt per message. */
  function elementsSpread(work: () => void): number {
    const iterate = Array.prototype[Symbol.iterator];
    let copied = 0;
    Array.prototype[Symbol.iterator] = function (this: unknown[]) { copied += this.length; return iterate.call(this); };
    try { work(); } finally { Array.prototype[Symbol.iterator] = iterate; }
    return copied;
  }

  it('regression: merging a run of same-role messages copies each part a fixed number of times', () => {
    const cost = SIZES.map((n) => { const messages = run(n); return elementsSpread(() => sanitizeMessageShape(messages)) / n; });
    expect(cost[1]! / cost[0]!).toBeCloseTo(1, 1);
    expect(cost[2]! / cost[0]!).toBeCloseTo(1, 1);
  });

  it('regression: the merged turn keeps every part in order and never writes to the caller\'s messages', () => {
    const messages: ChatMessageLike[] = [
      { role: 'user', content: 'a' }, { role: 'user', content: 'b' }, { role: 'user', content: [{ type: 'image_url' }] },
      { role: 'user', content: '' }, { role: 'user', content: 'c' }, { role: 'assistant', content: 'x' },
      { role: 'user', content: [{ type: 'text', text: 'd' }] }, { role: 'user', content: 'e', name: 'later' },
    ];
    const before = structuredClone(messages);
    expect(sanitizeMessageShape(messages)).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'a\n\nb' }, { type: 'image_url' }, { type: 'text', text: 'c' }] },
      { role: 'assistant', content: 'x' },
      { role: 'user', content: [{ type: 'text', text: 'd' }, { type: 'text', text: 'e' }] },
    ]);
    expect(messages).toEqual(before);
  });
});
