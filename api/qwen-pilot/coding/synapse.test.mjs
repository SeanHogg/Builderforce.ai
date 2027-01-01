import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkRun } from './synapse.mjs';

test('Synapse only accepts the selected revision and a successful manual comparison', () => {
  const data = { event: 'workflow_dispatch', headSha: 'chosen', status: 'completed',
    conclusion: 'success', workflowName: 'Pinned Qwen3 LoRA lifecycle' };
  assert.equal(checkRun(data, 'chosen'), true);
  assert.equal(checkRun({ ...data, status: 'queued' }, 'chosen'), false);
  for (const change of [{ headSha: 'other' }, { event: 'push' }, { workflowName: 'other' },
    { conclusion: 'failure' }, { conclusion: 'skipped' }]) {
    assert.throws(() => checkRun({ ...data, ...change }, 'chosen'));
  }
});

test('Synapse starts only on request and resume stays separate', () => {
  const workspace = JSON.parse(readFileSync(new URL('Coding.code-workspace', import.meta.url)));
  const [start, resume] = workspace.tasks.tasks;
  for (const task of [start, resume]) {
    assert.equal(task.type, 'process');
    assert.equal(task.command, 'node');
    assert.equal(task.runOptions, undefined);
  }
  assert.deepEqual(start.args, ['${workspaceFolder:coding}/synapse.mjs']);
  assert.deepEqual(resume.args, [...start.args, '--resume', '${input:runId}']);
});
