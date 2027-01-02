import { describe, expect, it } from 'vitest';
import type { AgentAssignment } from '../agent/AgentAssignmentService';
import { agentRefsFrom } from '../canvas/agents/seatedAgents';
import type { SessionAgentAccess } from '../canvas/agents/sessionAgentAccess';
import { accessWithout, planAgentMerge, planCommentMerge, planCommentReturn, planGraphMerge, withNewIds } from './sessionMergePlan';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const numbered = (from: number) => () => id(from++);
const refs = agentRefsFrom(7, []);

describe('the comments of a second session', () => {
  const ids = new Map([[id(10), id(20)], [id(11), id(2)]]);
  const pin = (n: number) => ({ canvasObjectId: id(n) });
  const said = [
    { id: 1, parentId: null, anchor: { ...pin(10), x: 4 } }, { id: 2, parentId: 1, anchor: null }, { id: 3, parentId: null, anchor: null },
    { id: 4, parentId: null, anchor: pin(11) }, { id: 6, parentId: 5, anchor: pin(10) },
  ];
  const moved = [{ id: 1, anchor: { ...pin(20), x: 4 } }, { id: 2, anchor: null }, { id: 4, anchor: pin(2) }, { id: 6, anchor: pin(20) }];

  it('regression: go with the objects they are on, whole threads, and one about the board stays', () => {
    expect(planCommentMerge(said, ids)).toEqual(moved);
  });

  it('regression: go back as they were, with what was said since in their threads and on those objects', () => {
    const here = [
      ...moved.map((comment, at) => ({ ...comment, parentId: [null, 1, null, 5][at]! })),
      { id: 7, parentId: null, anchor: pin(2) }, { id: 8, parentId: 1, anchor: null }, { id: 9, parentId: null, anchor: pin(20) },
      { id: 12, parentId: 7, anchor: pin(20) }, { id: 13, parentId: 4, anchor: pin(2) },
    ];
    const came = said.filter(({ id: comment }) => comment !== 3).map(({ id: comment, anchor }) => ({ id: comment, anchor }));
    expect(planCommentReturn(here, { came, ids, addedIds: new Set([id(20)]) })).toEqual([
      ...came, { id: 8, anchor: null }, { id: 9, anchor: pin(10) }, { id: 13, anchor: pin(11) },
    ]);
  });
});

describe('what a second session adds', () => {
  const target = {
    objects: [{ id: id(1), kind: 'note' }, { id: id(2), kind: 'project', resourceType: 'project', resourceId: '9' }],
    connections: [{ id: id(3), sourceObjectId: id(1), targetObjectId: id(2), kind: 'reference', label: null }],
  };

  it('regression: objects keep their links, and their own references to each other, under new ids', () => {
    const source = {
      objects: [
        { id: id(10), kind: 'note', canvasData: { x: 5, y: -5, w: 300 }, content: { title: 'A', shows: id(11).toUpperCase(), byId: { [id(11)]: 1 } } },
        { id: id(11), kind: 'note', canvasData: null, content: null },
      ],
      connections: [{ id: id(12), sourceObjectId: id(10), targetObjectId: id(11), kind: 'feeds', label: 'x', metadata: { from: id(10) } }],
    };
    const plan = planGraphMerge(target, source, { x: 100, y: 20 }, numbered(20));
    expect(plan.objects).toMatchObject([
      { id: id(20), canvasData: { x: 105, y: 15, w: 300 }, content: { title: 'A', shows: id(21), byId: { [id(21)]: 1 } } },
      { id: id(21), canvasData: { x: 100, y: 20 }, content: null },
    ]);
    expect(plan.connections).toMatchObject([{ id: id(22), sourceObjectId: id(20), targetObjectId: id(21), kind: 'feeds', metadata: { from: id(20) } }]);
  });

  it('regression: a record both sessions show is one object, and the links to it stay', () => {
    const source = {
      objects: [{ id: id(10), kind: 'project', resourceType: 'project', resourceId: '9' }, { id: id(11), kind: 'note' }],
      connections: [
        { id: id(12), sourceObjectId: id(11), targetObjectId: id(10), kind: 'feeds' },
        { id: id(13), sourceObjectId: id(11), targetObjectId: id(10), kind: 'feeds' },
        { id: id(14), sourceObjectId: id(11), targetObjectId: id(99), kind: 'feeds' },
      ],
    };
    const plan = planGraphMerge(target, source, { x: 0, y: 0 }, numbered(20));
    expect(plan.objects.map((object) => object.id)).toEqual([id(20)]);
    expect(plan.ids.get(id(10))).toBe(id(2));
    expect(plan.connections.map(({ sourceObjectId, targetObjectId }) => [sourceObjectId, targetObjectId])).toEqual([[id(20), id(2)]]);
  });

  it('leaves every other value as it is', () => {
    const value = { n: 1, no: null, yes: true, text: `see ${id(1)}`, list: [id(1), 'x'] };
    expect(withNewIds(value, new Map([[id(1), id(2)]]))).toEqual({ ...value, list: [id(2), 'x'] });
  });
});

