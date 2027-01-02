import { describe, expect, it } from 'vitest';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import { workspaceLeads } from './workspaceLeads';

const member = (id: string, name: string, patch: Partial<TeamRosterMember> = {}) => ({
  kind: 'agent', id, name, role: null, availability: 'available', avatarUrl: null, seat: null, domain: null, alwaysOn: false, locked: false, ...patch,
}) as TeamRosterMember;
const signedIn = { ready: true, hasTenant: true, tenantId: '12' }, signedOut = { ready: true, hasTenant: false, tenantId: null };
const members = [
  member('cto-t12', 'Grace'), member('seat:finance', 'CFO', { seat: 'CFO', locked: true }), member('made-early', 'CMO', { seat: 'CMO' }),
  member('counsel-t12', 'Counsel', { seat: 'Counsel' }), member('operations-t12', 'Operations', { seat: 'Operations' }),
  member('cro-t99', 'CRO', { hired: true }), member('w-1', 'CEO'), member('p1', 'Person', { kind: 'human' }),
];

describe('the leads of a workspace', () => {
  it('regression: they come from the roster, by the built-in table: no specialist, nobody hired, nobody who is only called so', () => {
    expect(workspaceLeads(members, signedIn).map(({ id, name, area }) => [id, name, area])).toEqual([
      ['cto-t12', 'Grace', 'make'], ['seat:finance', 'CFO', 'measure'], ['made-early', 'CMO', 'reach'],
    ]);
  });

  it('regression: signed out, each area has the lead of the built-in table', () => {
    expect(workspaceLeads([], signedOut).map(({ name, area }) => `${name} ${area}`)).toEqual(['CEO idea', 'CTO make', 'CRO run', 'CFO measure', 'CMO reach']);
  });

  it('nobody leads while it is not known who is looking, or the roster is not read', () => {
    expect(workspaceLeads(members, { ready: false, hasTenant: false, tenantId: null })).toEqual([]);
    expect(workspaceLeads([], signedIn)).toEqual([]);
  });

  it('regression: a lead is known by its seat and by its row, whichever the roster lists now', () => {
    const cfoOf = (row: TeamRosterMember) => workspaceLeads([row], signedIn)[0]!;
    for (const cfo of [cfoOf(member('seat:finance', 'CFO', { seat: 'CFO' })), cfoOf(member('cfo-t12', 'CFO', { seat: 'CFO' })), cfoOf(member('made-early', 'CFO', { seat: 'CFO' }))]) {
      for (const ref of [cfo.id, 'seat:finance', 'cfo-t12']) expect(cfo.is(ref), `${cfo.id} ${ref}`).toBe(true);
      for (const ref of ['cfo-t99', 'seat:growth', 'chat:1', 'cfo']) expect(cfo.is(ref), `${cfo.id} ${ref}`).toBe(false);
    }
  });

  it('an app\'s own agent called "cto" is not the workspace\'s', () => {
    expect(workspaceLeads(members, signedIn)[0]!.is('cto')).toBe(false);
  });
});
