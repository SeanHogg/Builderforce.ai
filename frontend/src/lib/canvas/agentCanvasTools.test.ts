import { describe, expect, it, vi } from 'vitest';
import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';
import { CanvasProposalStage } from '@/domains/canvas/application/CanvasProposalStage';
import type { ProposedCanvasChange } from '@/domains/canvas/domain/canvasChange';
import type { CanvasActionContext } from '@/components/creation-canvas/actions/context';
import { canvasObjectActions } from '@/components/creation-canvas/actions/objects';
import {
  agentCanvasToolDefinitions,
  connectAgentCanvasHost,
  createStageAgentCanvasToolHost,
  executeAgentCanvasTool,
  workforceCanvasPort,
} from './agentCanvasTools';

/** A real proposal stage over an empty board, and the Brain's real `canvas_*` object actions built against it. */
function board() {
  let id = 0;
  const stage = new CanvasProposalStage(
    { nodes: () => [], edges: () => [] },
    {
      defaults: (kind) => ({ kind, title: 'Untitled', status: 'Draft' }) as never,
      position: () => ({ x: 0, y: 0 }),
      viewport: () => ({ maxRowWidth: 2_000 }) as never,
    },
    () => `id-${++id}`,
  );
  const ctx = {
    canEdit: true,
    persistence: 'server',
    inFlightRequestRef: { current: '' },
    turnScopeRef: { current: null },
    measurementGate: () => null,
    localizedTourDefaults: () => ({}),
    hasApp: () => false,
    nodes: () => [],
    effectiveSelectedIds: () => [],
    stage,
    t: (key: string) => key,
  } as unknown as CanvasActionContext;
  const actions: BrainAction[] = canvasObjectActions(ctx);
  const reviewed: ProposedCanvasChange[] = [];
  const review = vi.fn((changes: ProposedCanvasChange[]) => { reviewed.push(...changes); });
  const host = createStageAgentCanvasToolHost({ actions: () => actions, stage, review });
  return { stage, actions, host, review, reviewed };
}

const content = { id: 'content', tools: ['knowledge.search', 'canvas.board.read', 'canvas.objects.add'] };
const addArgs = { kind: 'document', title: 'Launch post', fields: { content: 'Why small teams run agents in the browser: three reasons, with sources.' } };

describe('executeAgentCanvasTool — a manifest agent builds the canvas', () => {
  it('a granted add runs the Brain\'s own canvas_add_object, is staged for review, and is attributed to the agent', async () => {
    const { stage, actions, host, review, reviewed } = board();
    // A Brain turn's own proposal is already staged: the agent's call must not take it.
    const brainNode = stage.createObject('note');
    stage.addObject('Brain note', brainNode);

    const outcome = await executeAgentCanvasTool(content, 'canvas_objects_add', addArgs, { grantsAccepted: true, host, actions });

    expect(outcome).toMatchObject({ ok: true, result: { ok: true, proposed: true, object: { kind: 'document', title: 'Launch post' } } });
    expect(review).toHaveBeenCalledTimes(1);
    expect(reviewed).toHaveLength(1);
    const [change] = reviewed;
    expect(change?.type).toBe('object.add');
    if (change?.type !== 'object.add') throw new Error('expected an add');
    expect(change.node.data).toMatchObject({ kind: 'document', title: 'Launch post', authoredBy: { kind: 'agent', ref: 'manifest:content', name: 'content' } });
    // Only the agent's change left the stage; the Brain's stays for its turn to drain.
    expect(stage.list().map((entry) => entry.label)).toEqual(['Brain note']);
  });

  it('an ungranted call is refused as not_granted with the grant to add, and nothing is staged', async () => {
    const { stage, actions, host, review } = board();
    const outcome = await executeAgentCanvasTool({ id: 'research', tools: ['knowledge.search'] }, 'canvas_objects_add', addArgs, { grantsAccepted: true, host, actions });
    expect(outcome).toMatchObject({ ok: false, code: 'not_granted' });
    if (!outcome.ok) expect(outcome.reason).toContain('agents.research.tools');
    expect(stage.size).toBe(0);
    expect(review).not.toHaveBeenCalled();
  });

  it('while the grants wait for a person the call is refused as grants_pending, and nothing is staged', async () => {
    const { stage, actions, host, review } = board();
    const run = vi.spyOn(host, 'run');
    const outcome = await executeAgentCanvasTool(content, 'canvas_objects_add', addArgs, { grantsAccepted: false, host, actions });
    expect(outcome).toMatchObject({ ok: false, code: 'grants_pending' });
    expect(run).not.toHaveBeenCalled();
    expect(stage.size).toBe(0);
    expect(review).not.toHaveBeenCalled();
  });

  it('checks the arguments against the BrainAction\'s JSON Schema before running it', async () => {
    const { stage, actions, host } = board();
    const outcome = await executeAgentCanvasTool(content, 'canvas_objects_add', { title: 'No kind', colour: 'red' }, { grantsAccepted: true, host, actions });
    expect(outcome).toMatchObject({ ok: false, code: 'invalid_arguments' });
    expect(stage.size).toBe(0);
  });

  it('with no canvas connected the call is refused as unavailable', async () => {
    expect(await executeAgentCanvasTool(content, 'canvas_objects_add', addArgs, { grantsAccepted: true, host: null })).toMatchObject({ ok: false, code: 'unavailable' });
    expect(await workforceCanvasPort(() => true).call(content, 'canvas_objects_add', addArgs)).toMatchObject({ ok: false, code: 'unavailable' });
  });
});

describe('agentCanvasToolDefinitions / workforceCanvasPort', () => {
  it('offers only the granted tools, named for the model, with the registered action\'s own schema', () => {
    const { actions } = board();
    const definitions = agentCanvasToolDefinitions({ id: 'content', tools: ['canvas.objects.add', 'canvas.objects.delete'] }, actions);
    const add = actions.find((action) => action.name === 'canvas_add_object')!;
    expect(definitions.map((definition) => definition.function.name)).toEqual(['canvas_objects_add', 'canvas_objects_delete']);
    expect(definitions[0]?.function.parameters).toBe(add.parameters);
    expect(agentCanvasToolDefinitions({ id: 'research', tools: ['knowledge.search'] }, actions)).toEqual([]);
  });

  it('routes a workforce agent\'s call to the connected canvas behind the grant gate', async () => {
    const { actions, host, reviewed } = board();
    const disconnect = connectAgentCanvasHost({ host, actions: () => actions });
    try {
      let accepted = false;
      const port = workforceCanvasPort(() => accepted);
      // Only the object actions are registered here: `canvas_board_read`'s reader action is not, so it is not offered.
      expect(port.schemas(content).map((schema) => schema.function.name)).toEqual(['canvas_objects_add']);
      expect(await port.call(content, 'canvas_objects_add', addArgs)).toMatchObject({ ok: false, code: 'grants_pending' });
      accepted = true;
      expect(await port.call(content, 'canvas_objects_add', addArgs)).toMatchObject({ ok: true });
      expect(reviewed).toHaveLength(1);
    } finally {
      disconnect();
    }
  });
});
