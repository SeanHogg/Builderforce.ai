/**
 * The ONE rule for a SET of artifact file paths: no two may need the same place on some platform.
 * {@link isSafeArtifactPath} judges one path; this judges the list. Every host applies it before it
 * stores or downloads anything (the API's uploads, the machine store, the browser's folder export),
 * and bfi mirrors it (`colliding_paths` in `manifest/path.rs`). The cases every implementation must
 * agree on are `test-fixtures/manifest-golden.json`.
 *
 * Two paths conflict when, folded ({@link foldedArtifactPath}):
 *  - they are the same name (`README.md` / `readme.md`), or
 *  - one is a folder the other needs (`a.json` / `a.json/config.json`).
 */
import { foldedArtifactPath } from './artifactPath.js';

/** One folded name in the tree of the files read so far. */
interface NameNode {
  /** The first file listed at or below this name. */
  readonly first: string;
  /** Whether `first` is a file AT this name, rather than below it. */
  readonly isFile: boolean;
  readonly children: Map<string, NameNode>;
}

/**
 * The first two of `files` (in listing order) that cannot both exist on some platform, or
 * undefined. The rule is the same on every platform. One walk per path over a tree of folded
 * names, so the cost is linear in the total number of segments.
 */
export function collidingPaths(files: readonly string[]): readonly [string, string] | undefined {
  const root = new Map<string, NameNode>();
  for (const file of files) {
    const segments = foldedArtifactPath(file).split('/');
    const last = segments.length - 1;
    let level = root;
    for (const [depth, segment] of segments.entries()) {
      const known = level.get(segment);
      // A known name is a conflict where this file ends (a file or a folder already has it), and
      // on the way there when a file has it.
      if (known && (depth === last || known.isFile)) return [known.first, file];
      const node: NameNode = known ?? { first: file, isFile: depth === last, children: new Map() };
      if (!known) level.set(segment, node);
      level = node.children;
    }
  }
  return undefined;
}
