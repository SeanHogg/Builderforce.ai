/**
 * "Cannot see" on ONE object, from the save to the write: it is a level the parser keeps, and an agent given everything else can
 * neither read that object, name it, nor reach it through what it is connected to.
 */
import { describe, expect, it } from 'vitest';
import type { CanvasAgentToolKey, CanvasBoardGraph } from '@builderforce/creation-canvas-contract';
import { applyAsAssignedAgent, readableGraph } from './applyAsAssignedAgent';
import { briefOf, toolsWithin } from './runs/sessionAgentBrief';
import { accessLevelFor, parseSessionAgentAccess, type SessionAgentAccess } from './sessionAgentAccess';

const SECRET = 'aaaaaaaa-0000-4000-8000-000000000001';
const BUDGET = 'aaaaaaaa-0000-4000-8000-000000000002';
const LAUNCH = 'aaaaaaaa-0000-4000-8000-000000000003';
const EDGE = 'bbbbbbbb-0000-4000-8000-000000000001';

const card = (id: string, title: string) => ({ id, kind: 'sticky', canvasData: { x: 0, y: 0, width: 320, height: 220 }, content: { title } });
const board = (): CanvasBoardGraph => ({
  objects: [card(SECRET, 'Secret plan'), card(BUDGET, 'Budget'), card(LAUNCH, 'Launch')],
  connections: [{ id: EDGE, sourceObjectId: SECRET, targetObjectId: BUDGET, kind: 'reference', label: null }],
});
const stored = { objects: { [SECRET]: 'none' }, default: 'edit', askFirst: [], acceptance: [] };
const access = parseSessionAgentAccess(stored) as SessionAgentAccess;
const call = (tool: CanvasAgentToolKey, args: unknown) =>
  applyAsAssignedAgent(board(), { tool, args, author: { ref: 'agent-1', name: 'Ada' }, access, removalWaits: false });

describe('regression: "cannot see" set on one object', () => {
  it('is stored as it was saved, and every other object keeps the default', () => {
    expect(access).toEqual(stored);
    expect(accessLevelFor(access, SECRET)).toBe('none');
    expect(accessLevelFor(access, BUDGET)).toBe('edit');
  });

  it('takes the object and its connections out of every read', () => {
    expect(readableGraph(board(), access)).toEqual({ objects: board().objects.slice(1), connections: [] });
    for (const out of [call('canvas.board.read', {}), call('canvas.objects.read', { name: 'Secret plan' })]) {
      expect(JSON.stringify(out)).not.toContain(SECRET);
    }
    expect(JSON.stringify(call('canvas.board.read', {}))).not.toContain('Secret plan');
  });

  it.each([
    ['canvas.objects.update', { objectId: SECRET, fields: { status: 'Done' } }],
    ['canvas.objects.delete', { objectId: SECRET }],
    ['canvas.objects.connect', { sourceId: LAUNCH, targetId: SECRET }],
    ['canvas.objects.disconnect', { connectionId: EDGE }],
  ] as const)('%s %j finds no such object, though everything else may be edited', (tool, args) => {
    const out = call(tool, args);
    expect(out).toMatchObject({ kind: 'unchanged', result: { ok: false, code: 'not_found' } });
    expect(JSON.stringify(out)).not.toContain('Secret plan');
  });

  it('a read by its id finds nothing, and removing what it is connected to is refused', () => {
    const read = call('canvas.objects.read', { objectId: SECRET });
    expect(read).toMatchObject({ kind: 'unchanged', result: { found: false } });
    const removal = call('canvas.objects.delete', { objectId: BUDGET });
    expect(removal).toEqual({ kind: 'denied', reason: expect.stringMatching(/^This assignment does not allow this change\. [^0-9]*$/) });
    expect(JSON.stringify([read, removal])).not.toContain('Secret plan');
  });

  it('leaves the rest of the board to the agent, which may also arrange it', () => {
    const arranged = call('canvas.objects.arrange', {});
    expect(arranged).toMatchObject({ kind: 'applied', changedIds: [BUDGET, LAUNCH] });
    expect(arranged.kind === 'applied' && arranged.graph).toMatchObject({ objects: [board().objects[0], { id: BUDGET }, { id: LAUNCH }], connections: board().connections });
    expect(call('canvas.objects.update', { objectId: LAUNCH, fields: { status: 'Done' } })).toMatchObject({ kind: 'applied', changedIds: [LAUNCH] });
  });

  it('the agent is told that something is withheld, and not which object', () => {
    const { prompt } = briefOf(1, {
      sessionId: 's1', agentRef: 'agent-1', agentKind: 'workforce', agentName: 'Ada', runtimeId: 'rt', projectId: null, instructions: 'Tidy up', model: null, startedBy: 'u1', access,
    }, toolsWithin(access));
    expect(prompt).toContain('Some objects are hidden from you');
    expect(prompt).not.toContain(SECRET);
  });
});
