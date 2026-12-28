import { expect, it } from 'vitest';
import { selectExperts } from './evermindEngineGraph';
import { routeExperts } from './expertRouting';

it('regression: fused routes preserve stable top-k, mask bits and token-order gathers', () => {
  for (const count of [1, 2, 4, 16]) {
    const positions = 37;
    const logits = Float32Array.from({ length: positions * count }, (_, i) => ((i * 13) % 9) - 4);
    logits[0] = Number.NaN;
    logits[count + 1] = Infinity;
    for (const k of [0, 1, 2, 7, 8, 9, count]) {
      const expected = Array.from({ length: positions }, (_, t) => {
        const order = Array.from({ length: count }, (_, i) => i);
        order.sort((a, b) => logits[t * count + b]! - logits[t * count + a]!);
        return order.slice(0, k);
      });
      const { mask, experts } = routeExperts(logits, positions, count, k);
      expect(selectExperts(logits, positions, count, k)).toEqual(
        expected.map(row => Array.from({ length: count }, (_, i) => row.includes(i))));
      expect(mask).toEqual(Float32Array.from(logits, (_, i) =>
        expected[Math.floor(i / count)]!.includes(i % count) ? 0 : -1e30));
      for (let e = 0; e < count; e++) {
        const rows = expected.flatMap((picks, t) => picks.includes(e) ? [t] : []);
        expect(experts[e]).toEqual({ rows, gates: rows.map(t => t * count + e) });
      }
    }
  }
});
