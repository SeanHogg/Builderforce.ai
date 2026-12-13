import { describe, expect, it, vi } from 'vitest';
import { createAgentFlowRun } from '@seanhogg/builderforce-brain-embedded';
import { webSpawnAction, type WebSpawnDeps } from './webSpawnAction';

const TASK = 'implement the parser module and add tests for it';

function deps(over: Partial<WebSpawnDeps> = {}): WebSpawnDeps {
  return {
    run: createAgentFlowRun([{ id: 'dev', label: 'dev', available: true, kind: 'workforce' }], { mode: 'auto', disabled: [] }, 'paid'),
    runClone: vi.fn(async () => ({ report: 'cloned', models: ['m/writer'] })),
    ownerModels: () => ['m/owner'],
    writerModels: () => ['m/writer'],
    noteWriter: vi.fn(),
    ownerPick: {},
    ...over,
  };
}

describe('webSpawnAction', () => {
  it('runs a BuilderForce clone in the tab and answers with its report', async () => {
    const d = deps();
    const out = JSON.parse(await webSpawnAction(d).run({ task: TASK, role: 'code', label: 'parser' }));
    expect(out).toMatchObject({ ok: true, report: 'cloned' });
    expect(d.noteWriter).toHaveBeenCalledWith(['m/writer']);
  });

  it('regression: a reviewer clone excludes the models of the owner and of earlier code children', async () => {
    const d = deps();
    await webSpawnAction(d).run({ task: TASK, role: 'review' });
    const pick = (d.runClone as ReturnType<typeof vi.fn>).mock.calls[0][0].pick;
    expect(pick.excludeModels).toEqual(expect.arrayContaining(['m/owner', 'm/writer']));
  });

  it('refuses an agent that is not on the roster, naming who is', async () => {
    const out = JSON.parse(await webSpawnAction(deps()).run({ task: TASK, role: 'code', as_agent: 'ghost' }));
    expect(out.ok).toBe(false);
    expect(out.error).toContain('dev');
  });

  it('hands a named workforce agent its slice when the team is running, else says it is not', async () => {
    const out = JSON.parse(await webSpawnAction(deps()).run({ task: TASK, role: 'code', as_agent: 'dev' }));
    expect(out.ok).toBe(false);
    expect(out.error).toContain('not running in this tab');
  });
});
