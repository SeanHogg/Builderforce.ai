/** Explicit, trusted fixtures only. Static repository scans never execute project code. */
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runtimeFindings } from '../runtimePerformance.mjs';
export { runtimeFindings, runtimePerformanceRules } from '../runtimePerformance.mjs';

// Only numeric-length constructors during the synchronous operation count.
// Existing buffer views, fixture setup and result assertions are excluded.
async function measure({ run, verify }) {
  let bytes = 0, steps = 0, result;
  const originals = new Map();
  try {
    for (const name of Object.getOwnPropertyNames(globalThis)) {
      const ctor = Object.getOwnPropertyDescriptor(globalThis, name)?.value;
      if (typeof ctor !== 'function' || !ctor.BYTES_PER_ELEMENT) continue;
      originals.set(name, ctor);
      globalThis[name] = new Proxy(ctor, {
        construct(target, args, newTarget) {
          const array = Reflect.construct(target, args, newTarget);
          if (typeof args[0] === 'number') bytes += array.byteLength;
          return array;
        },
      });
    }
    const iterator = run();
    result = iterator.next();
    while (!result.done) {
      if (typeof result.then === 'function') throw new TypeError('Expected a synchronous iterator');
      steps++;
      result = iterator.next();
    }
  } finally {
    for (const [name, ctor] of originals) globalThis[name] = ctor;
  }
  await verify(result.value);
  return { bytes, steps };
}

async function probe(fixture) {
  const { startup, queries = [] } = await import(pathToFileURL(fixture).href);
  if (!startup && !queries.length) throw new Error('Empty runtime fixture');
  const metrics = { queries: [] };
  if (startup) {
    const files = new Set();
    const hook = registerHooks({
      load(url, context, next) {
        if (url.startsWith('file:')) files.add(url);
        return next(url, context);
      },
    });
    try {
      await startup.run();
    } finally {
      hook.deregister();
    }
    metrics.startup = { name: startup.name, modules: files.size, limit: startup.limit };
  }
  for (const { name, prepare, small, large } of queries) {
    if (!Number.isSafeInteger(small) || !Number.isSafeInteger(large) || small < 0 || small >= large) {
      throw new RangeError('Expected increasing sizes for ' + name);
    }
    metrics.queries.push({ name, small: await measure(await prepare(small)), large: await measure(await prepare(large)) });
  }
  return metrics;
}

/** A new module cache per scan. Keep fixture logging separate from the report. */
export function scanRuntimePerformance(fixture) {
  if (!fixture) throw new TypeError('Expected a trusted runtime fixture path');
  const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--probe', fixture], {
    stdio: ['ignore', 'inherit', 'inherit', 'pipe'], encoding: 'utf8',
  });
  if (child.error) throw child.error;
  if (child.status !== 0) throw new Error('Runtime fixture failed: ' + fixture);
  const metrics = JSON.parse(child.output[3]);
  const findings = runtimeFindings(metrics, fixture);
  return { metrics, findings, total: findings.length };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv[2] === '--probe') {
    writeFileSync(3, JSON.stringify(await probe(process.argv[3])));
  } else {
    const report = scanRuntimePerformance(process.argv[2]);
    console.log(JSON.stringify(report));
    if (report.total) process.exitCode = 1;
  }
}
