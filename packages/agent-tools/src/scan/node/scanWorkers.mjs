import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { prepareProjects } from '../projectRules.mjs';

function response(worker) {
  return new Promise((resolve, reject) => {
    worker.once('error', reject);
    const missing = code => reject(new Error('Scan worker exited without results (' + code + ')'));
    worker.once('exit', missing);
    worker.once('message', result => {
      worker.off('exit', missing);
      resolve(result);
    });
  });
}

export function startDelta(texts) {
  const worker = new Worker(new URL('./scanDeltaWorker.mjs', import.meta.url), { workerData: texts });
  const result = response(worker).catch(error => ({ error }));
  return {
    async finish(inputs) {
      worker.postMessage(inputs);
      const delta = await result;
      if (delta.error) throw delta.error;
      return delta;
    },
    close: () => worker.terminate(),
  };
}

// Distribute by source size. Each program stays on its worker. Only compact
// facts, fingerprints and findings cross back to the global reducers.
export async function parallelFacts(texts, repo, jobs, profile, measureHealth) {
  const projects = prepareProjects(texts, () => true);
  const count = Math.min(jobs - 1, Math.max(1, availableParallelism() - 1), 8);
  const parts = Array.from({ length: count }, () => ({ texts: new Map(), plan: new Map(), bytes: 0 }));
  for (const [file, text] of texts) {
    const part = parts.reduce((a, b) => a.bytes <= b.bytes ? a : b);
    part.texts.set(file, text);
    part.bytes += text.length + 1;
    const ids = projects.plan(file);
    if (ids.length) part.plan.set(file, ids);
  }
  const workers = [];
  try {
    const results = await Promise.all(parts.map(part => {
      const worker = new Worker(new URL('./scanWorker.mjs', import.meta.url), {
        workerData: { ...part, profile, contexts: projects.contexts, repo, measureHealth },
      });
      workers.push(worker);
      return response(worker);
    }));
    const remaining = new Set(results.flatMap(r => [...r.remaining]));
    // Preserve the serial collector's order: duplicate candidates first,
    // then any pending syntax-only files, in path order within each group.
    const compare = (a, b) => Number(remaining.has(a)) - Number(remaining.has(b)) || (a < b ? -1 : a > b ? 1 : 0);
    const entries = key => results.flatMap(r => [...r[key]]).sort(([a], [b]) => compare(a, b));
    for (const [file, facts] of entries('facts')) projects.collect(file, facts);
    return {
      health: results.flatMap(r => r.health), // reduceCodeHealth puts the rows in path order
      product: results.flatMap(r => r.product).sort((a, b) => a.file < b.file ? -1 : a.file > b.file ? 1 : 0),
      rows: new Map(results.flatMap(r => [...r.rows])),
      imports: new Map(entries('imports')),
      findings: results.flatMap(r => r.findings).sort((a, b) => compare(a.file, b.file)),
      skipped: results.flatMap(r => r.skipped).sort((a, b) => compare(a.rule, b.rule)),
      errors: results.flatMap(r => r.errors).sort(),
      prints: results.flatMap(r => r.prints).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0),
      finish: projects.finish,
    };
  } finally {
    await Promise.all(workers.map(worker => worker.terminate()));
  }
}
