import { describe, expect, it, vi } from 'vitest';
import { composeKit } from '@builderforce/ide-templates/kits';
import { MANIFEST_PATH } from '@builderforce/app-detect/manifest';
import { canvasBuildActions } from './canvasBuildTools';
import { kitForTeam } from './canvasCreateBuild';
import { type CanvasTurnScope, newCanvasTurnScope } from './canvasTurnScope';
import { localFileStore, seedLocalWorkspace } from './workspace/localFileStore';

/** A board with NO build whose `createBuild` provisions the named kit the way the canvas does. */
function emptyBoard() {
  const bound: Array<{ objectId: string; title: string; modality: 'designer'; store: ReturnType<typeof localFileStore> }> = [];
  const createBuild = vi.fn(async (input: { title: string; kitId?: string }) => {
    const kit = composeKit(input.kitId ?? 'react-node');
    await seedLocalWorkspace('team-no-build', kit.files);
    const build = { objectId: 'b-new', title: input.title, modality: 'designer' as const, store: localFileStore('team-no-build') };
    bound.push(build);
    return build;
  });
  const actions = canvasBuildActions({ builds: () => bound, createBuild } as never);
  const run = (name: string, args: Record<string, unknown>) => actions.find((action) => action.name === name)!.run(args as never) as Promise<Record<string, unknown>>;
  return { run, createBuild, bound };
}

describe('canvas_add_agent_team on a board with no build', () => {
  it('regression: creates the build with the team kit and the team in ONE call', async () => {
    const { run, createBuild } = emptyBoard();
    const result = await run('canvas_add_agent_team', { team: 'growth-workforce' });
    expect(createBuild).toHaveBeenCalledTimes(1);
    expect(createBuild.mock.calls[0]![0]).toMatchObject({ modality: 'designer', kitId: 'growth-workforce' });
    expect(result.error).toBeUndefined();
    expect(result).toMatchObject({ ok: true, team: 'growth-workforce' });
    expect(result.createdBuild).toMatchObject({ object: { id: 'b-new', kind: 'build' } });
    expect((result.agents as string[]).length).toBeGreaterThan(1);
    expect(result.next).toContain('runtime.workforce_launch');
  });

  it('regression: uses the given title, and does not create a second build when one exists', async () => {
    const { run, createBuild } = emptyBoard();
    await run('canvas_add_agent_team', { team: 'growth-workforce', title: 'Growth crew' });
    expect(createBuild.mock.calls[0]![0].title).toBe('Growth crew');
    const again = await run('canvas_add_agent_team', { team: 'growth-workforce' });
    expect(createBuild).toHaveBeenCalledTimes(1);
    expect(again.createdBuild).toBeUndefined();
    expect(again).toMatchObject({ ok: true, unchanged: true });
  });

  it('regression: canvas_create_build still creates through the shared path', async () => {
    const { run, createBuild } = emptyBoard();
    const result = await run('canvas_create_build', { title: 'Site', modality: 'designer' });
    expect(createBuild).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: true, applied: true, object: { id: 'b-new', kind: 'build' } });
    expect(MANIFEST_PATH).toBeTruthy();
  });
});

describe('build creation is idempotent within a step', () => {
  /** `builds()` never updates: the board's layout-effect ref is stale for the whole step. */
  function staleBoard() {
    const createBuild = vi.fn(async (input: { title: string; kitId?: string }) => {
      const kit = composeKit(input.kitId ?? 'react-node');
      await seedLocalWorkspace('team-stale', kit.files);
      return { objectId: `b-${createBuild.mock.calls.length}`, title: input.title, modality: 'designer' as const, store: localFileStore('team-stale') };
    });
    let scope = newCanvasTurnScope();
    const board: { builds: Array<Awaited<ReturnType<typeof createBuild>>> } = { builds: [] };
    const actions = canvasBuildActions({ builds: () => board.builds, createBuild, turnScope: () => scope } as never);
    const run = (name: string, args: Record<string, unknown>) => actions.find((action) => action.name === name)!.run(args as never) as Promise<Record<string, unknown>>;
    return { run, createBuild, board, newTurn: () => { scope = newCanvasTurnScope(); }, scope: () => scope };
  }

  it('regression: two canvas_add_agent_team calls before commit give ONE build', async () => {
    const { run, createBuild } = staleBoard();
    await run('canvas_add_agent_team', { team: 'growth-workforce' });
    const second = await run('canvas_add_agent_team', { team: 'growth-workforce' });
    expect(createBuild).toHaveBeenCalledTimes(1);
    expect(second.error).toBeUndefined();
  });

  it('regression: parallel calls, and create_build then add_agent_team, also give ONE build', async () => {
    const parallel = staleBoard();
    await Promise.all([parallel.run('canvas_add_agent_team', { team: 'growth-workforce' }), parallel.run('canvas_add_agent_team', { team: 'growth-workforce' })]);
    expect(parallel.createBuild).toHaveBeenCalledTimes(1);

    const mixed = staleBoard();
    const first = await mixed.run('canvas_create_build', { title: 'Crew', modality: 'designer', kitId: 'growth-workforce' });
    const again = await mixed.run('canvas_create_build', { title: 'Crew', modality: 'designer', kitId: 'growth-workforce' });
    await mixed.run('canvas_add_agent_team', { team: 'growth-workforce' });
    expect(mixed.createBuild).toHaveBeenCalledTimes(1);
    expect(again).toMatchObject({ reused: true, object: first.object });
  });

  it('a different kind of build in the same step is still created', async () => {
    const { run, createBuild } = staleBoard();
    await run('canvas_create_build', { title: 'Site', modality: 'designer' });
    await run('canvas_create_build', { title: 'Crew', modality: 'designer', kitId: 'growth-workforce' });
    expect(createBuild).toHaveBeenCalledTimes(2);
  });
});

