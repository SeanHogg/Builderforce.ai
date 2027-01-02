import { describe, expect, it, vi } from 'vitest';

const reads = vi.hoisted(() => ({ graph: vi.fn() }));
vi.mock('../publicApi/publicCanvasBoardService', () => ({ readPublicBoardGraph: reads.graph }));
vi.mock('../canvas/agents/sessionAgentAssignments', () => ({ findSessionAgents: async () => [] }));
vi.mock('./sessionAccess', () => ({
  resolveSessionAccess: async (_db: unknown, id: string) => ({ role: 'viewer', session: { id, tenantId: 7, segmentId: '99999999-9999-4999-8999-999999999999', title: 'Plan', status: 'active' } }),
}));

import { tableDb } from '../../../test/tableDb';
import { HIDDEN_OBJECTS_NOTE } from '../canvas/agents/sessionAgentAccess';
import { boardDigestForReply, canvasBoardDigest, creationSessionIdFromMetadata, loadCanvasBoardGrounding, objectsForReply, CANVAS_DIGEST_MAX_CHARS } from './canvasBoardGrounding';

const BOARD = 'bf886fc1-50e4-49db-8832-1d77343776a5';

describe('creationSessionIdFromMetadata', () => {
  it('reads the board the canvas tagged its message with', () => {
    expect(creationSessionIdFromMetadata(JSON.stringify({ creationSessionId: BOARD, addressedTo: { kind: 'agent' } }))).toBe(BOARD);
  });

  it('ignores a message with no board, a non-uuid, and malformed metadata', () => {
    expect(creationSessionIdFromMetadata(null)).toBeNull();
    expect(creationSessionIdFromMetadata(JSON.stringify({ addressedTo: { kind: 'agent' } }))).toBeNull();
    expect(creationSessionIdFromMetadata(JSON.stringify({ creationSessionId: "1' OR 1=1" }))).toBeNull();
    expect(creationSessionIdFromMetadata('{not json')).toBeNull();
  });
});

describe('objectsForReply', () => {
  const open = { id: 'aaaaaaaa-0000-4000-8000-000000000001' };
  const closed = { id: 'aaaaaaaa-0000-4000-8000-000000000002' };
  const assigned = (access: unknown) => ({ session: { access } }) as Parameters<typeof objectsForReply>[1][number];
  const limited = { objects: { [closed.id]: 'none' }, default: 'read', askFirst: [], acceptance: [] };

  it('regression: the reply of an assigned agent is grounded on the objects its saved access lets it read', () => {
    expect(objectsForReply([open, closed], [assigned(limited)])).toEqual([open]);
    expect(objectsForReply([open, closed], [assigned({ ...limited, objects: { [open.id]: 'edit' }, default: 'none' })])).toEqual([open]);
  });

  it('an access that cannot be read, or an id that names two agents, reads nothing', () => {
    expect(objectsForReply([open], [assigned({ default: 'everything' })])).toEqual([]);
    expect(objectsForReply([open], [assigned(limited), assigned(limited)])).toEqual([]);
  });

  it('an agent nobody assigned is grounded on the whole board', () => {
    expect(objectsForReply([open, closed], [])).toEqual([open, closed]);
  });
});

describe('boardDigestForReply', () => {
  const note = (n: number, title: string) => ({ id: `aaaaaaaa-0000-4000-8000-00000000000${n}`, kind: 'note', content: { title } });
  const [open, closed, secret] = [note(1, 'Plan'), note(2, 'Payroll'), note(3, 'Layoffs')] as const;
  const seeing = (objects: Record<string, string>, fallback: string) =>
    [{ session: { access: { objects, default: fallback, askFirst: [], acceptance: [] } } }] as unknown as Parameters<typeof boardDigestForReply>[2];

  it('regression: an agent that may not read every object is told that some are hidden, never which ones or how many', () => {
    const access = seeing({ [open.id]: 'read' }, 'none');
    const digest = boardDigestForReply('Plan', [open, closed, secret], access)!;
    expect(digest).toContain(HIDDEN_OBJECTS_NOTE);
    expect(digest).toContain('Board objects you can see (1):\n- [note] Plan');
    expect(digest).not.toMatch(/Payroll|Layoffs/);
    // The same words whatever is hidden.
    expect(boardDigestForReply('Plan', [open, closed], access)).toBe(digest);
  });

  it('regression: with every object hidden the agent is still told of the board, and that it sees none of it', () => {
    const digest = boardDigestForReply('Plan', [closed, secret], seeing({}, 'none'))!;
    expect(digest).toContain('the Creation Canvas board "Plan"');
    expect(digest).toContain(HIDDEN_OBJECTS_NOTE);
    expect(digest).toContain('Board objects you can see: none.');
    expect(boardDigestForReply('Plan', [closed], seeing({}, 'none'))).toBe(digest);
  });

  it('with nothing hidden it says nothing of it, and an empty board is no board', () => {
    expect(boardDigestForReply('Plan', [open, closed], [])).toBe(canvasBoardDigest('Plan', [open, closed]));
    expect(boardDigestForReply('Plan', [open], seeing({}, 'read'))).not.toContain(HIDDEN_OBJECTS_NOTE);
    expect(boardDigestForReply('Plan', [], seeing({}, 'none'))).toBeNull();
  });
});

