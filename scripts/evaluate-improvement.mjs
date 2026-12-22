// Read observed metrics from stdin. Exit 0 on acceptance, 1 on repair, 2 on exhausted or missing evidence.
import { readFileSync } from 'node:fs';
import { rerunWithTsx } from './lib/rerunWithTsx.mjs';

rerunWithTsx(import.meta.url);
const { evaluateImprovement } = await import('../packages/code/src/measure/improvement.ts');
try {
  const { metrics, remaining } = JSON.parse(readFileSync(0, 'utf8'));
  const result = evaluateImprovement(metrics, remaining);
  console.log(JSON.stringify(result));
  process.exitCode = result.next === 'accept' ? 0 : result.next === 'repair' ? 1 : 2;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
