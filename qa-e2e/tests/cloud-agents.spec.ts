import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { apiUrl, login } from '../src/bf';

const terminal = ['completed', 'no_changes', 'failed', 'cancelled'];
const poll = { timeout: 4 * 60_000, intervals: [500, 1000, 2000] };
const deadlineMs = 120_000;

interface Execution {
  id: number;
  status: string;
  payload: string | null;
  cloudAgentRef: string | null;
}
interface Trace {
  execution: Execution;
  trace: {
    source: string;
    toolEvents: Array<{ toolName: string; args: unknown; result: string | null }>;
    messages: Array<{ role: string; text: string }>;
    usageSnapshots: Array<{ executionId: number; cloudAgentRef: string; inputTokens: number; outputTokens: number }>;
    cost: { totalTokens: number; requests: number };
  };
}

function setting(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing ${name} for the dedicated cloud acceptance fixture`);
  return value;
}

function object(value: unknown): Record<string, unknown> {
  const decoded: unknown = typeof value === 'string' ? JSON.parse(value) : value;
  return decoded && typeof decoded === 'object' ? decoded as Record<string, unknown> : {};
}

for (const variant of ['steer', 'no-repository', 'cancel'] as const) {
  test(`cloud agents: ${variant}`, async ({}, info) => {
    setting('BF_API_URL');
    const projectId = Number(setting(variant === 'no-repository' ? 'BF_CLOUD_QA_NO_REPO_PROJECT_ID' : 'BF_CLOUD_QA_REPO_PROJECT_ID'));
    expect(Number.isSafeInteger(projectId) && projectId > 0).toBe(true);
    const agentRef = setting('BF_CLOUD_QA_AGENT_REF');
    const repo = variant === 'no-repository' ? null : setting('BF_CLOUD_QA_GITHUB_REPO');
    const githubToken = repo ? setting('BF_CLOUD_QA_GITHUB_TOKEN') : '';
    if (repo && !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Expected a disposable GitHub owner/repo fixture');
    const { tenantToken } = await login();
    const request = async <T>(path: string, method = 'GET', body?: unknown): Promise<T> => {
      const res = await fetch(`${apiUrl()}${path}`, {
        method,
        headers: { Authorization: `Bearer ${tenantToken}`, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status}`);
      return res.status === 204 ? undefined as T : await res.json() as T;
    };
    const github = async (path: string, method = 'GET', body?: unknown) => {
      const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
        method,
        headers: { Authorization: `Bearer ${githubToken}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok && !(method === 'DELETE' && res.status === 404)) throw new Error(`Fixture GitHub ${method}: HTTP ${res.status}`);
      return res;
    };

    const runTag = randomUUID();
    const path = `cloud-agent-qa-${runTag}.txt`;
    const instructions = variant === 'no-repository'
      ? 'Return the word READY as the entire deliverable. Make no file changes.'
      : variant === 'cancel'
        ? 'Run the foreground shell command sleep 60 first. Make no file changes.'
        : `Create only ${path} with the text "initial". Then run the foreground command sleep 30 before finishing. If the operator sends a live directive, apply it before finishing.`;
    const task = await request<{ id: number }>('/api/tasks', 'POST', {
      projectId, title: `Cloud agent QA ${runTag}`, description: instructions,
    });
    const executions: number[] = [];
    const executionUrl = (id: number) => `/api/runtime/executions/${id}`;
    const trace = (id: number) => request<Trace>(`${executionUrl(id)}/trace`);
    const waitForEnd = async (id: number) => {
      await expect.poll(async () => terminal.includes((await trace(id)).execution.status), poll).toBe(true);
      return trace(id);
    };
    const artifact = (name: string, value: unknown) => info.attach(name, {
      body: JSON.stringify(value, null, 2), contentType: 'application/json',
    });

    try {
      const run = await request<Execution>('/api/runtime/executions', 'POST', {
        taskId: task.id, payload: JSON.stringify({ cloudAgentRef: agentRef }),
      });
      expect(run.id).toBeGreaterThan(0);
      executions.push(run.id);
      await expect.poll(async () => object((await trace(run.id)).execution.payload).firstTickAt, poll).toEqual(expect.any(String));
      const handoff = object((await trace(run.id)).execution.payload);
      const tickDelay = Date.parse(String(handoff.firstTickAt)) - Date.parse(String(handoff.handoffRecordedAt));
      expect(tickDelay).toBeGreaterThanOrEqual(0);
      expect(tickDelay).toBeLessThan(deadlineMs);
      await artifact('handoff', { executionId: run.id, tickDelay });

      if (repo) {
        await expect.poll(async () => (await trace(run.id)).trace.toolEvents.some((e) => {
          if (e.toolName !== 'runtime.clone') return false;
          const detail = object(e.args);
          return typeof detail.branch === 'string' && detail.branch === detail.requestedHead
            && detail.branch.startsWith(`builderforce/task-${task.id}`);
        }), poll).toBe(true);
      }
      if (variant === 'steer') {
        await expect.poll(async () => {
          const { changes } = await request<{ changes: Array<{ path: string; executionId: number; agent: string }> }>(`/api/runtime/tasks/${task.id}/file-changes`);
          return changes.some((change) => change.path === path && change.executionId === run.id && Boolean(change.agent));
        }, poll).toBe(true);
        const text = `Update ${path} to contain "steered" and finish.`;
        const response = await request<{ steered?: boolean; resumed?: boolean }>(`${executionUrl(run.id)}/messages`, 'POST', { text });
        expect(response).toMatchObject({ steered: true });
        expect(response.resumed).toBeUndefined();
        await expect.poll(async () => (await trace(run.id)).trace.toolEvents
          .some((e) => e.toolName === 'steer.applied' && object(e.args).text === text), poll).toBe(true);
      } else if (variant === 'cancel') {
        await expect.poll(async () => {
          const current = await trace(run.id);
          return current.execution.status === 'running' && current.trace.usageSnapshots.length > 0;
        }, poll).toBe(true);
        await request(`${executionUrl(run.id)}/cancel`, 'POST');
      }

      const ended = await waitForEnd(run.id);
      expect(ended.execution.cloudAgentRef).toBe(agentRef);
      expect(ended.trace.source).toBe('cloud-telemetry');
      if (variant === 'cancel') {
        expect(ended.execution.status).toBe('cancelled');
      } else {
        expect(['completed', 'no_changes']).toContain(ended.execution.status);
        const snapshot = ended.trace.usageSnapshots;
        expect(snapshot.length).toBeGreaterThan(0);
        expect(snapshot.every((point) => point.executionId === run.id && point.cloudAgentRef === agentRef)).toBe(true);
        await expect.poll(async () => {
          const { trace: current } = await trace(run.id);
          const total = current.usageSnapshots.reduce((sum, point) => sum + point.inputTokens + point.outputTokens, 0);
          return current.cost.totalTokens === total;
        }, poll).toBe(true);
      }
      if (variant === 'no-repository') {
        expect(ended.trace.toolEvents.some((e) => e.toolName === 'pr_skipped' && object(e.args).reason === 'no_repository')).toBe(true);
      }
      if (variant === 'steer' && ended.execution.status !== 'no_changes') {
        expect(ended.trace.toolEvents.some((e) => e.toolName === 'pr_opened')).toBe(true);
      }
      if (repo) {
        await expect.poll(async () => (await trace(run.id)).trace.toolEvents.some((e) =>
          e.toolName === 'runtime.sandbox_closed' && object(e.args).workspaceDestroyed === true &&
          object(e.args).jobsClosed === true), poll).toBe(true);
      }
      if (variant === 'steer') {
        const text = 'Verify the previous QA run in one sentence. Make no file changes.';
        const follow = await request<{ rerun?: { executionId: number } }>(`${executionUrl(run.id)}/messages`, 'POST', { text });
        expect(follow.rerun?.executionId).toBeGreaterThan(0);
        const followId = follow.rerun!.executionId;
        executions.push(followId);
        expect(followId).not.toBe(run.id);
        await expect.poll(async () => object((await trace(followId)).execution.payload).firstTickAt, poll).toEqual(expect.any(String));
        expect(['completed', 'no_changes']).toContain((await waitForEnd(followId)).execution.status);
      }
      await artifact('run-summary', { taskId: task.id, executions, status: ended.execution.status });
    } finally {
      for (const id of executions) {
        const { execution } = await trace(id);
        if (!terminal.includes(execution.status)) {
          await request(`${executionUrl(id)}/cancel`, 'POST');
          await waitForEnd(id);
        }
      }
      if (repo) {
        const prefix = `builderforce/task-${task.id}`;
        const { gitBranch: branch } = await request<{ gitBranch: string | null }>(`/api/tasks/${task.id}`);
        if (branch === prefix || (branch && new RegExp(`^${prefix}-[0-9]+$`).test(branch))) {
          const owner = repo.split('/')[0];
          const prs = await (await github(`/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}`)).json() as Array<{ number: number }>;
          for (const { number } of prs) await github(`/pulls/${number}`, 'PATCH', { state: 'closed' });
          await github(`/git/refs/heads/${branch}`, 'DELETE');
        }
      }
      await request(`/api/tasks/${task.id}`, 'DELETE');
    }
  });
}