describe('build creation: the title and the turn', () => {
  function board() {
    const createBuild = vi.fn(async (input: { title: string; kitId?: string }) => {
      const kit = composeKit(input.kitId ?? 'react-node');
      await seedLocalWorkspace('team-scope', kit.files);
      return { objectId: `b-${createBuild.mock.calls.length}`, title: input.title, modality: 'designer' as const, store: localFileStore('team-scope') };
    });
    let scope: CanvasTurnScope | null = newCanvasTurnScope();
    const state: { builds: Array<Awaited<ReturnType<typeof createBuild>>> } = { builds: [] };
    const actions = canvasBuildActions({ builds: () => state.builds, createBuild, turnScope: () => scope } as never);
    const run = (name: string, args: Record<string, unknown>) => actions.find((action) => action.name === name)!.run(args as never) as Promise<Record<string, unknown>>;
    return { run, createBuild, state, newTurn: () => { scope = newCanvasTurnScope(); }, endTurn: () => { scope = null; }, failedTools: () => scope!.failedTools };
  }

  it('regression: two builds with different titles in one step are two builds; the same title is one', async () => {
    const { run, createBuild } = board();
    await run('canvas_create_build', { title: 'Site A', modality: 'designer' });
    await run('canvas_create_build', { title: 'Site B', modality: 'designer' });
    expect(createBuild).toHaveBeenCalledTimes(2);
    const same = await run('canvas_create_build', { title: '  site   a ', modality: 'designer' });
    expect(createBuild).toHaveBeenCalledTimes(2);
    expect(same.reused).toBe(true);
  });

  it('regression: a build deleted after turn 1 is created again in turn 2, by both tools, on ONE context', async () => {
    const { run, createBuild, state, newTurn } = board();
    const first = await run('canvas_create_build', { title: 'Crew', modality: 'designer', kitId: 'growth-workforce' });
    state.builds = [{ objectId: 'b-1', title: 'Crew', modality: 'designer', store: localFileStore('team-scope') }];
    state.builds = [];
    newTurn();
    const second = await run('canvas_create_build', { title: 'Crew', modality: 'designer', kitId: 'growth-workforce' });
    expect(createBuild).toHaveBeenCalledTimes(2);
    expect(second.reused).toBeUndefined();
    expect(first.object).toBeDefined();
    newTurn();
    const team = await run('canvas_add_agent_team', { team: 'growth-workforce' });
    expect(createBuild).toHaveBeenCalledTimes(3);
    expect(team.createdBuild).toBeDefined();
  });

  it('regression: a build rejected in review (never committed) in turn 1 is not reused in turn 2', async () => {
    const { run, createBuild, newTurn } = board();
    await run('canvas_add_agent_team', { team: 'growth-workforce' });
    newTurn();
    const again = await run('canvas_add_agent_team', { team: 'growth-workforce' });
    expect(createBuild).toHaveBeenCalledTimes(2);
    expect(again.createdBuild).toBeDefined();
  });

  it('regression: within a turn, a build that has appeared in ctx.builds() is the source of truth, not the record', async () => {
    const { run, createBuild, state } = board();
    await run('canvas_create_build', { title: 'Site', modality: 'designer' });
    state.builds = [{ objectId: 'b-1', title: 'Site', modality: 'designer', store: localFileStore('team-scope') }];
    state.builds = [];
    const again = await run('canvas_create_build', { title: 'Site', modality: 'designer' });
    expect(createBuild).toHaveBeenCalledTimes(1);
    expect(again.reused).toBe(true);
    state.builds = [{ objectId: 'b-1', title: 'Site', modality: 'designer', store: localFileStore('team-scope') }];
    await run('canvas_create_build', { title: 'Site', modality: 'designer' });
    expect(createBuild).toHaveBeenCalledTimes(2);
  });

  it('regression: a failure recorded OUTSIDE a turn (no scope) is not recorded, so it cannot affect the next turn', async () => {
    const { run, createBuild, endTurn, newTurn, failedTools } = board();
    endTurn();
    const outside = await run('canvas_add_agent_team', { team: 'not-a-team' });
    expect(outside.error).toBeTruthy();
    const noDedupe = await run('canvas_create_build', { title: 'Site', modality: 'designer' });
    await run('canvas_create_build', { title: 'Site', modality: 'designer' });
    expect(noDedupe.ok).toBe(true);
    expect(createBuild).toHaveBeenCalledTimes(2);
    newTurn();
    expect(failedTools().size).toBe(0);
  });

  it('regression: a failed canvas_add_agent_team is recorded on the turn, and gone next turn', async () => {
    const { run, failedTools, newTurn } = board();
    const result = await run('canvas_add_agent_team', { team: 'not-a-team' });
    expect(result.error).toBeTruthy();
    expect(failedTools().get('canvas_add_agent_team')).toBe(result.error);
    newTurn();
    expect(failedTools().size).toBe(0);
  });
});

describe('kitForTeam', () => {
  it('uses a team that is itself a starter kit, else the growth-workforce kit', () => {
    expect(kitForTeam('growth-workforce')).toEqual({ kitId: 'growth-workforce', extras: [] });
    expect(kitForTeam('not-a-kit').kitId).toBe('growth-workforce');
  });
});
