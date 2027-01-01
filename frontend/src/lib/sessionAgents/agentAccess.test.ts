import { describe, expect, it } from 'vitest';
import type { SessionAgentAccess } from '@/lib/sessionAgentsApi';
import { askStateOf, objectChoice, withAsk, withDefaultChoice, withObjectChoice } from './agentAccess';
import { OBJECT_ID } from './sessionAgentTestkit';

const access = (patch: Partial<SessionAgentAccess> = {}): SessionAgentAccess => ({ objects: {}, default: 'ask', askFirst: [], ...patch });
const other = '22222222-2222-4222-8222-222222222222';

describe('what an agent may do with each object', () => {
  it('an object with no rule of its own follows the rest', () => {
    expect(objectChoice(access(), OBJECT_ID)).toBe('edit');
    expect(objectChoice(access({ default: 'read' }), OBJECT_ID)).toBe('read');
  });

  it('regression: a choice is kept under the id as the API stores it, and the rest\'s own choice needs no rule', () => {
    const id = 'AB111111-1111-4111-8111-111111111111';
    const hidden = withObjectChoice(access(), id, 'none');
    expect(hidden.objects).toEqual({ [id.toLowerCase()]: 'none' });
    expect(objectChoice(hidden, id)).toBe('none');
    expect(withObjectChoice(hidden, id, 'edit').objects).toEqual({});
  });
});

describe('asking before a change', () => {
  it('regression: one switch turns it on or off for every object it may change, and for no other', () => {
    const mixed = access({ objects: { [OBJECT_ID]: 'edit', [other]: 'none' } });
    expect(askStateOf(mixed)).toBe('some');
    expect(withAsk(mixed, true)).toMatchObject({ default: 'ask', objects: { [OBJECT_ID]: 'ask', [other]: 'none' } });
    expect(withAsk(mixed, false)).toMatchObject({ default: 'edit', objects: { [OBJECT_ID]: 'edit', [other]: 'none' } });
  });

  it('a change allowed later is asked about, unless the person said to ask about none', () => {
    expect(withDefaultChoice(access({ default: 'read' }), 'edit').default).toBe('ask');
    expect(withObjectChoice(access({ default: 'read', objects: { [other]: 'edit' } }), OBJECT_ID, 'edit').objects[OBJECT_ID]).toBe('edit');
  });
});
