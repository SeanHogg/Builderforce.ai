import { describe, expect, it, vi } from 'vitest';
import { composeKit } from '@builderforce/ide-templates/kits';
import { MANIFEST_PATH } from '@builderforce/app-detect/manifest';
import { canvasBuildActions } from './canvasBuildTools';
import { localFileStore, seedLocalWorkspace } from './workspace/localFileStore';
import { AGENT_TEAM_MODEL_NOTE, INTERNAL_STEP_SUFFIX } from './canvasReplyStyleRule';

const TOOL = 'canvas_add_agent_team';
const IDENTIFIER = /\bcanvas_[a-z_]+/;

async function appWith(id: string, files: Record<string, string>) {
  await seedLocalWorkspace(id, files);
  const store = localFileStore(id);
  const actions = canvasBuildActions({
    builds: () => [{ objectId: 'b1', title: 'App', modality: 'designer', store }],
    createBuild: async () => { throw new Error('unused'); },
    onFilesChanged: vi.fn(),
  });
  return (args: Record<string, unknown>) => actions.find((action) => action.name === TOOL)!.run(args as never) as Promise<Record<string, unknown>>;
}

const kitFiles = () => composeKit('react-node').files;

/** The text of a result a reply may repeat to the user: everything except the model-facing `next`. */
const repeatable = (result: Record<string, unknown>) => [result.error, result.agentModels].filter((text) => typeof text === 'string').join('\n');

describe('canvas_add_agent_team result text', () => {
  it('regression: the applied path says the agents use the default model and names no tool', async () => {
    const run = await appWith('reply-text-applied', kitFiles());
    const result = await run({ team: 'agents' });
    expect(result).toMatchObject({ ok: true, applied: true });
    expect(result.agentModels).toBe(AGENT_TEAM_MODEL_NOTE);
    expect(repeatable(result)).not.toMatch(IDENTIFIER);
    expect(String(result.next).endsWith(INTERNAL_STEP_SUFFIX)).toBe(true);
  });

  it('regression: the unchanged path carries the same model note and no tool identifier', async () => {
    const run = await appWith('reply-text-unchanged', kitFiles());
    await run({ team: 'agents' });
    const again = await run({ team: 'agents' });
    expect(again).toMatchObject({ ok: true, applied: false, unchanged: true });
    expect(again.agentModels).toBe(AGENT_TEAM_MODEL_NOTE);
    expect(repeatable(again)).not.toMatch(IDENTIFIER);
    expect(String(again.next).endsWith(INTERNAL_STEP_SUFFIX)).toBe(true);
  });

  it('regression: an invalid manifest error names the file but no tool identifier', async () => {
    const run = await appWith('reply-text-invalid', { ...kitFiles(), [MANIFEST_PATH]: '[1, 2' });
    const result = await run({ team: 'agents' });
    expect(result.error).toEqual(expect.stringContaining('is not a valid JSON object'));
    expect(repeatable(result)).not.toMatch(IDENTIFIER);
  });
});
