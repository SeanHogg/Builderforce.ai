/**
 * Which document an anchor path names, across the project's knowledge roots.
 *
 * An anchor path is relative to the root it was reviewed under, so when a repository and one of its folders are both roots,
 * one file has two paths (`docs/x.md` and `x.md`). A path is therefore named from the outermost root: the folder of the root
 * it was read under, then the path.
 *
 * A stored fact does not say which root its path is relative to: it is read under every root that has a file at that path. So
 * `README.md` read under both `<repo>` and `<repo>:docs` may be either file, and all the names a path may have are ONE document
 * here. That can join two files of the same name; it never puts one file under two names.
 */
import type { StoredFact } from '@seanhogg/builderforce-memory/knowledge';
import { rootRelOf } from '@builderforce/agent-tools';
import { UnionFind } from '@builderforce/code/duplicates';

/** The folder of each root inside the outermost of `rootIds` that contains it: '' for a root inside no other. */
export function rootFolders(rootIds: readonly string[]): Map<string, string> {
  // Shortest first, so the first root that contains `id` is the outermost one; every root contains itself.
  const byLength = [...rootIds].sort((a, b) => a.length - b.length);
  const folderOf = (id: string): string => {
    for (const base of byLength) {
      const rel = rootRelOf(base, id);
      if (rel !== undefined) return rel;
    }
    return '';
  };
  return new Map(rootIds.map((id) => [id, folderOf(id)]));
}

/** The longer name, then the first in code-unit order: the choice does not depend on the order facts are read in. */
const preferred = (a: string, b: string): string => (a.length !== b.length ? (a.length > b.length ? a : b) : a < b ? a : b);

/**
 * The document name of every first-anchor path in `factsOf` (root id → its facts), keyed by `keyOf(path)`. `keyOf` is the
 * identity two spellings of one path share. One pass over the facts, whatever the number of roots.
 */
export function documentNames(
  folders: ReadonlyMap<string, string>, factsOf: ReadonlyMap<string, readonly StoredFact[]>, keyOf: (path: string) => string,
): Map<string, string> {
  const names: string[] = [];
  const idOf = new Map<string, number>();
  const nameOfPath = new Map<string, number>();
  const sameDocument: Array<[number, number]> = [];
  // A fact is listed under every root that has a file at one of its paths, so each written path is keyed once.
  const keys = new Map<string, string>();
  for (const [rootId, facts] of factsOf) {
    const folder = keyOf(folders.get(rootId) ?? '');
    for (const written of new Set(facts.map((f) => f.fileAnchors[0]?.path ?? ''))) {
      let path = keys.get(written);
      if (path === undefined) {
        path = keyOf(written);
        keys.set(written, path);
      }
      if (!path) continue;
      const name = folder ? `${folder}/${path}` : path;
      let id = idOf.get(name);
      if (id === undefined) {
        id = names.push(name) - 1;
        idOf.set(name, id);
      }
      const other = nameOfPath.get(path);
      if (other === undefined) nameOfPath.set(path, id);
      else if (other !== id) sameDocument.push([other, id]);
    }
  }
  const documents = new UnionFind(names.length);
  for (const [a, b] of sameDocument) documents.union(a, b);
  const chosen = new Map<number, string>();
  names.forEach((name, id) => {
    const document = documents.find(id);
    const current = chosen.get(document);
    chosen.set(document, current === undefined ? name : preferred(current, name));
  });
  return new Map([...nameOfPath].map(([path, id]) => [path, chosen.get(documents.find(id))!]));
}
