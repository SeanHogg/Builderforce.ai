/** One document's facts stay on ONE side of the split, whichever root each was read under and however its path was written. */
import { describe, expect, it } from 'vitest';
import type { StoredFact } from '@seanhogg/builderforce-memory/knowledge';
import { splitOf } from '@builderforce/model-artifact';
import { DATASET_GROUP_MAX } from '../datasetGroup';
import { fakeSourcePorts, storedFact } from '../datasetFakes.testUtil';
import { importedRows } from './canvasImportSource';
import { knowledgePackSource } from './knowledgePackSource';

const DOCS = 40;
/** A fact whose content names its document, anchored to `paths` in order. */
const fact = (key: string, doc: string, ...paths: string[]): StoredFact => ({ ...storedFact(key, `${doc}|${key}`, paths[0]), fileAnchors: paths.map((path) => ({ path })) });

/** The real source over two roots; each document's rows and corpus rows, and the sides they fall on. */
async function sidesOf(facts: Record<string, StoredFact[]>) {
  const { ports } = fakeSourcePorts({ scopes: Object.keys(facts).map((rootId) => ({ rootId, title: rootId })), facts });
  const out = await knowledgePackSource.collect({ tenantId: 7, projectId: 3, name: null, method: 'lora', options: {} }, ports);
  if (!out.ok) throw new Error(out.error);
  const sides = new Map<string, Set<string>>();
  const place = (text: string, side: string) => { const doc = text.split('|')[0]!; sides.set(doc, (sides.get(doc) ?? new Set()).add(side)); };
  for (const row of out.rows) place(row.output, splitOf(row, 'seed', 0.3));
  for (const row of out.corpus!) place(row.text, splitOf(row, 'seed', 0.3));
  return { out, sides: [...sides.values()].map((s) => [...s]) };
}

const each = <T,>(make: (i: number) => T): T[] => Array.from({ length: DOCS }, (_, i) => make(i));

describe('knowledge-pack: a document never straddles the split', () => {
  it('regression: when its facts are read under two roots', async () => {
    const { out, sides } = await sidesOf({
      A: each((i) => fact(`claim:a${i}`, `x${i}`, `docs/x${i}.md`, 'docs/a.md')),
      B: each((i) => fact(`claim:b${i}`, `x${i}`, `docs/x${i}.md`)),
    });
    expect(out.rows).toHaveLength(2 * DOCS);
    expect(sides.every((s) => s.length === 1)).toBe(true);
    expect(new Set(sides.flat())).toEqual(new Set(['train', 'eval']));
  });

  it('regression: when its path is written in another case, with ./ or with backslashes', async () => {
    const { out, sides } = await sidesOf({
      A: each((i) => [fact(`claim:1-${i}`, `y${i}`, `Docs/y${i}.md`), fact(`claim:2-${i}`, `y${i}`, `./docs/y${i}.md`), fact(`claim:3-${i}`, `y${i}`, `docs\\y${i}.md`)]).flat(),
    });
    expect(out.rows).toHaveLength(3 * DOCS);
    expect(new Set(out.rows.map((r) => r.group)).size).toBe(DOCS);
    expect(sides.every((s) => s.length === 1)).toBe(true);
  });

  it('a fact of two documents belongs to its first one', async () => {
    const { out } = await sidesOf({ A: [fact('claim:1', 'x', 'docs/x.md', 'docs/a.md'), fact('claim:2', 'a', 'docs/a.md')] });
    expect(out.rows.map((r) => r.group)).toEqual(['docs/x.md', 'docs/a.md']);
  });

  it('regression: a path over the limit still makes a group an import accepts, one per path', async () => {
    const long = (name: string) => `docs/${'d/'.repeat(DATASET_GROUP_MAX / 2)}${name}.md`;
    const { out } = await sidesOf({ A: [fact('claim:1', 'p', long('p')), fact('claim:2', 'p', long('P')), fact('claim:3', 'q', long('q'))] });
    const groups = out.rows.map((r) => r.group);
    expect(groups[0]).toBe(groups[1]);
    expect(groups[2]).not.toBe(groups[0]);
    expect(importedRows(out.rows).map((r) => r.group)).toEqual(groups);
  });
});
