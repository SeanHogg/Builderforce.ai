/**
 * Builds the stale linked packages so that every stamp is true: the dist it sits in was built, whole, from the inputs it
 * names. Other processes may be building the same packages, and people may be editing their source, while this runs.
 *
 *   - One process at a time builds a package (`crossProcessLock.mjs`). Whoever waited looks again, and does not repeat a
 *     build the other finished. A build whose script was killed still holds the lock until it ends (`linkedBuildLauncher.mjs`).
 *   - The old stamp is removed before a build empties the dist, so a build that fails or is killed leaves nothing certified.
 *   - The inputs are read before the build and after it. When they moved, no stamp is written; the packages are planned
 *     again and rebuilt, at most {@link MAX_ROUNDS} times, and then the run fails naming the files.
 *   - A link's stamp is watched like an input: a link that is not current, or is rebuilt meanwhile, also means another round.
 */
import { spawn } from 'node:child_process';
import { existsSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { acquireLock, livingKeeper } from './crossProcessLock.mjs';
import { createInputReader, movedInputs } from './linkedBuildInputs.mjs';

const LAUNCHER = fileURLToPath(new URL('linkedBuildLauncher.mjs', import.meta.url));
const MAX_ROUNDS = 3;
/** Longer than the slowest package takes to build, on a machine building several. */
const LOCK_WAIT_MS = 20 * 60_000;

const say = (line) => console.log(`[ensure-linked-builds] ${line}`);
const posix = (path) => path.split(sep).join('/');

/** Where a package's build lock is kept: in the repo's git-ignored `node_modules`, outside the dist that a build empties. */
function lockFile(repo, { dir }) {
  const name = posix(relative(realpathSync(repo), realpathSync(dir))).replace(/[^\w.-]+/g, '__');
  return join(repo, 'node_modules', '.cache', 'linked-builds', `${name}.lock`);
}

/** A process that is building a package now, or undefined. A lock that cannot be read is reported: who builds is only a hint. */
export async function builderOf(repo, job) {
  try {
    return await livingKeeper(lockFile(repo, job));
  } catch (error) {
    console.error(`[ensure-linked-builds] ${job.name}: could not tell whether it is being built: ${error.message}`);
    return undefined;
  }
}

/**
 * One `npm run build`, its output buffered so concurrent builds never interleave a line. The launcher's first line is its
 * process id; it builds only after the lock is kept by that process too, so no build ever runs that the lock does not show.
 */
function build(job, lock) {
  say(`${job.name}: building from current inputs`);
  return new Promise((done) => {
    const chunks = [];
    // Through a shell: on Windows the launcher outlives this script only as the shell's child (see the launcher).
    const child = spawn(`"${process.execPath}" "${LAUNCHER}"`, { cwd: job.dir, shell: true });
    const report = (error) => console.error(`[ensure-linked-builds] ${job.name}: could not start the build: ${error.message}`);
    let greeting = '';
    let started = false;
    const greet = async (chunk) => {
      greeting += chunk;
      if (!greeting.includes('\n')) return;
      child.stdout.off('data', greet);
      child.stdout.on('data', (output) => chunks.push(output));
      try {
        // With FORCE_COLOR set (Playwright sets it for its workers) `console.log` colours the number.
        const line = stripVTControlCharacters(greeting.split('\n')[0]).trim();
        if (!/^[1-9]\d*$/.test(line)) throw new Error(`its launcher said "${line}" where its process id belongs`);
        await lock.keepWith(Number(line));
        started = true;
        child.stdin.write('build\n');
      } catch (error) {
        report(error);
        child.stdin.end(); // the launcher leaves without building
      }
    };
    child.stdout.on('data', greet);
    child.stdin.on('error', report);
    child.stderr.on('data', (chunk) => chunks.push(chunk));
    let finished = false;
    const finish = (status) => {
      if (finished) return; // `error` and `close` can both fire for one child
      finished = true;
      const text = Buffer.concat(chunks).toString('utf8').replace(/\s+$/, '');
      const ok = started && status === 0;
      if (text) (ok ? console.log : console.error)(text.split('\n').map((line) => `[${job.name}] ${line}`).join('\n'));
      done(ok);
    };
    child.on('error', (error) => {
      report(error);
      finish(1);
    });
    child.on('close', finish);
  });
}

/** Build one package under its lock. @returns {Promise<{ status: 'built' | 'current' | 'moved' | 'failed', moved?: string[] }>} */
async function buildLocked(repo, job, lock, reader) {
  const stamps = job.links.map((link) => link.stamp);
  const look = (from) => from.snapshot(job.dir, job.manifest, stamps);
  const before = look(reader);
  if (job.isCurrent(before.digest)) return { status: 'current' };
  const unready = job.links.filter((link) => !link.isCurrent(reader.digest(link.dir, link.manifest)));
  if (unready.length) return { status: 'moved', moved: unready.map((link) => posix(relative(repo, link.stamp))) };

  rmSync(job.stamp, { force: true });
  const ok = (await build(job, lock)) && job.complete();
  const moved = movedInputs(before, look(createInputReader(repo)));
  if (moved.length) return { status: 'moved', moved };
  if (!ok) return { status: 'failed' };
  writeFileSync(job.stamp, `${before.digest}\n`);
  return { status: 'built' };
}

async function buildOne(repo, job, levelReader) {
  try {
    if (!existsSync(join(repo, 'node_modules'))) throw new Error(`${repo} has no node_modules: install first`);
    let reader = levelReader;
    const lock = await acquireLock(lockFile(repo, job), {
      waitMs: LOCK_WAIT_MS,
      onWait: (pid) => {
        reader = undefined; // what was read before the wait may be old by now
        say(`${job.name}: waiting for process ${pid}, which is building it`);
      },
    });
    try {
      return await buildLocked(repo, job, lock, reader ?? createInputReader(repo));
    } finally {
      await lock.release();
    }
  } catch (error) {
    console.error(`[ensure-linked-builds] ${job.name}: ${error.message}`);
    return { status: 'failed' };
  }
}

/**
 * The builds of one level, at most `limit` at a time; a failure never stops its siblings. Those that start at once share
 * `reader`. One that starts after another build looks for itself: people edit while builds run.
 */
async function runLevel(repo, jobs, limit, reader, record) {
  let next = 0;
  const worker = async () => {
    for (let shared = reader; next < jobs.length; shared = undefined) {
      const job = jobs[next++];
      record(job, await buildOne(repo, job, shared));
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
}

/**
 * Build what `plan` finds stale, level by level, planning again while inputs move.
 *
 * @param {string} repo
 * @param {(reader: ReturnType<typeof createInputReader>) => import('./linkedBuildPlan.mjs').BuiltPackage[][]} plan
 *   Called once a round, with a new reader.
 * @param {number} limit  Builds at a time.
 * @returns {Promise<{ rebuilt: string[], failed: string[], unsettled: Map<string, string[]> }>}
 *   `unsettled`: package → the files that moved during its last build, when the rounds ran out.
 */
export async function buildStale(repo, plan, limit) {
  const rebuilt = new Set();
  for (let round = 1; ; round++) {
    const failed = [];
    const unsettled = new Map();
    let reader = createInputReader(repo);
    for (const jobs of plan(reader)) {
      if (!jobs?.length) continue;
      // A level with a failed or moved package leaves its dependants without a good dist to build against: stop here.
      if (failed.length || unsettled.size) break;
      reader ??= createInputReader(repo);
      await runLevel(repo, jobs, limit, reader, (job, { status, moved }) => {
        if (status === 'built') rebuilt.add(job.name);
        if (status === 'failed') failed.push(job.name);
        if (status === 'moved') unsettled.set(job.name, moved);
        if (status === 'current') say(`${job.name}: another process has just built it`);
      });
      reader = undefined; // the next level starts after builds, and looks again
    }
    if (failed.length || !unsettled.size || round === MAX_ROUNDS) return { rebuilt: [...rebuilt], failed, unsettled };
    for (const [name, files] of unsettled) say(`${name}: changed while it was being built, building it again: ${files.join(', ')}`);
  }
}
