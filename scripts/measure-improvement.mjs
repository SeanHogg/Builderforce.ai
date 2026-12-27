/** Cold process wall time, including startup. Run only a trusted, repeatable local workload. */
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const [, , script, ...args] = process.argv;
if (!script || !/\.[cm]?js$/.test(script)) throw new Error('Expected a Node workload file and optional arguments');
const latencyMs = [];
for (let i = 0; i < 7; i++) {
  const start = performance.now();
  const child = spawnSync(process.execPath, [resolve(script), ...args], {
    timeout: 60_000, stdio: ['ignore', 'ignore', 'inherit'],
  });
  if (child.error) throw child.error;
  if (child.status !== 0) throw new Error('Workload failed on sample ' + (i + 1));
  latencyMs.push(performance.now() - start);
}
console.log('BF_METRICS ' + JSON.stringify({ latencyMs }));
