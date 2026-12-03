import { describe, expect, it } from 'vitest';
import { isBuilderforceState, listsFile, newWalkState, walkKnowledgeTree, type WalkOptions, type WalkPort, type WalkState } from './knowledgeWalk.js';

/** A tree of `/`-separated file paths; a name in `dirsOnly` is an empty folder; a path in `files` named `.git` is a `.git` FILE. */
function portOf(files: string[], opts: { dirsOnly?: string[]; unreadable?: string[] } = {}): WalkPort {
  const dirs = new Map<string, Map<string, 'file' | 'dir'>>([['', new Map()]]);
  const ensure = (dir: string): Map<string, 'file' | 'dir'> => {
    if (!dirs.has(dir)) {
      dirs.set(dir, new Map());
      const cut = dir.lastIndexOf('/');
      ensure(cut < 0 ? '' : dir.slice(0, cut)).set(dir.slice(cut + 1), 'dir');
    }
    return dirs.get(dir)!;
  };
  for (const dir of opts.dirsOnly ?? []) ensure(dir);
  for (const file of files) {
    const cut = file.lastIndexOf('/');
    ensure(cut < 0 ? '' : file.slice(0, cut)).set(file.slice(cut + 1), 'file');
  }
  return {
    async readDirectory(rel) {
      if (opts.unreadable?.includes(rel)) throw new Error('EACCES');
      const entries = dirs.get(rel);
      if (!entries) throw new Error('ENOENT');
      return [...entries].reverse(); // handed back unsorted: the walk sorts
    },
  };
}

async function run(port: WalkPort, options: WalkOptions = {}): Promise<{ files: string[]; complete: boolean; state: WalkState }> {
  const state = newWalkState();
  const files: string[] = [];
  const walk = walkKnowledgeTree(port, options, state);
  for (;;) {
    const next = await walk.next();
    if (next.done) return { files, complete: next.value, state };
    files.push(...next.value);
  }
}

