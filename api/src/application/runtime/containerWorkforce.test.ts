import { describe, expect, it, vi } from 'vitest';
import {
  BROWSER_RUN_NOT_ATTACHED, WORKFORCE_NO_MODEL, WORKFORCE_NO_MODEL_REASON, WORKFORCE_NOT_DECLARED, WORKFORCE_NOT_DECLARED_REASON,
  WORKFORCE_NOT_LAUNCHED, WORKFORCE_NOT_LAUNCHED_REASON,
} from '@builderforce/creation-canvas-contract';
import { containerWorkforceAnswer, runContainerWorkforceTool, workforceArgsOf, type ContainerWorkforceHost } from './containerWorkforce';
import { workforceNotAttached } from './runtimePreviewTools';

const hostAnswering = (answer: Awaited<ReturnType<ContainerWorkforceHost['call']>>): ContainerWorkforceHost => ({ call: vi.fn(async () => answer) });

describe('workforceArgsOf', () => {
  it('forwards only the keys the workforce tools define', () => {
    expect(workforceArgsOf({ projectId: 9, agentId: 'a', task: 't', start: true, evil: 'x', executionId: 3 })).toEqual({ agentId: 'a', task: 't', start: true });
    expect(workforceArgsOf({ start: 'yes', agentId: 5 })).toEqual({});
  });
});

describe('containerWorkforceAnswer — the runtime\'s result mapped onto the contract', () => {
  it('passes a result through, tagged with the container target', () => {
    expect(containerWorkforceAnswer({ ok: true, result: { agents: [], launched: true } }, {})).toEqual({ ok: true, target: 'container', agents: [], launched: true });
  });

  it('maps each refusal to its stable contract code', () => {
    const refuse = (code: string, detail = 'd', grants?: string) => containerWorkforceAnswer({ ok: false, refusal: { code, detail, ...(grants ? { grants } : {}) } }, { agentId: ' exec ' });
    expect(refuse('not-declared')).toMatchObject({ ok: false, code: WORKFORCE_NOT_DECLARED, target: 'container' });
    expect(refuse('no-model')).toMatchObject({ code: WORKFORCE_NO_MODEL });
    expect(refuse('not-launched')).toMatchObject({ code: WORKFORCE_NOT_LAUNCHED });
    expect(refuse('invalid-argument', 'pass agentId')).toMatchObject({ code: 'invalid_argument', reason: 'pass agentId' });
    expect(refuse('refused', 'no such agent', 'pending')).toMatchObject({ code: 'refused', agentId: 'exec', reason: 'no such agent', grants: 'pending' });
    expect(refuse('unknown-tool', 'nope')).toMatchObject({ code: 'unknown-tool', reason: 'nope' });
  });
});

describe('containerWorkforceAnswer — one mapping, shared with the browser executor', () => {
  it('regression: the container answers with the contract\'s own reasons, not a restated copy', () => {
    const refuse = (code: string) => containerWorkforceAnswer({ ok: false, refusal: { code, detail: 'd' } }, {});
    expect(refuse('not-declared')).toMatchObject({ target: 'container', reason: WORKFORCE_NOT_DECLARED_REASON });
    expect(refuse('no-model')).toMatchObject({ reason: WORKFORCE_NO_MODEL_REASON });
    expect(refuse('not-launched')).toMatchObject({ reason: WORKFORCE_NOT_LAUNCHED_REASON });
  });
});

describe('runContainerWorkforceTool', () => {
  it('without a host, or with no container run attached, answers workforceNotAttached() unchanged', async () => {
    expect(await runContainerWorkforceTool(undefined, 'runtime.workforce_status', 9, {}, workforceNotAttached)).toEqual(workforceNotAttached());
    expect(await runContainerWorkforceTool(hostAnswering(null), 'runtime.workforce_status', 9, {}, workforceNotAttached))
      .toMatchObject({ ok: false, code: BROWSER_RUN_NOT_ATTACHED, target: null });
  });

  it('regression: cloud workforce_status reaches the container run instead of workforceNotAttached', async () => {
    const host = hostAnswering({ ok: true, result: { running: true, agents: [{ id: 'executive', status: 'idle' }] } });
    const out = await runContainerWorkforceTool(host, 'runtime.workforce_status', 9, { projectId: 9 }, workforceNotAttached);
    expect(out).toMatchObject({ ok: true, target: 'container', running: true });
    expect(out.code).toBeUndefined();
    expect(host.call).toHaveBeenCalledWith(9, 'runtime.workforce_status', {});
  });

  it('an unreachable container is reported with why, never read as "nothing attached"', async () => {
    const host: ContainerWorkforceHost = { call: vi.fn(async () => { throw new Error('status 502'); }) };
    expect(await runContainerWorkforceTool(host, 'runtime.workforce_assign', 9, { agentId: 'a', task: 't' }, workforceNotAttached))
      .toMatchObject({ ok: false, code: 'container_unreachable', reason: expect.stringContaining('status 502') });
  });
});
