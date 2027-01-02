import { expect, it } from 'vitest';
import type { SessionAgentAccess } from '@/lib/sessionAgentsApi';
import { seatLineOf } from './agentSeatLine';

const access = (patch: Partial<SessionAgentAccess> = {}): SessionAgentAccess => ({ objects: {}, default: 'edit', askFirst: [], ...patch });
const IDS = ['AAAA', 'bbbb', 'cccc'];

it('counts what the agent changes and what it only reads', () => {
  expect(seatLineOf(access(), IDS)).toEqual({ key: 'edit', changes: 3, reads: 0, asksFirst: false });
  expect(seatLineOf(access({ objects: { aaaa: 'read', bbbb: 'none' } }), IDS)).toEqual({ key: 'both', changes: 1, reads: 1, asksFirst: false });
  expect(seatLineOf(access({ default: 'read' }), IDS)).toMatchObject({ key: 'read', reads: 3 });
  expect(seatLineOf(access({ default: 'none' }), IDS)).toMatchObject({ key: 'none' });
});

it('a session with nothing in it says what the agent may do with what is added', () => {
  expect(['edit', 'read', 'none'].map((level) => seatLineOf(access({ default: level as 'edit' }), []).key)).toEqual(['emptyEdit', 'emptyRead', 'emptyNone']);
});

it('says it asks first only when it asks before every change it can make', () => {
  expect(seatLineOf(access({ default: 'ask' }), IDS).asksFirst).toBe(true);
  expect(seatLineOf(access({ objects: { aaaa: 'ask' } }), IDS).asksFirst).toBe(false);
  expect(seatLineOf(access({ default: 'read' }), IDS).asksFirst).toBe(false);
});

it('access that cannot be read is said to be so', () => {
  expect(seatLineOf(null, IDS)).toMatchObject({ key: 'unreadable', asksFirst: false });
});