describe('walkKnowledgeTree', () => {
  it('lists files in a deterministic order: breadth-first, each folder sorted by name', async () => {
    const { files, complete } = await run(portOf(['z.ts', 'b/y.ts', 'b/x.ts', 'a/m.ts', 'a/deep/d.ts', 'c.ts']));
    expect(files).toEqual(['c.ts', 'z.ts', 'a/m.ts', 'b/x.ts', 'b/y.ts', 'a/deep/d.ts']);
    expect(complete).toBe(true);
  });

  it('never enters skip dirs (default list and a custom one)', async () => {
    const port = portOf(['a.ts', 'node_modules/p/i.js', 'src/s.ts', 'custom/c.ts']);
    expect((await run(port)).files).toEqual(['a.ts', 'custom/c.ts', 'src/s.ts']);
    expect((await run(port, { skipDirs: new Set(['custom']) })).files).toEqual(['a.ts', 'src/s.ts', 'node_modules/p/i.js']);
  });

  it('never lists a .git FILE and does not treat it as a nested checkout', async () => {
    const { files, state } = await run(portOf(['.git/HEAD', 'a.ts', 'sub/.git', 'sub/s.ts']));
    expect(files).toEqual(['a.ts', 'sub/s.ts']);
    expect(state.skipped).toEqual([]);
    expect([...state.nestedCheckouts]).toEqual([]);
  });

  it('skips a child with its own .git directory only when the root is itself a repo', async () => {
    const inRepo = await run(portOf(['.git/HEAD', 'a.ts', 'vendored/.git/HEAD', 'vendored/v.ts', 'vendored/deep/d.ts']));
    expect(inRepo.files).toEqual(['a.ts']);
    expect(inRepo.state.skipped).toEqual([{ path: 'vendored', reason: 'nested-checkout' }]);
    expect([...inRepo.state.nestedCheckouts]).toEqual(['vendored']);

    const folderOfRepos = await run(portOf(['one/.git/HEAD', 'one/1.ts', 'two/.git/HEAD', 'two/2.ts']));
    expect(folderOfRepos.files).toEqual(['one/1.ts', 'two/2.ts']);
    expect(folderOfRepos.state.skipped).toEqual([]);
  });

  it('records every folder holding a .git entry (directory or file) as a git root', async () => {
    const { state } = await run(portOf(['.git/HEAD', 'a.ts', 'sub/.git', 'sub/s.ts', 'plain/p.ts']));
    expect([...state.gitRoots].sort()).toEqual(['', 'sub']);
  });

  it('reports a folder skipped by a name rule with its reason', async () => {
    const { files, state } = await run(portOf(['a.ts', '.worktrees/w/z.ts', 'data.local/q.ts', '_foo_src/m.rs']));
    expect(files).toEqual(['a.ts']);
    expect([...state.skipped].sort((a, b) => (a.path < b.path ? -1 : 1))).toEqual([
      { path: '.worktrees', reason: 'worktrees' },
      { path: '_foo_src', reason: 'vendored-src' },
      { path: 'data.local', reason: 'local-state' },
    ]);
  });

  it('lists only the two review inputs inside .builderforce/', async () => {
    const { files } = await run(portOf([
      '.builderforce/ignore', '.builderforce/partitions.json', '.builderforce/snapshot.json', '.builderforce/index/i.bin', 'a.ts',
    ]));
    expect(files).toEqual(['a.ts', '.builderforce/ignore', '.builderforce/partitions.json']);
  });

  it('stops at maxFiles and reports the walk incomplete', async () => {
    const port = portOf(['a.ts', 'b.ts', 'c/d.ts', 'c/e.ts']);
    const capped = await run(port, { maxFiles: 3 });
    expect(capped.files).toEqual(['a.ts', 'b.ts', 'c/d.ts']);
    expect(capped.complete).toBe(false);
    expect((await run(port, { maxFiles: 4 })).complete).toBe(false);
    expect((await run(port, { maxFiles: 5 })).complete).toBe(true);
  });

  it('does not read folders deeper than maxDepth (the root is depth 0)', async () => {
    const port = portOf(['a.ts', 'one/b.ts', 'one/two/c.ts', 'one/two/three/d.ts']);
    expect((await run(port, { maxDepth: 1 })).files).toEqual(['a.ts']);
    expect((await run(port, { maxDepth: 2 })).files).toEqual(['a.ts', 'one/b.ts']);
    expect((await run(port, { maxDepth: 3 })).files).toEqual(['a.ts', 'one/b.ts', 'one/two/c.ts']);
  });

  it('skips an unreadable folder and carries on', async () => {
    const { files, complete } = await run(portOf(['a.ts', 'locked/l.ts', 'ok/k.ts'], { unreadable: ['locked'] }));
    expect(files).toEqual(['a.ts', 'ok/k.ts']);
    expect(complete).toBe(true);
  });

  it('regression: an unreadable folder is reported in state.unreadable (path + reason), not silently dropped', async () => {
    const state = newWalkState();
    const files: string[] = [];
    for await (const batch of walkKnowledgeTree(portOf(['a.ts', 'locked/l.ts', 'ok/k.ts'], { unreadable: ['locked'] }), {}, state)) files.push(...batch);
    expect(files).toEqual(['a.ts', 'ok/k.ts']);
    expect(state.unreadable).toEqual([{ path: 'locked', reason: 'unreadable: EACCES' }]);
    for await (const _ of walkKnowledgeTree(portOf(['a.ts']), {}, state)) void _;
    expect(state.unreadable).toEqual([]);
  });

  it('clears the state at the start of every walk it is handed', async () => {
    const state = newWalkState();
    for await (const _ of walkKnowledgeTree(portOf(['.worktrees/x.ts']), {}, state)) void _;
    expect(state.skipped).toHaveLength(1);
    for await (const _ of walkKnowledgeTree(portOf(['a.ts']), {}, state)) void _;
    expect(state.skipped).toEqual([]);
  });
});

describe('listsFile', () => {
  it('lists .builderforce/ignore and partitions.json, never other host state, at any depth', () => {
    expect(listsFile('.builderforce/ignore')).toBe(true);
    expect(listsFile('.builderforce/partitions.json')).toBe(true);
    expect(listsFile('.builderforce/snapshot.json')).toBe(false);
    expect(listsFile('pkg/.builderforce/index.bin')).toBe(false);
    expect(isBuilderforceState('src/a.ts')).toBe(false);
  });
});
