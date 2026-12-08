import { describe, expect, it, vi } from 'vitest';
import { composeKit } from '@builderforce/ide-templates/kits';
import { MANIFEST_PATH } from '@builderforce/app-detect/manifest';
import { CANVAS_BUILD_TOOL_NAMES, CANVAS_BUILD_WORKSPACE_WRITE_TOOLS, canvasBuildActions } from './canvasBuildTools';
import { GUEST_SAFE_CANVAS_TOOLS } from '@builderforce/creation-canvas-contract';
import { localFileStore, seedLocalWorkspace } from './workspace/localFileStore';
import { registerRunRestart } from './runTarget/runRestarts';

const TOOL = 'canvas_add_agent_team';

/** An app built from a plain kit, in a browser-held workspace, with the team tool over it. */
async function appWith(id: string, files: Record<string, string>) {
  await seedLocalWorkspace(id, files);
  const store = localFileStore(id);
  const onFilesChanged = vi.fn();
  const actions = canvasBuildActions({
    builds: () => [{ objectId: 'b1', title: 'App', modality: 'designer', store }],
    createBuild: async () => { throw new Error('unused'); },
    onFilesChanged,
  });
  const run = (args: Record<string, unknown>) => actions.find((action) => action.name === TOOL)!.run(args as never) as Promise<Record<string, unknown>>;
  const snapshot = async () => Object.fromEntries(await Promise.all(Object.keys(files).map(async (path) => [path, await store.read(path)] as const)));
  return { store, run, onFilesChanged, snapshot };
}

const kitFiles = () => {
  const kit = composeKit('react-node');
  expect(kit.issues).toEqual([]);
  return kit.files;
};

