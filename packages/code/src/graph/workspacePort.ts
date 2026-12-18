/**
 * The repo map as a PORT for hosts that read a workspace through their own file access
 * (`@builderforce/agent-tools/knowledge`'s `RepoGraphPort`, restated structurally — the port
 * keeps agent-tools' Worker-safe knowledge surface free of this package's import): the editor,
 * on-prem and the PreFetch code-pack executors feed the map's `references` edges into the
 * knowledge graph with it. `createIndex` is the incremental form (`RepoMapIndexes`): the reader
 * keeps one per workspace (bounded scopes and held source), so a re-read re-extracts only the
 * files whose stamp changed.
 */

import { isMapCandidate } from './filePolicy.js';
import { RepoGraphBuilder, type SerializedRepoGraph } from './repoGraph.js';
import { RepoMapIndexes, type RepoMapIndexOptions, type RepoMapPass } from './repoMapIndex.js';

export const repoMapPort: {
  create(): { addFile(path: string, content: string): boolean; build(): SerializedRepoGraph };
  createIndex(options?: RepoMapIndexOptions): { pass(scope: string): RepoMapPass | null };
  accepts(path: string, size: number): boolean;
} = {
  create: () => new RepoGraphBuilder(),
  createIndex: (options) => new RepoMapIndexes(options),
  accepts: (path, size) => isMapCandidate(path, size),
};
