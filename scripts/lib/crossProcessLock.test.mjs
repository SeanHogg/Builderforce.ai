/** `acquireLock` (plain node:test): one holder at a time, a dead holder's lock taken over once, and no endless wait. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs, { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { acquireLock, livingKeeper, LockTimeoutError, readHolder } from './crossProcessLock.mjs';

const DEAD = 999_999_999;
const isAlive = (pid) => pid !== DEAD;

function lockPath(t) {
  const dir = mkdtempSync(join(tmpdir(), 'process-lock-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, file: join(dir, 'a.lock') };
}

test('a free lock is taken, names its holder, and leaves nothing behind when released', async (t) => {
  const { dir, file } = lockPath(t);
  const lock = await acquireLock(file, { waitMs: 0 });
  assert.equal(readHolder(file).pid, process.pid);
  await lock.release();
  assert.deepEqual(readdirSync(dir), []);
});

test('regression: a live holder is waited for, and the lock is had once it is released', async (t) => {
  const { file } = lockPath(t);
  const first = await acquireLock(file, { waitMs: 0 });
  const waits = [];
  let polls = 0;
  const second = await acquireLock(file, {
    waitMs: 1000, now: () => 0, onWait: (pid) => waits.push(pid),
    sleep: async () => { if (++polls === 3) await first.release(); },
  });
  assert.equal(polls, 3);
  assert.deepEqual(waits, [process.pid]);
  await second.release();
});

test('regression: the wait for a live holder is bounded, and its error names the process and the file', async (t) => {
  const { file } = lockPath(t);
  const held = await acquireLock(file, { waitMs: 0 });
  let clock = 0;
  await assert.rejects(
    acquireLock(file, { waitMs: 1000, pollMs: 200, now: () => clock, sleep: async (ms) => { clock += ms; } }),
    (error) => error instanceof LockTimeoutError && error.message.includes(String(process.pid)) && error.message.includes(file),
  );
  assert.equal(clock, 1000);
  assert.equal(readHolder(file).pid, process.pid, 'the holder keeps its lock');
  await held.release();
});

test('regression: the lock of a process that has exited is taken over', async (t) => {
  const { dir, file } = lockPath(t);
  const { pid } = spawnSync(process.execPath, ['-e', '']);
  writeFileSync(file, `${pid} gone`);
  const lock = await acquireLock(file, { waitMs: 0 });
  assert.equal(readHolder(file).pid, process.pid);
  await lock.release();
  assert.deepEqual(readdirSync(dir), []);
});

test('regression: a damaged lock file is taken over', async (t) => {
  const { file } = lockPath(t);
  writeFileSync(file, '\0\0\0');
  await (await acquireLock(file, { waitMs: 0 })).release();
  assert.equal(existsSync(file), false);
});

test('regression: a waiter slow to act on a dead holder does not remove the lock of the process that took over', async (t) => {
  const { file } = lockPath(t);
  writeFileSync(file, `${DEAD} gone`);
  let raced = false;
  await assert.rejects(acquireLock(file, {
    waitMs: 0,
    isAlive(pid) {
      // Between reading the dead holder and acting on it, another process takes over.
      if (pid === DEAD && !raced) {
        raced = true;
        writeFileSync(file, `${process.pid} successor`);
      }
      return isAlive(pid);
    },
  }), LockTimeoutError);
  assert.equal(readFileSync(file, 'utf8'), `${process.pid} successor`);
});

test('regression: a waiter that died while removing a dead lock does not keep it for ever', async (t) => {
  const { dir, file } = lockPath(t);
  writeFileSync(file, `${DEAD} gone`);
  writeFileSync(`${file}.reap-gone`, `${DEAD} reaper`);
  const lock = await acquireLock(file, { waitMs: 1000, now: () => 0, sleep: async () => {}, isAlive });
  await lock.release();
  assert.deepEqual(readdirSync(dir), []);
});

/** Make `fs[method]` fail with EPERM for the next `times` calls on a path that matches, as a Windows virus scanner does. */
function blocked(t, method, pattern, times) {
  const real = fs[method];
  let left = times;
  const mock = t.mock.method(fs, method, (path, ...rest) => {
    if (left > 0 && pattern.test(path)) {
      left -= 1;
      throw Object.assign(new Error(`EPERM: ${path}`), { code: 'EPERM' });
    }
    return real(path, ...rest);
  });
  syncBuiltinESMExports(); // named imports of node:fs see the mock, and then the real one again
  t.after(() => {
    mock.mock.restore();
    syncBuiltinESMExports();
  });
  return { left: () => left };
}

const patient = { waitMs: 1000, now: () => 0, sleep: async () => {}, isAlive };

test('regression: a claim on a dead lock that cannot be removed at once is removed, and blocks nobody', async (t) => {
  const { dir, file } = lockPath(t);
  writeFileSync(file, `${DEAD} gone`);
  const block = blocked(t, 'unlinkSync', /\.reap-gone$/, 3);
  const lock = await acquireLock(file, patient);
  assert.equal(block.left(), 0);
  await lock.release();
  assert.deepEqual(readdirSync(dir), []);
});

