import { describe, expect, it } from 'vitest';
import { HIDDEN_OBJECTS_NOTE } from '../canvas/agents/sessionAgentAccess';
import { boardDigestForReply, canvasBoardDigest, creationSessionIdFromMetadata, objectsForReply, CANVAS_DIGEST_MAX_CHARS } from './canvasBoardGrounding';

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
