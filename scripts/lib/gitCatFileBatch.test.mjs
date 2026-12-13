/** The `git cat-file --batch` reader's protocol handling, against a fake process. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { openCatFileBatch } from './gitCatFileBatch.mjs';

function fakeGit() {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stdin = Object.assign(new PassThrough(), {});
  const written = [];
  child.stdin.on('data', (chunk) => written.push(chunk.toString()));
  return { child, written, spawnProcess: () => child };
}

const oid = 'a'.repeat(40);
const answer = (text) => `${oid} blob ${Buffer.byteLength(text)}\n${text}\n`;

test('regression: many reads go through ONE process, answered in order, with multi-byte text sized in bytes', async () => {
  const fake = fakeGit();
  let spawned = 0;
  const batch = openCatFileBatch({ spawnProcess: (...a) => { spawned += 1; return fake.spawnProcess(...a); } });
  const first = batch.read('HEAD:a.ts');
  const second = batch.read('HEAD:b.ts');
  const third = batch.read('HEAD:c.ts');
  fake.child.stdout.write(answer('const é = 1;\n'));
  fake.child.stdout.write(`HEAD:b.ts missing\n`);
  fake.child.stdout.write(answer('x'));
  assert.equal(await first, 'const é = 1;\n');
  assert.equal(await second, null);
  assert.equal(await third, 'x');
  assert.equal(spawned, 1);
  assert.deepEqual(fake.written.join('').split('\n').filter(Boolean), ['HEAD:a.ts', 'HEAD:b.ts', 'HEAD:c.ts']);
});

test('a blob split across chunks is reassembled', async () => {
  const fake = fakeGit();
  const batch = openCatFileBatch({ spawnProcess: fake.spawnProcess });
  const read = batch.read('HEAD:a.ts');
  const whole = Buffer.from(answer('hello world'));
  fake.child.stdout.write(whole.subarray(0, 5));
  fake.child.stdout.write(whole.subarray(5, 50));
  fake.child.stdout.write(whole.subarray(50));
  assert.equal(await read, 'hello world');
});

test('a git that dies with reads pending rejects them: never "absent"', async () => {
  const fake = fakeGit();
  const batch = openCatFileBatch({ spawnProcess: fake.spawnProcess });
  const read = batch.read('HEAD:a.ts');
  fake.child.emit('close', 128);
  await assert.rejects(() => read, /exited 128/);
  await assert.rejects(() => batch.read('HEAD:b.ts'), /exited 128/);
});

test('an unreadable answer rejects the read', async () => {
  const fake = fakeGit();
  const batch = openCatFileBatch({ spawnProcess: fake.spawnProcess });
  const read = batch.read('HEAD:a.ts');
  fake.child.stdout.write('fatal: nonsense\n');
  await assert.rejects(() => read, /nonsense/);
});

test('regression: a git that dies says why: its stderr is in the rejection', async () => {
  const fake = fakeGit();
  fake.child.stderr = new PassThrough();
  const batch = openCatFileBatch({ spawnProcess: fake.spawnProcess });
  const read = batch.read('HEAD:a.ts');
  fake.child.stderr.write('fatal: not a git repository\n');
  await new Promise((resolve) => setImmediate(resolve));
  fake.child.emit('close', 128);
  await assert.rejects(() => read, /exited 128.*fatal: not a git repository/);
});
