import { describe, it, expect } from 'vitest';
import {
  withDirectedMetadata,
  parseDirectedRecipients,
  isDirectedToParticipant,
  directedAgentRecipients,
  mentionRecipient,
  resolveRecipient,
  activeMentionToken,
  activeSigilToken,
  activeTicketToken,
  filterMentionCandidates,
  type DirectedRecipient,
} from './directedMessage';

const bob: DirectedRecipient = { kind: 'agent', ref: '42', name: 'Bob Developer' };
const ada: DirectedRecipient = { kind: 'human', ref: 'u_1', name: 'Ada Lovelace' };

describe('directed message metadata', () => {
  it('round-trips a recipient through metadata', () => {
    const meta = withDirectedMetadata(bob);
    expect(JSON.parse(meta!)).toEqual({ addressedTo: bob });
    expect(parseDirectedRecipients({ metadata: meta })).toEqual([bob]);
    expect(isDirectedToParticipant({ metadata: meta })).toBe(true);
  });

  it('preserves other metadata keys (e.g. attachments)', () => {
    const meta = withDirectedMetadata(bob, { attachments: [{ key: 'a' }] });
    expect(JSON.parse(meta!)).toMatchObject({ addressedTo: bob, attachments: [{ key: 'a' }] });
  });

  it('regression: stores who a message was put to, not what a surface also knows about them', () => {
    const drawn = { ...bob, area: 'reach' };
    expect(JSON.parse(withDirectedMetadata(drawn)!)).toEqual({ addressedTo: bob });
    expect(JSON.parse(withDirectedMetadata([drawn, ada])!)).toEqual({ addressedTo: { kind: 'group', members: [bob, ada] } });
  });

  it('is undefined when there is nothing to store', () => {
    expect(withDirectedMetadata(null)).toBeUndefined();
    expect(withDirectedMetadata(undefined)).toBeUndefined();
    expect(withDirectedMetadata([])).toBeUndefined();
  });

  it('treats a BRAIN turn (no addressedTo) as not directed', () => {
    expect(parseDirectedRecipients({ metadata: null })).toEqual([]);
    expect(parseDirectedRecipients({ metadata: JSON.stringify({ attachments: [] }) })).toEqual([]);
    expect(parseDirectedRecipients({ metadata: 'null' })).toEqual([]);
    expect(isDirectedToParticipant({ metadata: '{bad json' })).toBe(false);
  });
});

describe('group-addressed messages', () => {
  it('stores several recipients as a named group and reads every member back', () => {
    const meta = withDirectedMetadata([bob, ada], { creationSessionId: 's1' });
    expect(JSON.parse(meta!)).toEqual({ creationSessionId: 's1', addressedTo: { kind: 'group', members: [bob, ada] } });
    expect(parseDirectedRecipients({ metadata: meta })).toEqual([bob, ada]);
  });

  it('stores a one-member list as the plain single shape', () => {
    expect(JSON.parse(withDirectedMetadata([bob])!)).toEqual({ addressedTo: bob });
  });

  // A group turn is put to the agents it names — the BRAIN must stay idle for it,
  // exactly as for a single directed turn.
  it('counts a group turn as directed, so the BRAIN does not auto-reply', () => {
    expect(isDirectedToParticipant({ metadata: withDirectedMetadata([bob, ada]) })).toBe(true);
  });

  it('reads legacy group rows that stored bare refs, named by their ref', () => {
    const legacy = JSON.stringify({ addressedTo: { kind: 'group', refs: ['7', '', 9, '8'] } });
    expect(parseDirectedRecipients({ metadata: legacy })).toEqual([
      { kind: 'agent', ref: '7', name: '7' },
      { kind: 'agent', ref: '8', name: '8' },
    ]);
    expect(isDirectedToParticipant({ metadata: legacy })).toBe(true);
  });

  it('drops malformed members and treats an all-malformed group as not directed', () => {
    const partial = JSON.stringify({ addressedTo: { kind: 'group', members: [bob, { kind: 'robot', ref: 'x', name: 'X' }, { ref: 'y' }] } });
    expect(parseDirectedRecipients({ metadata: partial })).toEqual([bob]);
    const empty = JSON.stringify({ addressedTo: { kind: 'group', members: [{ ref: 'y' }] } });
    expect(isDirectedToParticipant({ metadata: empty })).toBe(false);
  });
});

describe('mentionRecipient', () => {
  const pool = [bob, ada];
  it('matches a leading @first-name', () => {
    expect(mentionRecipient('@Bob can you review', pool)).toEqual(bob);
    expect(mentionRecipient('  @ada ping', pool)).toEqual(ada);
  });
  it('returns null with no leading mention or no match', () => {
    expect(mentionRecipient('hello world', pool)).toBeNull();
    expect(mentionRecipient('@nobody hi', pool)).toBeNull();
    expect(mentionRecipient('mid @Bob mention', pool)).toBeNull();
  });
  it('regression: a name of several words written as one names its agent, before another whose name only starts like it', () => {
    const adaPrice: DirectedRecipient = { kind: 'agent', ref: 'w-1', name: 'Ada Price' };
    expect(mentionRecipient('@AdaPrice check the budget', [ada, adaPrice])).toEqual(adaPrice);
    const cfoDeputy: DirectedRecipient = { kind: 'agent', ref: 'w-2', name: 'CFO Deputy' };
    const cfo: DirectedRecipient = { kind: 'agent', ref: 'seat:finance', name: 'CFO' };
    expect(mentionRecipient('@CFO check the budget', [cfoDeputy, cfo])).toEqual(cfo);
  });
});

