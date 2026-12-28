#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const BURNRATE_POLICY_PATH = resolve(here, '..', 'src', 'application', 'migration', 'burnrateCutoverPolicy.json');
export { REQUIRED_CAPABILITIES, REQUIRED_PROVIDERS, validateBurnrateCutoverPolicy } from './lib/burnratePolicyRule.mjs';

export function readBurnrateCutoverPolicy() {
  return JSON.parse(readFileSync(BURNRATE_POLICY_PATH, 'utf8'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  (await import('./fileRules.mjs')).checkOne('check:burnrate-policy');
}
