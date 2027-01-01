import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { X509Certificate } from 'node:crypto';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const repo = 'SeanHogg/Builderforce.ai';
const workflow = 'qwen-lifecycle.yml';
const execute = promisify(execFile);
const run = async (cmd, ...args) => {
  const { stdout, stderr } = await execute(cmd, args, {
    encoding: 'utf8', timeout: 120000,
  });
  if (stderr) process.stderr.write(stderr);
  return stdout.trim();
};
const gh = (...args) => run('gh', ...args, '--repo', repo);

export function checkRun(data, sha) {
  if (data.headSha !== sha || data.event !== 'workflow_dispatch' ||
      data.workflowName !== 'Pinned Qwen3 LoRA lifecycle') throw Error('Wrong workflow or commit');
  if (data.status === 'completed' && data.conclusion !== 'success') throw Error('Run ended with ' + data.conclusion);
  return data.status === 'completed';
}

async function start(sha) {
  const branch = await run('git', 'symbolic-ref', '--short', 'HEAD');
  if (await run('git', 'status', '--porcelain', '--untracked-files=normal', '--', '../../../api', '../../../.github')) {
    throw Error('Commit the pilot and workflow changes before running');
  }
  const args = ['workflow', 'run', workflow, '--ref', branch, '-f', 'coding=true', '-f', 'expected=' + sha];
  const path = process.env.BF_CODING_RECIPIENT;
  if (path) {
    const cert = new X509Certificate(await readFile(path));
    if (cert.publicKey.asymmetricKeyType !== 'rsa') throw Error('Expected an RSA recipient');
    args.push('-f', 'recipient=' + cert.raw.toString('base64'));
  }
  const output = await gh(...args);
  console.log(output);
  const id = output.match(/\/actions\/runs\/(\d+)/)?.[1];
  if (!id) throw Error('Check Actions and resume by run ID. Dispatch was attempted.');
  return id;
}

async function main(args) {
  const sha = await run('git', 'rev-parse', 'HEAD');
  console.log('1/4  Qwen3 0.6B coding repair v1 at ' + sha);
  const id = args.length === 0 ? await start(sha) : args[0] === '--resume' && args.length === 2 ? args[1] : '';
  if (!/^\d+$/.test(id)) throw Error('Enter a numeric run ID');
  console.log('2/4  Tracking run ' + id + '. Resume with this ID if interrupted.');
  for (let i = 0; ; i++) {
    if (i >= 220) throw Error('Polling timed out. Check Actions before resuming.');
    const data = JSON.parse(await gh('run', 'view', id, '--json', 'headSha,status,conclusion,event,workflowName,jobs'));
    if (checkRun(data, sha)) {
      if (!data.jobs.some(j => j.steps?.some(s => s.name === 'Score all four coding arms' && s.conclusion === 'success'))) {
        throw Error('No coding comparison in this run. Use the coding task run ID.');
      }
      break;
    }
    console.log(data.jobs.flatMap(j => j.steps || []).find(s => s.status === 'in_progress')?.name || data.status);
    await wait(30000);
  }
  console.log('3/4  Downloading measurements');
  const parent = join(homedir(), '.builderforce', 'research');
  await mkdir(parent, { recursive: true });
  const folder = await mkdtemp(join(parent, 'coding-' + id + '-'));
  await gh('run', 'download', id, '-n', 'qwen-lifecycle-measurements', '-D', folder);
  const report = JSON.parse(await readFile(join(folder, 'coding.json'), 'utf8'));
  console.log('4/4  ' + folder);
  console.table(Object.entries(report.passed).map(([arm, rows]) => ({
    arm, passed: rows.length, tasks: report.tasks, ...report.metrics[arm],
  })));
  console.log('Candidate = adapter with retrieval. Research only. Decision ' + report.codingVerdict);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
