import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

// A completed workflow may be green even when an advisory job failed.
export function failedJobs(run) {
  return run.jobs.filter(job => !['success', 'skipped', 'neutral'].includes(job.conclusion));
}

// node .github/scripts/check-run.mjs RUN_ID [--capture]
// Capture only job metadata, never logs, credentials or executable test code.
function check(id, option) {
  if (!/^\d+$/.test(id) || (option && option !== '--capture')) {
    throw new Error('Usage: node .github/scripts/check-run.mjs RUN_ID [--capture]');
  }
  const run = JSON.parse(execFileSync('gh', ['run', 'view', id, '--json', 'name,status,conclusion,jobs'],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
  if (run.status !== 'completed') throw new Error('Run is still ' + run.status);
  const failures = failedJobs(run);
  console.log(run.name, id, run.conclusion, 'failed jobs:', failures.length);
  for (const job of failures) {
    console.error(job.name, job.steps.filter(s => s.conclusion === 'failure').map(s => s.name).join(', '));
  }
  if (option && run.conclusion === 'success' && failures.length) {
    const directory = new URL('./masked-runs/', import.meta.url);
    mkdirSync(directory, { recursive: true });
    const fixture = {
      conclusion: run.conclusion,
      expectedFailures: failures.map(job => job.name),
      jobs: run.jobs.map(({ name, conclusion }) => ({ name, conclusion })),
    };
    writeFileSync(new URL(id + '.json', directory), JSON.stringify(fixture, null, 2) + '\n', { flag: 'wx' });
  }
  if (failures.length || run.conclusion !== 'success') process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  check(...process.argv.slice(2));
}
