/** Local CLI. Explicit filenames are read as data. No workload is launched. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rerunWithTsx } from '../../../../../scripts/lib/rerunWithTsx.mjs';

const repoRoot = fileURLToPath(new URL('../../../../../', import.meta.url));
process.env.TSX_TSCONFIG_PATH ??= resolve(repoRoot, 'packages/agent-tools/tsconfig.json');
process.env.PROFILE_CWD ??= process.cwd();
rerunWithTsx(import.meta.url, { repoRoot });
const { profileReport } = await import('../cpuProfileReport.ts');
const [profile, before, extra] = process.argv.slice(2);
function load(path) {
  if (!path?.endsWith('.cpuprofile')) throw new Error('Expected a .cpuprofile file');
  return JSON.parse(readFileSync(resolve(process.env.PROFILE_CWD, path), 'utf8'));
}
try {
  if (!profile || extra) throw new Error('Unexpected arguments');
  console.log(JSON.stringify(profileReport(load(profile), before ? load(before) : undefined), null, 2));
} catch {
  console.error('Expected a valid V8 profile. Usage: node analyzeCpuProfile.mjs current.cpuprofile [before.cpuprofile]');
  process.exitCode = 1;
}
