import { spawn } from 'node:child_process';
import { registerGuards, guardReport } from './guardReport.mjs';
import { availableParallelism, totalmem } from 'node:os';
import { pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

/** Execute a trusted owner manifest. Agent requests never supply a manifest path. */
export async function runGuards(manifestPath, cwd = process.cwd()) {
  const manifestDir = dirname(manifestPath);
  const { default: manifest, fileRules = [], checkFileRules } = await import(pathToFileURL(manifestPath).href);

  if (!Array.isArray(manifest) || manifest.length === 0) {
    throw new Error('Expected a non-empty guard manifest in ' + manifestPath);
  }

  const GUARDS = registerGuards(manifest, fileRules);

  // Only host checks and tests run in child processes.
  const LIMIT = Math.max(2, Math.min(8, availableParallelism() - 1));

  /**
   * Heap ceiling for each guard, in MB.
   *
   * Several guards parse the whole source tree with oxc (`scripts/lib/oxcParse.mjs`) and
   * hold each file's ESTree in V8's heap while they walk it, which is memory-hungry over the api tree.
   * This ceiling is headroom for them, not a response to an observed failure of theirs
   * (the OOM that motivated it was the JS `tsc`, since replaced by the native TypeScript 7
   * compiler, which runs outside V8's heap and is not run through this runner). A guard
   * that dies on the heap is indistinguishable from a real finding at the exit code, and a
   * guard that cannot finish trains everyone to ignore it.
   *
   * This is a CEILING, not a reservation — V8 grows into it only as needed, so raising it
   * costs nothing on the guards that never approach it. Scaled to the machine so a smaller
   * one is not told to promise memory it does not have, and skipped entirely when the
   * caller has set NODE_OPTIONS, which would otherwise be silently overridden.
   */
  const HEAP_MB = Math.min(8192, Math.max(4096, Math.floor(totalmem() / 2 / 1024 / 1024)));
  const HEAP_ARGS = process.env.NODE_OPTIONS ? [] : [`--max-old-space-size=${HEAP_MB}`];

  function runGuard({ id: name, file, args }) {
    return new Promise((done) => {
      const startedAt = Date.now();
      const child = spawn(process.execPath, [...HEAP_ARGS, resolve(manifestDir, file), ...args], {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let output = '';
      child.stdout.on('data', (c) => { output += c; });
      child.stderr.on('data', (c) => { output += c; });
      child.on('error', (err) => done({ name, code: 1, ms: Date.now() - startedAt, output: String(err) }));
      child.on('close', (code) => done({ name, code: code ?? 1, ms: Date.now() - startedAt, output }));
    });
  }

  const startedAt = Date.now();
  const batch = GUARDS.flatMap(guard => guard.snapshotRule ?? []);
  const results = [];
  if (batch.length) {
    try {
      results.push(...checkFileRules(batch));
    } catch (error) {
      for (const row of batch) results.push({ name: row.id, code: 1, ms: Date.now() - startedAt, output: String(error) });
    }
  }
  const queue = GUARDS.filter(guard => !guard.snapshotRule);
  for (const { id } of batch) {
    if (!results.some(result => result.name === id)) {
      results.push({ name: id, code: 1, ms: 0, output: 'Missing snapshot rule result' });
    }
  }
  async function worker() {
    for (let next = queue.shift(); next; next = queue.shift()) results.push(await runGuard(next));
  }

  await Promise.all(Array.from({ length: Math.min(LIMIT, GUARDS.length) }, worker));


  // Report in declaration order so the output is stable run to run, not completion-ordered.
  const order = new Map(GUARDS.map(({ id }, i) => [id, i]));
  results.sort((a, b) => order.get(a.name) - order.get(b.name));
  return { results, ...guardReport(results), elapsed: Date.now() - startedAt, concurrency: LIMIT };
}