describe('activeMentionToken', () => {
  it('detects a token being typed at the caret', () => {
    expect(activeMentionToken('@ad', 3)).toEqual({ query: 'ad', start: 0, end: 3 });
    expect(activeMentionToken('hi @bo', 6)).toEqual({ query: 'bo', start: 3, end: 6 });
    expect(activeMentionToken('@', 1)).toEqual({ query: '', start: 0, end: 1 });
  });
  it('only fires at the caret inside the token', () => {
    // caret before the "@" → no token
    expect(activeMentionToken('@bob', 0)).toBeNull();
    // caret past a completed token followed by a space → no live token
    expect(activeMentionToken('@bob ', 5)).toBeNull();
  });
  it('never triggers on an email address (@ mid-word)', () => {
    expect(activeMentionToken('a@b', 3)).toBeNull();
    expect(activeMentionToken('me@host.com', 11)).toBeNull();
  });
});

describe('filterMentionCandidates', () => {
  const pool = [bob, ada];
  it('returns all on an empty query', () => {
    expect(filterMentionCandidates(pool, '')).toEqual(pool);
  });
  it('substring-matches case-insensitively', () => {
    expect(filterMentionCandidates(pool, 'a')).toEqual([ada]); // only "Ada Lovelace" contains 'a'
    expect(filterMentionCandidates(pool, 'bob')).toEqual([bob]);
    expect(filterMentionCandidates(pool, 'lovelace')).toEqual([ada]);
    expect(filterMentionCandidates(pool, 'zzz')).toEqual([]);
  });
  it('ranks a name-start match ahead of a later match', () => {
    const dev: DirectedRecipient = { kind: 'agent', ref: 'd', name: 'Devon' };
    // query 'de': "Devon" starts at 0, "Bob Developer" matches at index 4 → Devon first.
    expect(filterMentionCandidates([bob, dev], 'de')).toEqual([dev, bob]);
  });
});

describe('resolveRecipient', () => {
  it('an explicit BRAIN pick wins over a mention', () => {
    expect(resolveRecipient('brain', bob)).toBeNull();
  });
  it('an explicit participant wins over a mention', () => {
    expect(resolveRecipient(ada, bob)).toEqual(ada);
  });
  it('falls back to the mention, then the BRAIN', () => {
    expect(resolveRecipient(null, bob)).toEqual(bob);
    expect(resolveRecipient(null, null)).toBeNull();
  });
});

describe('directedAgentRecipients', () => {
  it('returns the single agent', () => {
    expect(directedAgentRecipients(bob)).toEqual([bob]);
  });
  it('omits humans and fans a group out to its agents', () => {
    expect(directedAgentRecipients({ kind: 'group', members: [bob, ada] })).toEqual([bob]);
  });
  it('fans an array of recipients', () => {
    const carol: DirectedRecipient = { kind: 'agent', ref: 'c', name: 'Carol' };
    expect(directedAgentRecipients([ada, bob, carol])).toEqual([bob, carol]);
  });
  it('treats a missing kind as an agent so a dropped kind still replies', () => {
    expect(directedAgentRecipients({ ref: '42', name: 'Bob' } as DirectedRecipient)).toEqual([
      { kind: 'agent', ref: '42', name: 'Bob' },
    ]);
  });
  it('dedupes the same agent listed twice', () => {
    expect(directedAgentRecipients([bob, bob])).toEqual([bob]);
  });
  it('returns empty for null / human-only', () => {
    expect(directedAgentRecipients(null)).toEqual([]);
    expect(directedAgentRecipients(ada)).toEqual([]);
  });
});

describe('activeSigilToken', () => {
  it('reads an in-progress token for any sigil, at the start or after whitespace', () => {
    expect(activeSigilToken('@ad', 3, '@')).toEqual({ query: 'ad', start: 0, end: 3 });
    expect(activeSigilToken('see #12', 7, '#')).toEqual({ query: '12', start: 4, end: 7 });
  });

  it('is null inside an email address, past a space, or across a second sigil', () => {
    expect(activeSigilToken('a@b', 3, '@')).toBeNull();
    expect(activeSigilToken('@ad bo', 6, '@')).toBeNull();
    expect(activeSigilToken('@a@b', 4, '@')).toBeNull();
    expect(activeSigilToken('@', 0, '@')).toBeNull();
  });

  it('regression: the mention and ticket readers are the one sigil reader', () => {
    expect(activeMentionToken('hi @bo', 6)).toEqual(activeSigilToken('hi @bo', 6, '@'));
    expect(activeTicketToken('hi #bo', 6)).toEqual(activeSigilToken('hi #bo', 6, '#'));
    expect(activeTicketToken('a#b', 3)).toBeNull();
  });
});
