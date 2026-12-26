// Runs one `run: |` step of a release workflow as it stands there, so the bench checks what the release checks.
// node run-release-step.mjs <workflow> <job> <step name> [working directory]
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [workflow, job, step, cwd = '.'] = process.argv.slice(2);
const lines = readFileSync(`.github/workflows/${workflow}`, 'utf8').split('\n');
const from = (start, test) => {
  const index = lines.findIndex((line, at) => at >= start && test(line));
  if (index < 0) throw new Error(`${workflow}: ${job} / ${step} not found`);
  return index;
};
const jobAt = from(0, (line) => line === `  ${job}:`);
const stepAt = from(jobAt, (line) => line.trim() === `- name: ${step}`);
const runAt = from(stepAt, (line) => line.trim() === 'run: |');
const indent = lines[runAt].indexOf('run:') + 2;
const body = [];
for (let at = runAt + 1; at < lines.length && (lines[at].trim() === '' || lines[at].startsWith(' '.repeat(indent))); at += 1) body.push(lines[at].slice(indent));
process.exit(spawnSync('bash', ['-eo', 'pipefail', '-c', body.join('\n')], { cwd, stdio: 'inherit' }).status ?? 1);
