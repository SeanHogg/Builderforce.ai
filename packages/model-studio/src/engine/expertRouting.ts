/** Mask and gather indices in one pass. Rows stay in token order for each expert. */
const MASKED_LOGIT = -1e30;

/** One bounded scratch list per batch. Callers consume each row before moving on. */
function selector(logits: ArrayLike<number>, count: number, k: number) {
  const best: number[] = [];
  function sorted(offset: number) {
    const order = Array.from({ length: count }, (_, i) => i);
    order.sort((a, b) => logits[offset + b]! - logits[offset + a]!);
    return order.slice(0, k);
  }

  function insert(offset: number, e: number, score: number) {
    let i = best.length;
    while (i > 0 && score > logits[offset + best[i - 1]!]!) {
      if (i < k) best[i] = best[i - 1]!;
      i--;
    }
    if (i < k) best[i] = e;
  }

  // Keep stable sorting for large selections and NaN scores.
  if (k > 8 || k < 0 || !Number.isInteger(k)) return sorted;
  return function choose(offset: number) {
    best.length = 0;
    for (let e = 0; e < count; e++) {
      const score = logits[offset + e]!;
      if (Number.isNaN(score)) return sorted(offset);
      insert(offset, e, score);
    }
    return best;
  };
}

export function routeExperts(logits: ArrayLike<number>, positions: number, numExperts: number, topK: number) {
  const mask = new Float32Array(positions * numExperts).fill(MASKED_LOGIT);
  const experts = Array.from({ length: numExperts }, () => ({ rows: [] as number[], gates: [] as number[] }));
  const choose = selector(logits, numExperts, topK);
  for (let t = 0; t < positions; t++) {
    const offset = t * numExperts;
    const chosen = choose(offset);
    for (const e of chosen) {
      mask[offset + e] = 0;
      experts[e]!.rows.push(t);
      experts[e]!.gates.push(offset + e);
    }
  }
  return { mask, experts };
}
