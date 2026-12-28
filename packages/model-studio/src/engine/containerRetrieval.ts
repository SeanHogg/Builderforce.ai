import { evalTokens, type DatasetRow } from '@builderforce/model-artifact';
import { containerQuestion } from './containerTypes';

/** Match the notebook's binary TF-IDF cosine. The query norm is constant across rows.
 * Only training prompts populate postings. Equal scores retain the first row. */
export function trainingEvidence(train: readonly DatasetRow[]) {
  const postings = new Map<string, number[]>();
  const norms = new Float64Array(train.length);
  const weights = new Map<string, number>();
  train.forEach((row, i) => {
    for (const term of new Set(evalTokens(containerQuestion(row)))) {
      const ids = postings.get(term);
      if (ids) ids.push(i);
      else postings.set(term, [i]);
    }
  });
  for (const term of [...postings.keys()].sort()) {
    const ids = postings.get(term)!;
    const weight = Math.log(1 + train.length / ids.length) ** 2;
    weights.set(term, weight);
    for (const i of ids) norms[i] = norms[i]! + weight;
  }
  // A lookup is synchronous. Reuse scratch space and reset only the rows that matched.
  const scores = new Float64Array(train.length);
  const matches: number[] = [];
  return (question: string): DatasetRow | undefined => {
    matches.length = 0;
    for (const term of [...new Set(evalTokens(question))].sort()) {
      for (const i of postings.get(term) ?? []) {
        if (!scores[i]) matches.push(i);
        scores[i] = scores[i]! + weights.get(term)!;
      }
    }
    let best = 0;
    let selected = train.length;
    for (const i of matches) {
      const score = scores[i]! / Math.sqrt(norms[i]!);
      scores[i] = 0;
      if (score > best || (score === best && i < selected)) {
        selected = i;
        best = score;
      }
    }
    return train[selected];
  };
}
