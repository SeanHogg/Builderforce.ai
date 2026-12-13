import { describe, expect, it } from 'vitest';
import { newWalkState, walkKnowledgeTree, type WalkPort } from './knowledgeWalk.js';
import { createWalkIgnore } from './walkIgnore.js';

/** A tree of `path -> text|null` files; `withText` gives the port a `readText` (so `.gitignore` files apply). */
function treePort(files: Record<string, string>, withText = true): WalkPort {
  const dirs = new Map<string, Map<string, 'file' | 'dir'>>([['', new Map()]]);
  for (const path of Object.keys(files)) {
    const parts = path.split('/');
    let dir = '';
    parts.forEach((name, i) => {
      if (!dirs.has(dir)) dirs.set(dir, new Map());
      const isFile = i === parts.length - 1;
      dirs.get(dir)!.set(name, isFile ? 'file' : 'dir');
      dir = dir ? `${dir}/${name}` : name;
    });
  }
  return {
    readDirectory: async (rel) => [...(dirs.get(rel) ?? new Map()).entries()],
    ...(withText ? { readText: async (rel: string) => files[rel] ?? '' } : {}),
  };
}

async function walk(port: WalkPort): Promise<string[]> {
  const out: string[] = [];
  for await (const batch of walkKnowledgeTree(port, {}, newWalkState())) out.push(...batch);
  return out.sort();
}

describe('walk ignore on a root that is no git work tree (several repos side by side)', () => {
  const files = {
    'repoA/.git/HEAD': '',
    'repoA/.gitignore': 'gen/\n*.log\n',
    'repoA/src/a.ts': '',
    'repoA/gen/out.ts': '',
    'repoA/run.log': '',
    'repoA/node_modules/p/i.js': '',
    'repoB/.gitignore': 'secret.ts\n',
    'repoB/src/b.ts': '',
    'repoB/src/secret.ts': '',
    'repoB/gen/kept.ts': '',
    'ext.vsix': '',
    'tool/app.exe': '',
  };

  it("honours each nested repo's own .gitignore and no other repo's", async () => {
    const listed = await walk(treePort(files));
    expect(listed).toContain('repoA/src/a.ts');
    expect(listed).not.toContain('repoA/gen/out.ts');
    expect(listed).not.toContain('repoA/run.log');
    expect(listed).not.toContain('repoB/src/secret.ts');
    expect(listed).toContain('repoB/gen/kept.ts'); // repoA's rule does not reach repoB
  });

  it('regression: node_modules, .git and *.vsix / *.exe are excluded without any .gitignore', async () => {
    const listed = await walk(treePort(files, false));
    expect(listed.some((p) => p.includes('node_modules') || p.includes('/.git/'))).toBe(false);
    expect(listed).not.toContain('ext.vsix');
    expect(listed).not.toContain('tool/app.exe');
    expect(listed).toContain('repoA/gen/out.ts'); // no readText ⇒ no rules learned
  });

  it('regression: a fixture with dist/ and node_modules/ lists only source', async () => {
    const listed = await walk(treePort({ 'src/a.ts': '', 'dist/a.js': '', 'node_modules/x/i.js': '', 'out/o.js': '' }));
    expect(listed).toEqual(['src/a.ts']);
  });

  it('reports an unreadable .gitignore instead of dropping it silently', async () => {
    const port = { ...treePort({ '.gitignore': 'x\n', 'a.ts': '' }), readText: async () => { throw new Error('EACCES'); } };
    const state = newWalkState();
    for await (const _ of walkKnowledgeTree(port, {}, state)) void _;
    expect(state.unreadable[0]?.path).toBe('.gitignore');
  });
});

describe('createWalkIgnore', () => {
  it('ignores a folder by its contents and a file by its pattern, scoped to the .gitignore folder', async () => {
    const ignore = createWalkIgnore(async () => 'gen/\n*.log\n');
    expect(await ignore.learn('pkg/.gitignore')).toBeUndefined();
    expect(ignore.ignoresDir('pkg/gen')).toBe(true);
    expect(ignore.ignoresFile('pkg/a.log')).toBe(true);
    expect(ignore.ignoresDir('other/gen')).toBe(false);
  });

  it('regression: a plain `foo/` rule prunes foo, but `foo/*` with `!foo/keep` does not (the folder stays walked)', async () => {
    const plain = createWalkIgnore(async () => 'foo/\n');
    await plain.learn('.gitignore');
    expect(plain.ignoresDir('foo')).toBe(true);

    const reincluded = createWalkIgnore(async () => 'foo/*\n!foo/keep\n');
    await reincluded.learn('.gitignore');
    expect(reincluded.ignoresDir('foo')).toBe(false);
    expect(reincluded.ignoresFile('foo/other.ts')).toBe(true);
    expect(reincluded.ignoresFile('foo/keep')).toBe(false);
  });

  it('regression: the walk lists foo/keep when foo/* is ignored and foo/keep re-included', async () => {
    const listed = await walk(treePort({ '.gitignore': 'foo/*\n!foo/keep\n', 'foo/keep': '', 'foo/other.ts': '', 'a.ts': '' }));
    expect(listed).toContain('foo/keep');
    expect(listed).not.toContain('foo/other.ts');
  });

  it('learns nothing from a file that is not an ignore file', async () => {
    const ignore = createWalkIgnore(async () => '*\n');
    await ignore.learn('src/a.ts');
    expect(ignore.ignoresFile('src/a.ts')).toBe(false);
  });
});
