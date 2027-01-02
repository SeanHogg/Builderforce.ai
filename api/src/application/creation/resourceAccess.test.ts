import { describe, expect, it } from 'vitest';
import { tableDb } from '../../../test/tableDb';
import { INT4_MAX } from '../../domain/shared/int4';
import { EVERY_TEAMMATE } from '../brain/chatAccess';
import { closedResources, unreadableObjects, validateResourceAccess } from './resourceAccess';
import { RESOURCE_CHECKS } from './resourceAvailability';

const WORKFLOW = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CEREMONY = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const READER = { tenantId: 7, segmentId: '99999999-9999-4999-8999-999999999999', userId: 'ann' };

const object = (id: string, resourceType: string | null, resourceId: string | null) => ({ id, kind: 'note', resourceType, resourceId });

/** One of each type that is there for the reader, as its table answers. */
const THERE: Record<string, unknown[]> = {
  projects: [{ id: 1 }], tasks: [{ id: 2 }], workflows: [{ id: WORKFLOW }], brain_chats: [{ id: 3, ownerId: 'bob', visibility: 'shared' }],
  ide_agents: [{ id: 'writer' }], ceremony_sessions: [{ id: CEREMONY }], tenant_members: [{ id: 'bob' }],
};
const OPEN: Array<[type: string, id: string, closed: string]> = [
  ['project', '1', '9'], ['task', '2', '9'], ['workflow', WORKFLOW.toUpperCase(), CEREMONY], ['chat', '3', '9'],
  ['agent', 'writer', 'ghost'], ['ceremony', CEREMONY, WORKFLOW], ['staff', 'bob', 'carol'],
];

describe('which objects a reader may open', () => {
  it('every type that is checked is tried here', () => {
    expect(OPEN.map(([type]) => type).sort()).toEqual(Object.keys(RESOURCE_CHECKS).sort());
  });

  it.each(OPEN)('a %s is readable where it is the reader\'s to use, and only there', async (type, open, closed) => {
    const { db } = tableDb(THERE);
    const objects = [object('open', type, open), object('closed', type, closed), object('own', null, null)];
    expect([...await unreadableObjects(db, objects, READER)]).toEqual(['closed']);
    expect(await validateResourceAccess(db, [objects[0]!, objects[2]!], READER.tenantId, READER.segmentId, READER.userId)).toBeNull();
    expect(await validateResourceAccess(db, objects, READER.tenantId, READER.segmentId, READER.userId)).toEqual(expect.any(String));
  });

  it('without a segment nothing that stands for a resource is readable, and the board\'s own objects are', async () => {
    const { db, asked } = tableDb(THERE);
    expect([...await unreadableObjects(db, [object('a', 'project', '1'), object('b', null, null)], { ...READER, segmentId: null })]).toEqual(['a']);
    expect(asked).toEqual([]);
  });

  it('regression: it takes as many questions for many objects as for one', async () => {
    const one = tableDb(THERE), many = tableDb(THERE);
    await unreadableObjects(one.db, [object('a', 'project', '1'), object('b', 'staff', 'bob')], READER);
    await unreadableObjects(many.db, Array.from({ length: 200 }, (_, at) => object(`o${at}`, at % 2 ? 'project' : 'staff', String(at + 1))), READER);
    expect(many.asked.sort()).toEqual(one.asked.sort());
  });

  it('no objects, no question', async () => {
    const { db, asked } = tableDb(THERE);
    const closed = await closedResources(db, [], READER);
    expect(closed({ resourceType: null, resourceId: null })).toBe(false);
    expect(asked).toEqual([]);
  });
});

describe('where a resource is looked for', () => {
  /** What is asked about a type: its id, the table it is in, and the columns that hold it to the workspace and its segment. */
  const ASKED: Array<[type: string, id: string, table: string, columns: string[]]> = [
    ['project', '1', 'projects', ['"projects"."tenant_id"', '"projects"."segment_id"']],
    ['task', '2', 'tasks', ['"projects"."tenant_id"', '"tasks"."segment_id"']],
    ['workflow', WORKFLOW, 'workflow_definitions', ['"workflow_definitions"."tenant_id"', '"workflow_definitions"."segment_id"']],
    ['workflow', WORKFLOW, 'workflows', ['"workflows"."tenant_id"', '"workflows"."segment_id"']],
    ['chat', '3', 'brain_chats', ['"brain_chats"."tenant_id"']],
    ['agent', '4', 'agent_registrations', ['"agent_registrations"."tenant_id"', '"agent_registrations"."segment_id"']],
    ['agent', WORKFLOW, 'agent_registrations', ['"agent_registrations"."tenant_id"', '"agent_registrations"."segment_id"']],
    ['agent', 'writer', 'ide_agents', ['"ide_agents"."tenant_id"']],
    ['ceremony', CEREMONY, 'ceremony_sessions', ['"ceremony_sessions"."tenant_id"', '"ceremony_sessions"."segment_id"']],
    ['staff', 'bob', 'tenant_members', ['"tenant_members"."tenant_id"']],
  ];

  it.each(ASKED)('regression: a %s (%s) is looked for in %s only within the reader\'s own workspace and segment', async (type, id, table, columns) => {
    const { db, conditions } = tableDb({});
    await closedResources(db, [object('a', type, id)], READER);
    const [asked, ...more] = conditions(table);
    expect(more).toEqual([]);
    for (const column of columns) {
      const at = Number(asked!.sql.split(`${column} = $`)[1]?.match(/^\d+/)?.[0]);
      expect(asked!.params[at - 1], column).toBe(column.endsWith('"tenant_id"') ? READER.tenantId : READER.segmentId);
    }
  });

  it.each(['project', 'task', 'chat', 'agent'])('regression: a %s number that no row can have is not there, and is not asked about', async (type) => {
    const { db, asked } = tableDb({});
    const closed = await closedResources(db, [object('a', type, String(INT4_MAX + 1))], READER);
    expect(closed(object('a', type, String(INT4_MAX + 1)))).toBe(true);
    expect(asked).toEqual([]);
    await closedResources(db, [object('a', type, String(INT4_MAX))], READER);
    expect(asked).not.toEqual([]);
  });
});

describe('an object that stands for a locked chat', () => {
  const LOCKED = { brain_chats: [{ id: 3, ownerId: 'bob', visibility: 'locked' }] };
  const unreadable = async (rows: Record<string, unknown[]>, userId: typeof READER.userId | typeof EVERY_TEAMMATE) =>
    [...await unreadableObjects(tableDb(rows).db, [object('a', 'chat', '3')], { ...READER, userId })];

  it('regression: is readable to its owner and its members, and to nobody else', async () => {
    expect(await unreadable(LOCKED, 'ann')).toEqual(['a']);
    expect(await unreadable(LOCKED, 'bob')).toEqual([]);
    expect(await unreadable({ ...LOCKED, chat_members: [{ chatId: 3 }] }, 'ann')).toEqual([]);
  });

  it('regression: is not for what several people read together, and a shared one is', async () => {
    expect(await unreadable({ ...LOCKED, chat_members: [{ chatId: 3 }] }, EVERY_TEAMMATE)).toEqual(['a']);
    expect(await unreadable(THERE, EVERY_TEAMMATE)).toEqual([]);
  });
});
