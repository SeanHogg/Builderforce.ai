/**
 * A lock file that lets one process at a time do something, and that a crashed holder never keeps.
 *
 * The file names its keepers: the process that took the lock and, once it says so (`keepWith`), a process it started that
 * may outlive it. The lock is held while ANY of them exists, so work that goes on after its starter was killed still holds
 * it, and is dead when none does.
 *
 * The file appears complete: it is written under a name of its own and then hard-linked to the lock's name, which fails
 * when that name exists. So a reader never sees a lock that has no holder in it yet and mistakes it for a dead one. A
 * keeper is added the same way, by renaming a complete file over the lock; the token in it, which says whose lock it is,
 * stays.
 *
 * A dead lock is removed by ONE waiter: the one holding a second lock (the claim) named after that dead holder. It looks
 * again before it removes anything, so a waiter that was slow to act on a dead holder cannot remove the lock of the
 * process that has taken over since.
 *
 * A dead keeper's process id may have been given to an unrelated process. That lock looks held, so the wait ends in
 * {@link LockTimeoutError}, which names the file and the process.
 */
import { randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

/** What Windows answers for a file another process is removing or scanning at that moment. */
const PASSING = new Set(['EPERM', 'EACCES', 'EBUSY']);
/** How many times in a row such an answer is taken as passing before it is reported as the real error. */
const PASSING_LIMIT = 25;
const POLL_MS = 200;

export class LockTimeoutError extends Error {}

/** `action()`, tried again while its error is a {@link PASSING} one. The first try is made at once. */
async function patiently(action, { sleep = delay, pollMs = POLL_MS } = {}) {
  for (let passing = 0; ; passing++) {
    try {
      return action();
    } catch (error) {
      if (!PASSING.has(error.code) || passing >= PASSING_LIMIT) throw error;
    }
    await sleep(pollMs);
  }
}

/** Whether process `pid` exists. Signal 0 only asks: ESRCH is "no", and EPERM is a process of another user. */
function processExists(pid) {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    if (error.code === 'ESRCH') return false;
    if (error.code === 'EPERM') return true;
    throw error;
  }
}

/**
 * The holder of the lock at `file`, or undefined when it is free. `pid` took the lock; `keepers` are all the processes
 * that keep it, that one first (none when the file is damaged).
 */