test('regression: a draft that cannot be removed at once does not hide from the holder that it has the lock', async (t) => {
  const { dir, file } = lockPath(t);
  const block = blocked(t, 'unlinkSync', /\.lock\.[\w-]+$/, 3);
  const lock = await acquireLock(file, { ...patient, waitMs: 0 });
  assert.equal(block.left(), 0);
  await lock.release();
  assert.deepEqual(readdirSync(dir), []);
});

test('regression: a lock that cannot be freed at once is freed', async (t) => {
  const { dir, file } = lockPath(t);
  const lock = await acquireLock(file, patient);
  const block = blocked(t, 'unlinkSync', /\.lock$/, 3);
  await lock.release();
  assert.equal(block.left(), 0);
  assert.deepEqual(readdirSync(dir), []);
});

test('regression: asking who keeps a lock outlasts a moment in which the file cannot be read', async (t) => {
  const { file } = lockPath(t);
  const lock = await acquireLock(file, patient);
  const block = blocked(t, 'readFileSync', /\.lock$/, 3);
  assert.equal(await livingKeeper(file, patient), process.pid);
  assert.equal(block.left(), 0);
  await lock.release();
  assert.equal(await livingKeeper(file, patient), undefined);
});

test('regression: of two waiters on one dead lock, one at a time has it, and no claim is left', async (t) => {
  const { dir, file } = lockPath(t);
  writeFileSync(file, `${DEAD} gone`);
  let holding = 0;
  const order = [];
  const contend = async (name) => {
    const lock = await acquireLock(file, { ...patient, sleep: () => new Promise(setImmediate) });
    holding += 1;
    order.push(`${name} in`);
    assert.equal(holding, 1);
    await new Promise(setImmediate); // the other one polls meanwhile
    assert.equal(readHolder(file).pid, process.pid);
    holding -= 1;
    order.push(`${name} out`);
    await lock.release();
  };
  await Promise.all([contend('a'), contend('b')]);
  assert.equal(order.length, 4);
  assert.equal(order[0].slice(2), 'in');
  assert.equal(order[1], order[0].replace('in', 'out'));
  assert.deepEqual(readdirSync(dir), []);
});

test('regression: a lock is held while a process it is kept with exists, though the one that took it is gone', async (t) => {
  const { dir, file } = lockPath(t);
  const KEEPER = 999_999_998;
  const lock = await acquireLock(file, { waitMs: 0 });
  const { token } = readHolder(file);
  await lock.keepWith(KEEPER);
  assert.deepEqual(readHolder(file).keepers, [process.pid, KEEPER]);
  assert.equal(readHolder(file).token, token);
  assert.equal(readdirSync(dir).length, 1, 'no draft is left');

  const living = new Set([KEEPER]);
  const waits = [];
  const options = { onWait: (pid) => waits.push(pid), isAlive: (pid) => living.has(pid) };
  await assert.rejects(acquireLock(file, { ...options, waitMs: 0 }), new RegExp(`process ${KEEPER}`));
  const next = await acquireLock(file, { ...options, waitMs: 1000, now: () => 0, sleep: async () => living.clear() });
  assert.deepEqual(waits, [KEEPER, KEEPER]);
  assert.notEqual(readHolder(file).token, token);
  await next.release();
  assert.deepEqual(readdirSync(dir), []);
});

test('regression: a lock is not kept with something that is no process id, and stays as it was', async (t) => {
  const { dir, file } = lockPath(t);
  const lock = await acquireLock(file, { waitMs: 0 });
  const before = readFileSync(file, 'utf8');
  for (const pid of [Number.NaN, 0, -1, 1.5, Number.POSITIVE_INFINITY, '12', undefined]) {
    await assert.rejects(lock.keepWith(pid), /not a process id/, String(pid));
    assert.equal(readFileSync(file, 'utf8'), before);
  }
  await lock.release();
  assert.deepEqual(readdirSync(dir), []);
});

test('regression: a holder that has lost its lock cannot write itself back into it', async (t) => {
  const { dir, file } = lockPath(t);
  const lock = await acquireLock(file, { waitMs: 0 });
  writeFileSync(file, `${process.pid} successor`);
  await assert.rejects(lock.keepWith(process.pid), /removed or taken/);
  assert.equal(readFileSync(file, 'utf8'), `${process.pid} successor`);
  assert.equal(readdirSync(dir).length, 1);
});

test('regression: releasing a lock another process holds by now leaves it alone', async (t) => {
  const { file } = lockPath(t);
  const lock = await acquireLock(file, { waitMs: 0 });
  writeFileSync(file, `${process.pid} successor`);
  t.mock.method(console, 'error', () => {});
  await lock.release();
  assert.equal(readFileSync(file, 'utf8'), `${process.pid} successor`);
  assert.equal(console.error.mock.callCount(), 1);
});
