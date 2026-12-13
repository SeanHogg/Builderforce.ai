/**
 * `/launch` for an agent: the workforce tools answered in the tab that holds the browser run, through the same
 * browser executor as the preview tools. A launch is idempotent and idle until given work; the model is reached only
 * through the run's relay; a run that stops takes its workforce with it; every refusal carries the contract's code.
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  WORKFORCE_NO_MODEL,
  WORKFORCE_NOT_DECLARED,
  WORKFORCE_NOT_LAUNCHED,
  type RuntimeToolId,
} from '@builderforce/creation-canvas-contract';
import type { EnvironmentToolPort } from '@seanhogg/builderforce-webcontainers/agents';
import { GRANTS_DECLINED_MESSAGE, GRANTS_PENDING_MESSAGE } from '@builderforce/agent-workforce';
import type { ActiveRun } from '@/lib/runTarget/activeRun';
import type { RunService, RunSession, WorkforceHostServices } from '@/lib/runTarget/runTarget';
import { runBrowserRuntimeTool, type BrowserToolDeps } from './browserRuntimeTools';
import { MANIFEST_PATH } from '@builderforce/app-detect/manifest';
import { registerRunRestart } from '@/lib/runTarget/runRestarts';
import { stopWorkforce, workforceFor } from '@/lib/workforce/tabWorkforces';
import { CANVAS_GRANTS_REVIEW_NOTE as GRANTS_REVIEW_NOTE } from '@builderforce/agent-workforce';

const MANIFEST = {
  name: 'growth',
  resources: { ai: { type: 'ai' } },
  agents: {
    executive: { role: 'supervisor', tools: [] },
    writer: { role: 'writer', tools: [], triggers: [{ event: 'opportunity.detected' }] },
  },
  capabilities: { workforce: { executive: 'executive', objectives: { leads: { description: 'Find leads' } } } },
};

const refusingPort = { call: async (tool: string) => ({ ok: false, refusal: { code: 'tool-not-allowed', tool, detail: 'none' } }) } as unknown as EnvironmentToolPort;

function browserRun(projectId: string, ports: Partial<WorkforceHostServices> | null = {}) {
  const asked: unknown[] = [];
  const listeners = new Set<() => void>();
  let services: RunService[] = [{ id: 'api', label: 'api', state: 'live', previewable: true }];
  const session = {
    targetId: 'browser',
    services: () => services,
    url: () => undefined,
    logs: () => new ReadableStream(),
    restart: async () => undefined,
    stop: async () => undefined,
    onState: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ...(ports === null ? {} : {
      workforceHost: async (): Promise<WorkforceHostServices> => ({
        manifest: MANIFEST,
        environment: 'preview',
        applicationId: `app-${projectId}`,
        durable: false,
        environmentPort: () => refusingPort,
        readText: () => undefined,
        report: () => undefined,
        relay: {
          async *forwardAi(request) {
            asked.push(JSON.parse(new TextDecoder().decode(request.body)));
            yield new TextEncoder().encode(JSON.stringify({ choices: [{ message: { content: 'Done.' } }] }));
          },
        },
        ...ports,
      }),
    }),
  } as RunSession;
  const run: ActiveRun = { projectId, session, declined: [], blueprint: null };
  const stopRun = () => {
    services = services.map((service) => ({ ...service, state: 'stopped' }));
    listeners.forEach((listener) => listener());
  };
  return { run, asked, stopRun };
}

const deps: BrowserToolDeps = { capture: async () => { throw new Error('no capture'); }, runtime: () => null, ownsRuntime: () => true };
const call = (run: ActiveRun, tool: RuntimeToolId, args: Record<string, unknown> = {}) => runBrowserRuntimeTool(run, tool, { projectId: Number(run.projectId), ...args }, deps);

afterEach(async () => {
  for (const id of ['1', '2', '3', '4', '5', '6', '9']) await stopWorkforce(id, 'test over');
});

describe('the workforce tools in the browser run', () => {
  it('launches the manifest\'s agents idle, once, and reports them', async () => {
    const { run, asked } = browserRun('1');
    expect(await call(run, 'runtime.workforce_status')).toMatchObject({ ok: false, code: WORKFORCE_NOT_LAUNCHED });

    const first = await call(run, 'runtime.workforce_launch');
    expect(first).toMatchObject({ ok: true, target: 'browser', launched: true, autonomy: 'supervised', agents: [{ id: 'executive', status: 'idle' }, { id: 'writer', status: 'idle' }] });
    expect(await call(run, 'runtime.workforce_launch')).toMatchObject({ ok: true, launched: false });
    expect(asked).toEqual([]);
    expect(workforceFor('1')?.session).toBe(run.session);
  });

  it('kicks the executive off when asked, and gives one agent a task', async () => {
    const { run, asked } = browserRun('2');
    const launched = await call(run, 'runtime.workforce_launch', { start: true });
    expect(launched).toMatchObject({ ok: true, kickoff: { assignmentId: expect.any(String) } });
    await workforceFor('2')!.workforce.idle();
    expect(asked).toHaveLength(1);

    expect(await call(run, 'runtime.workforce_assign', { agentId: 'writer', task: '' })).toMatchObject({ ok: false, code: 'invalid_argument' });
    expect(await call(run, 'runtime.workforce_assign', { agentId: 'nobody', task: 'Write.' })).toMatchObject({ ok: false, code: 'refused' });
    expect(await call(run, 'runtime.workforce_assign', { agentId: 'writer', task: 'Draft a post.' })).toMatchObject({ ok: true, agentId: 'writer' });
    await workforceFor('2')!.workforce.idle();
    const status = await call(run, 'runtime.workforce_status');
    expect(status).toMatchObject({ ok: true, agents: [{ id: 'executive', status: 'finished' }, { id: 'writer', status: 'finished', task: 'Draft a post.' }] });
  });

  it('refuses without agents or without a model, with the contract codes', async () => {
    expect(await call(browserRun('3', null).run, 'runtime.workforce_launch')).toMatchObject({ ok: false, code: WORKFORCE_NOT_DECLARED });
    expect(await call(browserRun('3', { manifest: { ...MANIFEST, resources: {} } }).run, 'runtime.workforce_launch')).toMatchObject({ ok: false, code: WORKFORCE_NO_MODEL });
    expect(workforceFor('3')).toBeUndefined();
  });

  it('regression: a run started before the manifest declared agents says to restart the run, not to declare them', async () => {
    const withdraw = registerRunRestart('9', {
      restart: async () => true,
      manifestFiles: async () => ({ [MANIFEST_PATH]: JSON.stringify(MANIFEST) }),
    });
    try {
      const refused = await call(browserRun('9', null).run, 'runtime.workforce_launch');
      expect(refused).toMatchObject({ ok: false, code: WORKFORCE_NOT_DECLARED });
      expect(String((refused as { reason: string }).reason)).toContain('started before the agents were declared');
      expect(String((refused as { reason: string }).reason)).not.toContain('app_manifest.add_agent');
    } finally {
      withdraw();
    }
  });

  it('stops with its run, and when an agent stops it', async () => {
    const one = browserRun('4');
    await call(one.run, 'runtime.workforce_launch');
    one.stopRun();
    await expect.poll(() => workforceFor('4')).toBeUndefined();

    const two = browserRun('5');
    await call(two.run, 'runtime.workforce_launch');
    expect(await call(two.run, 'runtime.workforce_stop')).toMatchObject({ ok: true, stopped: true });
    expect(await call(two.run, 'runtime.workforce_status')).toMatchObject({ ok: false, code: WORKFORCE_NOT_LAUNCHED });
  });

  it('replaces the workforce of an earlier run of the project, and refuses to act once the editor took the runtime', async () => {
    const earlier = browserRun('6');
    await call(earlier.run, 'runtime.workforce_launch');
    const later = browserRun('6');
    expect(await call(later.run, 'runtime.workforce_status')).toMatchObject({ ok: false, code: WORKFORCE_NOT_LAUNCHED });
    expect(await call(later.run, 'runtime.workforce_launch')).toMatchObject({ ok: true, launched: true });
    expect(workforceFor('6')?.session).toBe(later.run.session);

    const taken = await runBrowserRuntimeTool(later.run, 'runtime.workforce_assign', { projectId: 6, agentId: 'writer', task: 'x' }, { ...deps, ownsRuntime: () => false });
    expect(taken).toMatchObject({ ok: false, stopped: true });
  });
});

describe('workforce_launch with start: true behind the grant gate', () => {
  afterEach(async () => {
    for (const id of ['7', '8']) await stopWorkforce(id, 'test over');
  });

  it('regression: answers "waiting" and kicks nothing off while the grants are unanswered, then kicks off after Accept', async () => {
    const { run, asked } = browserRun('7', { awaitGrantAcceptance: true });
    const launched = await call(run, 'runtime.workforce_launch', { start: true });
    expect(launched).toMatchObject({ ok: true, kickoff: { waiting: GRANTS_PENDING_MESSAGE }, grants: 'pending', grantsNote: GRANTS_REVIEW_NOTE });
    expect(await call(run, 'runtime.workforce_status')).toMatchObject({ ok: true, grants: 'pending', grantsNote: GRANTS_REVIEW_NOTE });
    expect(await call(run, 'runtime.workforce_assign', { agentId: 'writer', task: 'Draft.' })).toMatchObject({ ok: false, code: 'refused', grants: 'pending' });
    const held = workforceFor('7')!;
    expect(held.workforce.assignments()).toHaveLength(0);
    expect(asked).toEqual([]);

    const gate = held.grants!;
    gate.accept();
    await gate.activated();
    await held.workforce.idle();
    expect(held.workforce.assignments()).toHaveLength(1);
    expect(asked).toHaveLength(1);
    const accepted = await call(run, 'runtime.workforce_status');
    expect(accepted).toMatchObject({ grants: 'accepted' });
    expect(accepted).not.toHaveProperty('grantsNote');
  });

  it('regression: answers an error, and never kicks off, after Decline', async () => {
    const { run, asked } = browserRun('8', { awaitGrantAcceptance: true });
    await call(run, 'runtime.workforce_launch');
    workforceFor('8')!.grants!.decline();
    expect(await call(run, 'runtime.workforce_launch', { start: true })).toMatchObject({ ok: true, launched: false, kickoff: { error: GRANTS_DECLINED_MESSAGE }, grants: 'declined' });
    expect(workforceFor('8')!.workforce.assignments()).toHaveLength(0);
    expect(asked).toEqual([]);
  });
});
