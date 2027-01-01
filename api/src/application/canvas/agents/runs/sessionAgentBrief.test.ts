import { describe, expect, it } from 'vitest';
import { CANVAS_AGENT_TOOL_KEYS } from '@builderforce/creation-canvas-contract';
import type { SessionAgentAccess } from '../sessionAgentAccess';
import { CANVAS_TOOL_ROUTE, briefOf, toolsWithin } from './sessionAgentBrief';

const CARD = 'aaaaaaaa-0000-4000-8000-000000000001';
const access = (over: Partial<SessionAgentAccess> = {}): SessionAgentAccess => ({ objects: {}, default: 'read', askFirst: [], acceptance: [], ...over });
const READS = ['canvas.board.read', 'canvas.objects.read'];

describe('toolsWithin', () => {
  it('offers no tool every call of which would be refused', () => {
    expect(toolsWithin(access())).toEqual(READS);
    expect(toolsWithin(access({ default: 'edit' }))).toEqual([...CANVAS_AGENT_TOOL_KEYS]);
    const some = toolsWithin(access({ objects: { [CARD]: 'ask' } }));
    expect(some).toContain('canvas.objects.update');
    expect(some).not.toContain('canvas.objects.add');
    expect(some).not.toContain('canvas.room.create');
  });

  it('offers a manifest agent only what its manifest grants', () => {
    expect(toolsWithin(access({ default: 'edit' }), ['canvas.board.read', 'canvas.objects.add', 'fs.write'])).toEqual(['canvas.board.read', 'canvas.objects.add']);
    expect(toolsWithin(access({ default: 'edit' }), [])).toEqual([]);
  });
});

describe('briefOf', () => {
  const brief = briefOf(9, {
    sessionId: 's1', agentRef: 'seat:finance', agentKind: 'builtin', agentName: 'Finance', runtimeId: 'rt', projectId: 3, instructions: 'Fix the budget',
    model: 'm-1', startedBy: 'u1',
    access: access({ objects: { [CARD]: 'edit' }, askFirst: ['canvas.objects.delete'], acceptance: [{ id: 'a', text: 'The budget adds up' }] }),
  }, ['canvas.board.read']);

  it('hands the runtime the identity every canvas call must carry', () => {
    expect(brief.canvasTool).toEqual({ path: CANVAS_TOOL_ROUTE, agent: { id: 'seat:finance', name: 'Finance', runId: 9 } });
    expect(brief.acceptance).toEqual([{ id: 'a', text: 'The budget adds up' }]);
    expect(brief.access).not.toHaveProperty('acceptance');
  });

  it('tells the agent its task, its limits and what done means', () => {
    expect(brief.prompt).toContain('Fix the budget');
    expect(brief.prompt).toContain(CARD);
    expect(brief.prompt).toContain('must not change it');
    expect(brief.prompt).toContain('The budget adds up');
  });

  it('regression: names a tool the way the model can call it', () => {
    expect(brief.prompt).toContain('canvas_objects_delete');
    expect(brief.prompt).not.toContain('canvas.objects.delete');
  });
});