describe('loadCanvasBoardGrounding', () => {
  const object = (id: string, kind: string, title: string, resourceType: string | null = null, resourceId: string | null = null) => ({ id, kind, resourceType, resourceId, content: { title } });
  const OBJECTS = [
    object('a', 'note', 'Plan'), object('b', 'project', 'Launch', 'project', '1'), object('c', 'project', 'Acquisition', 'project', '9'),
    object('d', 'table', 'Interviews', 'chat', '3'), object('e', 'table', 'Standup', 'chat', '4'), object('f', 'chat', 'Brain', 'chat', '3'),
  ];
  const ROWS = { projects: [{ id: 1 }], brain_chats: [{ id: 3, ownerId: 'ann', visibility: 'locked' }, { id: 4, ownerId: 'bob', visibility: 'shared' }] };
  const load = (database: never) => loadCanvasBoardGrounding(database, {} as never, 7, 'ann', JSON.stringify({ creationSessionId: BOARD }), 'seat:cmo');

  it('regression: a digest holds only what everybody who reads the reply may read', async () => {
    reads.graph.mockResolvedValue({ objects: OBJECTS, connections: [] });
    const digest = (await load(tableDb(ROWS).db))!;
    expect(digest).toContain('Board objects you can see (3)');
    for (const title of ['Plan', 'Launch', 'Standup']) expect(digest).toContain(title);
    expect(digest).not.toMatch(/Acquisition|Interviews/);
    expect(digest).toContain(HIDDEN_OBJECTS_NOTE);
  });

  it('regression: it takes as many questions for many objects as for one, and the conversation itself is not asked about', async () => {
    reads.graph.mockResolvedValue({ objects: Array.from({ length: 50 }, (_, at) => object(`o${at}`, 'project', `P${at}`, 'project', String(at + 1))), connections: [] });
    const many = tableDb(ROWS);
    await load(many.db);
    expect(many.asked).toEqual(['projects']);
    reads.graph.mockResolvedValue({ objects: [OBJECTS[0], OBJECTS[5]], connections: [] });
    const none = tableDb(ROWS);
    expect(await load(none.db)).not.toContain(HIDDEN_OBJECTS_NOTE);
    expect(none.asked).toEqual([]);
  });
});

describe('canvasBoardDigest', () => {
  // The shape session bf886fc1 held when the CMO said there was no competitor research.
  const competitor = {
    id: 'c1', kind: 'competitor',
    content: {
      kind: 'competitor', title: 'Fooducate', status: 'Researching',
      summary: 'Closest to NutriPlan on recipe nutrition, but no grocery list or budget tracking.',
      strengths: ['Letter grading is sticky'], weaknesses: ['No grocery list generation'],
      pricingModel: 'Freemium with in-app purchases',
      sources: [{ url: 'https://example.com/fooducate', title: 'Fooducate pricing' }],
      website: 'fooducate.com',
    },
  };

  it('names every competitor card with its findings, so the agent answers from the board', () => {
    const digest = canvasBoardDigest('Food App', [competitor])!;
    expect(digest).toContain('"Food App"');
    expect(digest).toContain('[competitor] Fooducate — Researching');
    expect(digest).toContain('no grocery list or budget tracking');
    expect(digest).toContain('weaknesses: No grocery list generation');
    expect(digest).toContain('sources: Fooducate pricing: https://example.com/fooducate');
    expect(digest).toContain('never say something does not exist');
  });

  it('leaves out the conversation itself and rendering plumbing', () => {
    const digest = canvasBoardDigest('Food App', [
      competitor,
      { id: 'b', kind: 'chat', content: { kind: 'chat', title: 'Brain' } },
      { id: 'w', kind: 'browser', content: { kind: 'browser', title: 'Site', frameable: true, httpStatus: 0, agentRef: 'cmo-t14' } },
    ])!;
    expect(digest).not.toContain('[chat]');
    expect(digest).toContain('[browser] Site');
    expect(digest).not.toContain('frameable');
    expect(digest).not.toContain('cmo-t14');
  });

  it('says nothing for a board with no work on it', () => {
    expect(canvasBoardDigest('Empty', [])).toBeNull();
    expect(canvasBoardDigest('Only chat', [{ id: 'b', kind: 'chat', content: { title: 'Brain' } }])).toBeNull();
  });

  it('stays inside its budget on a huge board and says how much it showed', () => {
    const many = Array.from({ length: 400 }, (_, index) => ({
      id: `o${index}`, kind: 'note',
      content: { title: `Note ${index}`, summary: 'x'.repeat(380) },
    }));
    const digest = canvasBoardDigest('Big', many)!;
    expect(digest.length).toBeLessThan(CANVAS_DIGEST_MAX_CHARS + 1_000);
    expect(digest).toMatch(/Board objects \(400, the first \d+ shown\)/);
  });
});
