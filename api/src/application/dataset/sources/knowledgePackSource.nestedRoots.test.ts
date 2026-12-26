/** A file reviewed under a repository AND under one of its folders is one document, and so is one path in two accent forms. */
import { describe, expect, it } from 'vitest';
import type { StoredFact } from '@seanhogg/builderforce-memory/knowledge';
import { folderIdOf, rootIdFor } from '@builderforce/agent-tools';
import { splitOf } from '@builderforce/model-artifact';
import { fakeSourcePorts, storedFact } from '../datasetFakes.testUtil';
import { rootFolders } from './knowledgeDocuments';
import { knowledgePackSource } from './knowledgePackSource';

const DOCS = 200;
const REPO = 'vscode:github.com/acme/app';
/** A fact whose content names its document. */
const fact = (key: string, doc: string, ...paths: string[]): StoredFact => ({ ...storedFact(key, `${doc}|${key}`, paths[0]), fileAnchors: paths.map((path) => ({ path })) });
const each = <T,>(make: (i: number) => T): T[] => Array.from({ length: DOCS }, (_, i) => make(i));

async function build(facts: Record<string, StoredFact[]>, options: Record<string, unknown> = {}) {
  const { ports } = fakeSourcePorts({ scopes: Object.keys(facts).map((rootId) => ({ rootId, title: rootId })), facts });
  return knowledgePackSource.collect({ tenantId: 7, projectId: 3, name: null, method: 'lora', options }, ports);
}

/** The groups each document's rows carry, and how many documents have rows on both sides of the split. */
async function groupsOf(facts: Record<string, StoredFact[]>, options?: Record<string, unknown>) {
  const out = await build(facts, options);
  if (!out.ok) throw new Error(out.error);
  const groups = new Map<string, Set<string>>();
  const sides = new Map<string, Set<string>>();
  for (const row of out.rows) {
    const doc = row.output.split('|')[0]!;
    groups.set(doc, (groups.get(doc) ?? new Set()).add(row.group!));
    sides.set(doc, (sides.get(doc) ?? new Set()).add(splitOf(row, 'seed', 0.1)));
  }
  return { groups, straddling: [...sides.values()].filter((s) => s.size === 2).length };
}

describe('knowledge-pack: a repository and its folders are one tree', () => {
  it('regression: a file read under a repository and under its folder is one group', async () => {
    const { groups, straddling } = await groupsOf({
      [REPO]: each((i) => fact(`claim:a${i}`, `d${i}`, `docs/x${i}.md`)),
      [`${REPO}:docs`]: each((i) => fact(`claim:b${i}`, `d${i}`, `./x${i}.md`)),
    });
    expect(straddling).toBe(0);
    expect(groups.get('d3')).toEqual(new Set(['docs/x3.md']));
  });

  it('regression: a folder in a folder, by on-prem ids, and with the repository not chosen', async () => {
    const id = (path?: string) => rootIdFor({ host: 'onprem', folderId: folderIdOf('/srv/app'), path });
    const facts = {
      [id('docs/specs')]: each((i) => fact(`claim:c${i}`, `d${i}`, `x${i}.md`)),
      [id('docs')]: each((i) => fact(`claim:b${i}`, `d${i}`, `specs/x${i}.md`)),
      [id()]: each((i) => fact(`claim:a${i}`, `d${i}`, `docs/specs/x${i}.md`)),
    };
    expect((await groupsOf(facts)).straddling).toBe(0);
    const { groups } = await groupsOf(facts, { rootIds: [id('docs/specs'), id('docs')] });
    expect(groups.get('d3')).toEqual(new Set(['docs/specs/x3.md']));
  });

  it('regression: a path both roots have a file at stays one group, whichever root each fact was read under', async () => {
    // The store gives a fact to every root that has a file at one of its paths, so `x.md` of the folder comes through both.
    const shared = each((i) => fact(`claim:s${i}`, `d${i}`, `x${i}.md`));
    const { straddling } = await groupsOf({
      [REPO]: [...shared, ...each((i) => fact(`claim:a${i}`, `d${i}`, `docs/x${i}.md`)), ...each((i) => fact(`claim:m${i}`, `e${i}`, `y${i}.md`, 'readme.md'))],
      [`${REPO}:docs`]: [...shared, ...each((i) => fact(`claim:n${i}`, `e${i}`, `y${i}.md`))],
    });
    expect(straddling).toBe(0);
  });

  it('files of different names never share a group', async () => {
    const { groups } = await groupsOf({
      [REPO]: [fact('claim:1', 'a', 'docs/a.md'), fact('claim:2', 'b', 'docs/b.md'), fact('claim:3', 'c', 'c.md')],
      [`${REPO}:docs`]: [fact('claim:4', 'a', 'a.md'), fact('claim:5', 'b', 'b.md')],
    });
    expect([...groups.values()].map((g) => [...g])).toEqual([['docs/a.md'], ['docs/b.md'], ['c.md']]);
  });

  it('a root whose id only starts with the letters of another is not inside it', () => {
    expect(rootFolders(['vscode:repo2', 'vscode:repo2:docs/specs', 'vscode:repo', 'vscode:repo2:docs', 'web:repo:docs'])).toEqual(new Map([
      ['vscode:repo2', ''], ['vscode:repo2:docs/specs', 'docs/specs'], ['vscode:repo', ''], ['vscode:repo2:docs', 'docs'], ['web:repo:docs', ''],
    ]));
  });
});

it('regression: a path with composed and with decomposed accents is one group', async () => {
  const { groups, straddling } = await groupsOf({
    [REPO]: each((i) => fact(`claim:a${i}`, `d${i}`, `docs/caf\u00e9${i}.md`)),
    [`${REPO}2`]: each((i) => fact(`claim:b${i}`, `d${i}`, `docs/CAFE\u0301${i}.md`)),
  });
  expect(straddling).toBe(0);
  expect(groups.get('d3')).toEqual(new Set(['docs/caf\u00e93.md']));
});

describe('knowledge-pack: rootIds', () => {
  const facts = { a: [fact('claim:a', 'a', 'a.md')], b: [fact('claim:b', 'b', 'b.md')] };

  it('regression: a root named twice is read once', async () => {
    expect(await build(facts, { rootIds: ['a', ' a '] })).toMatchObject({ ok: true, sourceItems: 1, rows: [{ output: 'a|claim:a' }] });
  });

  it('regression: a refusal names each unknown root once', async () => {
    expect(await build(facts, { rootIds: ['a', 'a', 'nope', 'nope'] })).toEqual({ ok: false, code: 'invalid_options', error: 'unknown knowledge root: nope' });
  });
});