describe('canvas_add_agent_team', () => {
  it('merges the team into the existing manifest and writes its files', async () => {
    const { run, store, onFilesChanged } = await appWith('agent-team-merge', kitFiles());
    const result = await run({ team: 'agents' });
    expect(result).toMatchObject({ ok: true, applied: true, team: 'agents', unchanged: false });
    expect(result.agents).toEqual(expect.arrayContaining(['coordinator', 'developer', 'tester']));
    expect(result.next).toContain('runtime.workforce_launch');
    expect(result.written).toEqual(expect.arrayContaining([MANIFEST_PATH, 'agents/coordinator.md']));
    const manifest = JSON.parse(await store.read(MANIFEST_PATH)) as { agents?: Record<string, unknown>; services?: unknown };
    expect(Object.keys(manifest.agents ?? {})).toEqual(expect.arrayContaining(['coordinator', 'developer', 'tester']));
    // The app's own services survive the merge.
    expect(manifest.services).toBeDefined();
    expect(await store.read('agents/coordinator.md')).toContain('Coordinator');
    expect(onFilesChanged).toHaveBeenCalled();
  });

  it('a second apply is unchanged and writes nothing', async () => {
    const { run, snapshot } = await appWith('agent-team-twice', kitFiles());
    await run({ team: 'agents' });
    const onceApplied = await snapshot();
    const again = await run({ team: 'agents' });
    expect(again).toMatchObject({ ok: true, applied: false, unchanged: true, written: [] });
    expect(await snapshot()).toEqual(onceApplied);
  });

  it('a conflict is an error and writes nothing', async () => {
    const files = { ...kitFiles(), 'agents/coordinator.md': 'my own brief, not the kit\'s' };
    const { run, snapshot } = await appWith('agent-team-conflict', files);
    const before = await snapshot();
    const result = await run({ team: 'agents' });
    expect(result.error).toBeTruthy();
    expect(Array.isArray(result.issues) && result.issues.length).toBeGreaterThan(0);
    expect(result.ok).toBeUndefined();
    expect(await snapshot()).toEqual(before);
  });

  it('regression: a build with no manifest gets the team on a detected or minimal base, and no kit README', async () => {
    const { run, store } = await appWith('agent-team-no-manifest', { 'index.html': '<p>hi</p>' });
    const result = await run({ team: 'growth-workforce' });
    expect(result).toMatchObject({ ok: true, applied: true, team: 'growth-workforce', unchanged: false });
    expect(result.written).toContain(MANIFEST_PATH);
    expect(result.written).not.toContain('README.md');
    const manifest = JSON.parse(await store.read(MANIFEST_PATH)) as { agents?: Record<string, unknown> };
    expect(Object.keys(manifest.agents ?? {})).toEqual(result.agents);
    expect(await store.read('index.html')).toBe('<p>hi</p>');
  });

  it('regression: the result carries the build project id its next step names, and agents are the TEAM\'s', async () => {
    const { run, store } = await appWith('agent-team-project-id', kitFiles());
    const result = await run({ team: 'agents' });
    expect(result.projectId).toBe(store.id);
    expect(String(result.next)).toContain('projectId');
    expect(result.agents).toEqual(['coordinator', 'developer', 'tester']);
  });

  it('regression: briefs that were only missing do not rewrite the manifest', async () => {
    const { run, store } = await appWith('agent-team-brief-missing', kitFiles());
    await run({ team: 'agents' });
    await store.remove('agents/tester.md');
    const manifestBefore = await store.read(MANIFEST_PATH);
    const again = await run({ team: 'agents' });
    expect(again.written).toEqual(['agents/tester.md']);
    expect(await store.read(MANIFEST_PATH)).toBe(manifestBefore);
  });

  it('regression: restarts the app\'s running run when the team changed its manifest, and says to launch with start: true', async () => {
    const { run, store } = await appWith('agent-team-restart', kitFiles());
    const restart = vi.fn(async () => true);
    const withdraw = registerRunRestart(String(store.id), { restart, manifestFiles: async () => ({}) });
    try {
      const result = await run({ team: 'agents' });
      expect(restart).toHaveBeenCalledTimes(1);
      expect(result).toMatchObject({ ok: true, run: 'restarted' });
      expect(String(result.next)).toMatch(/restarted[\s\S]*runtime\.workforce_launch[\s\S]*start: true[\s\S]*Accept and activate/);
    } finally {
      withdraw();
    }
  });

  it('regression: with no run, says the run starts with the App surface, then to launch', async () => {
    const { run } = await appWith('agent-team-no-run', kitFiles());
    const result = await run({ team: 'agents' });
    expect(result).toMatchObject({ ok: true, run: 'not-running' });
    expect(String(result.next)).toContain('App surface');
    expect(String(result.next)).toContain('runtime.workforce_launch');
  });

  it('refuses a team that is not offered', async () => {
    const { run } = await appWith('agent-team-unknown', kitFiles());
    expect(await run({ team: 'not-a-team' })).toMatchObject({ error: expect.any(String) });
  });

  it('regression: asking for an agent team calls canvas_add_agent_team', () => {
    // The tool is registered next to canvas_create_build, mutates, counts as workspace work,
    // is a guest-safe build tool, and says it is THE tool for an agent team.
    const actions = canvasBuildActions({ builds: () => [], createBuild: async () => { throw new Error('unused'); } });
    const names = actions.map((action) => action.name);
    expect(names).toContain(TOOL);
    expect(names.indexOf(TOOL)).toBe(names.indexOf('canvas_create_build') + 1);
    const action = actions.find((candidate) => candidate.name === TOOL)!;
    expect(action.mutates).toBe(true);
    expect(action.description).toMatch(/agent team/i);
    expect(action.description).toMatch(/workforce/i);
    expect(CANVAS_BUILD_TOOL_NAMES).toContain(TOOL);
    expect(CANVAS_BUILD_WORKSPACE_WRITE_TOOLS.has(TOOL)).toBe(true);
    expect(GUEST_SAFE_CANVAS_TOOLS).toContain(TOOL);
  });
});