const access = (over: Partial<SessionAgentAccess> = {}): SessionAgentAccess => ({ objects: {}, default: 'read', askFirst: [], acceptance: [], ...over });
const agent = (rowId: string, agentRef: string, stored: unknown): AgentAssignment => ({
  id: rowId, agentHandle: 1, agentKind: 'registered', agentRef, scope: 'canvas', scopeId: 's', projectId: null, executionScope: 'project', role: 'default',
  name: agentRef, governance: null, session: { taskTemplate: `do ${rowId}`, model: null, access: stored }, addedBy: 'ann', createdAt: '', updatedAt: '',
});

describe('the agents of both sessions', () => {
  const objects = { ids: new Map([[id(10), id(20)], [id(11), id(1)]]), addedIds: [id(20)], targetIds: [id(1), id(2)] };

  it('regression: an agent in both has one row, and may do with the added objects what it might in the second', () => {
    const plan = planAgentMerge([agent('t', 'x', access({ default: 'edit' }))], [agent('s', 'x', access({ objects: { [id(10)]: 'ask' } }))], refs, objects);
    expect(plan).toEqual({ added: [], changed: [{ id: 't', access: access({ default: 'edit', objects: { [id(20)]: 'ask' } }) }] });
  });

  it('regression: what an agent was never given in its own session stays closed to it', () => {
    const plan = planAgentMerge([agent('t', 'x', access({ default: 'edit' }))], [agent('s', 'y', access({ default: 'edit', objects: { [id(11)]: 'read' } }))], refs, objects);
    expect(plan.changed).toEqual([{ id: 't', access: access({ default: 'edit', objects: { [id(20)]: 'none' } }) }]);
    // `id(11)` is a record both show: the object the first already had.
    expect(plan.added).toEqual([{ from: expect.objectContaining({ id: 's' }), access: access({ default: 'edit', objects: { [id(1)]: 'read', [id(2)]: 'none' } }) }]);
  });

  it('regression: where the second asked about more, its objects are edited only after asking', () => {
    const askFirst: SessionAgentAccess['askFirst'] = ['canvas.objects.update'];
    const levelWith = (target: SessionAgentAccess) => planAgentMerge([agent('t', 'x', target)], [agent('s', 'x', access({ default: 'edit', askFirst }))], refs, objects)
      .changed[0]!.access.objects[id(20)];
    expect(levelWith(access())).toBe('ask');
    expect(levelWith(access({ askFirst }))).toBe('edit');
  });

  it('a stored access that cannot be read is carried over unread and grants nothing', () => {
    const plan = planAgentMerge([agent('t', 'x', { odd: 1 })], [agent('s', 'y', { odd: 2 })], refs, objects);
    expect(plan.changed).toEqual([]);
    expect(plan.added[0]!.access).toEqual({ odd: 2 });
  });

  it('objects are taken out of an access, and one that names none of them is left alone', () => {
    expect(accessWithout(access({ objects: { [id(1)]: 'edit', [id(2)]: 'ask' } }), new Set([id(2)]))).toEqual(access({ objects: { [id(1)]: 'edit' } }));
    expect(accessWithout(access(), new Set([id(2)]))).toBeNull();
    expect(accessWithout({ odd: 1 }, new Set([id(2)]))).toBeNull();
  });
});
