/** The git SideTree binding, pinned: raw lists, batch reads of the before side, honest absence. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gitSideTree } from './gitSideTree.mjs';

const noBlobs = () => { throw new Error('no blob reader expected'); };

test('before and after list RAW paths (no host filtering), one git call per dir set', async () => {
  const calls = [];
  const git = (args) => {
    calls.push(args.join(' '));
    return args[0] === 'ls-tree' ? 'a.ts\0README.md\0dist/x.js\0' : 'a.ts\0b.ts\0img.png\0';
  };
  const tree = gitSideTree({ base: 'HEAD', git, readWorking: async () => '', openBlobs: noBlobs });
  assert.deepEqual(await tree.list('before', ['pkg']), ['a.ts', 'README.md', 'dist/x.js']);
  assert.deepEqual(await tree.list('after', []), ['a.ts', 'b.ts', 'img.png']);
  assert.deepEqual(calls, ['ls-tree -r -z --name-only HEAD -- pkg', 'ls-files -z --cached --others --exclude-standard -- .']);
});

test('regression: the before side is read through ONE batch reader, opened lazily and closed once', async () => {
  const specs = [];
  let opened = 0;
  let closed = 0;
  const openBlobs = () => {
    opened += 1;
    return { read: async (spec) => { specs.push(spec); return `blob of ${spec}`; }, close: () => { closed += 1; } };
  };
  const tree = gitSideTree({ base: 'origin/main', git: () => '', readWorking: async (p) => `new ${p}`, openBlobs });
  assert.equal(opened, 0);
  assert.equal(await tree.read('after', 'a.ts'), 'new a.ts');
  assert.equal(opened, 0);
  assert.equal(await tree.read('before', 'a.ts'), 'blob of origin/main:a.ts');
  assert.equal(await tree.read('before', 'b.ts'), 'blob of origin/main:b.ts');
  tree.close();
  assert.deepEqual([opened, closed], [1, 1]);
  assert.deepEqual(specs, ['origin/main:a.ts', 'origin/main:b.ts']);
});

test('close without any before read opens nothing', () => {
  const tree = gitSideTree({ base: 'HEAD', git: () => '', readWorking: async () => '', openBlobs: noBlobs });
  tree.close();
});

test('a path absent at the ref reads null; a git failure throws and is never read as absence', async () => {
  const missing = gitSideTree({ base: 'HEAD', git: () => '', readWorking: async () => '', openBlobs: () => ({ read: async () => null, close() {} }) });
  assert.equal(await missing.read('before', 'new.ts'), null);
  const broken = gitSideTree({
    base: 'HEAD', git: () => '', readWorking: async () => '', openBlobs: () => ({ read: async () => { throw new Error('git cat-file exited 128'); }, close() {} }),
  });
  await assert.rejects(() => broken.read('before', 'a.ts'), /exited 128/);
});

test('a working-tree file that is gone reads null; any other read failure throws', async () => {
  const gone = Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  const denied = Object.assign(new Error('EACCES'), { code: 'EACCES' });
  const tree = gitSideTree({ base: 'HEAD', git: () => '', readWorking: async (p) => { throw p === 'gone.ts' ? gone : denied; }, openBlobs: noBlobs });
  assert.equal(await tree.read('after', 'gone.ts'), null);
  await assert.rejects(() => tree.read('after', 'locked.ts'), /EACCES/);
});