export function readHolder(file) {
  let raw;
  try {
    raw = readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
  const [, pids, token] = /^(\d+(?:,\d+)*) ([\w-]+)$/.exec(raw) ?? [];
  const keepers = pids ? pids.split(',').map(Number) : [];
  return { pid: keepers[0], keepers, token: token ?? 'damaged', raw };
}

/** A process that keeps the lock at `file` now, or undefined when it is free or dead. */
export async function livingKeeper(file, pace) {
  return (await patiently(() => readHolder(file), pace))?.keepers.find(processExists);
}

/**
 * Remove a file only this process uses. One that stays is reported, not thrown: what it was for is done, and throwing
 * would hide from the caller that it holds the lock.
 */
async function discard(file, pace) {
  try {
    await patiently(() => unlinkSync(file), pace);
  } catch (error) {
    if (error.code !== 'ENOENT') console.error(`[lock] could not remove ${file}: ${error.message}`);
  }
}

/** Write a complete lock file beside `file`, for `publish` to put in its place in one step. */
async function withDraft(file, keepers, token, pace, publish) {
  const draft = `${file}.${token}`;
  try {
    writeFileSync(draft, `${keepers.join(',')} ${token}`);
    return await publish(draft);
  } finally {
    await discard(draft, pace);
  }
}

/** Create the lock at `file`: false when it already exists. */
function take(file, token, pace) {
  return withDraft(file, [process.pid], token, pace, (draft) => {
    try {
      linkSync(draft, file);
      return true;
    } catch (error) {
      if (error.code === 'EEXIST') return false;
      throw error;
    }
  });
}

/** Remove the lock of `dead`, unless another waiter is doing so or has done so. */
async function reap(file, dead, isDead, pace) {
  const claim = `${file}.reap-${dead.token}`;
  if (!await take(claim, randomUUID(), pace)) {
    const other = readHolder(claim);
    if (other && isDead(other)) await reap(claim, other, isDead, pace);
    return;
  }
  try {
    if (readHolder(file)?.raw === dead.raw) unlinkSync(file);
  } finally {
    await discard(claim, pace); // while it stays, nobody else can remove this dead lock
  }
}

/**
 * Add `pid` to the lock's keepers. Its own process is alive, so no waiter touches the file between the look and the
 * rename. Throws when the lock is no longer this holder's (someone deleted the file), and, leaving the lock as it is, when
 * `pid` is no process id: written down, it would make the lock read as damaged, and so as free to take.
 */
async function keepWith(file, token, pid, pace) {
  if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error(`${file} cannot be kept with ${pid}: that is not a process id`);
  const holder = await patiently(() => readHolder(file), pace);
  if (holder?.token !== token) throw new Error(`${file} was removed or taken while this process held it`);
  await withDraft(file, [...holder.keepers, pid], token, pace, (draft) => patiently(() => renameSync(draft, file), pace));
}

/**
 * Take the lock at `file`, waiting at most `waitMs` while a process keeps it.
 *
 * @param {string} file
 * @param {{ waitMs: number, pollMs?: number, onWait?: (pid: number) => void, isAlive?: (pid: number) => boolean,
 *   now?: () => number, sleep?: (ms: number) => Promise<unknown> }} options
 *   `onWait` is called once per holder waited for, with a living process that keeps its lock.
 * @returns {Promise<{ keepWith(pid: number): Promise<void>, release(): Promise<void> }>}
 *   `keepWith`: from when it settles, the lock is held while process `pid` exists, even if this one does not.
 */
export async function acquireLock(file, { waitMs, pollMs = POLL_MS, onWait = () => {}, isAlive = processExists, now = Date.now, sleep = delay }) {
  const pace = { sleep, pollMs };
  const isDead = ({ keepers }) => !keepers.some(isAlive);
  const token = randomUUID();
  const deadline = now() + waitMs;
  let waitedFor;
  let keeper;
  let passing = 0;
  mkdirSync(dirname(file), { recursive: true });
  for (;;) {
    try {
      let holder = readHolder(file);
      if (holder && isDead(holder)) {
        await reap(file, holder, isDead, pace);
        holder = readHolder(file);
      }
      if (!holder && await take(file, token, pace)) {
        return { keepWith: (pid) => keepWith(file, token, pid, pace), release: () => release(file, token, pace) };
      }
      passing = 0;
      keeper = holder?.keepers.find(isAlive) ?? keeper;
      if (holder && holder.token !== waitedFor && !isDead(holder)) {
        waitedFor = holder.token;
        onWait(keeper);
      }
    } catch (error) {
      if (!PASSING.has(error.code) || ++passing > PASSING_LIMIT) throw error;
    }
    if (now() >= deadline) {
      throw new LockTimeoutError(`gave up after ${Math.round(waitMs / 1000)}s waiting for process ${keeper ?? 'unknown'}, which keeps ${file}`
        + ' - if that process has nothing to do with this lock (its id was used again), delete the file');
    }
    await sleep(pollMs);
  }
}

/** Free the lock if it is still this holder's. A failure is reported, not thrown: what the lock guarded is done, and the lock dies with its keepers. */
async function release(file, token, pace) {
  try {
    await patiently(() => {
      if (readHolder(file)?.token === token) unlinkSync(file);
      else console.error(`[lock] ${file} was removed or taken while this process held it`);
    }, pace);
  } catch (error) {
    console.error(`[lock] could not free ${file}: ${error.message}`);
  }
}
