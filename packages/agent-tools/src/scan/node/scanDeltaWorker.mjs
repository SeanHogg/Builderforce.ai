import { parentPort, workerData } from 'node:worker_threads';
import { scanRepository, repoRules } from '../engine.ts';
import { defaultDimensionRegistry } from '../../run-delta/registry/dimensions.ts';

const inputs = new Promise(resolve => parentPort.once('message', resolve));
const rules = repoRules(defaultDimensionRegistry().rules).map(rule => rule.id);
const delta = await scanRepository(workerData, rules, undefined,
  async side => (await inputs)[side], inputs.then(data => data.facts));
parentPort.postMessage({ dimensions: delta.dimensions });
