import { loadRunAdmission } from './runAdmission';
import { describe, expect, it, vi } from 'vitest';
import type { Capability, CapabilityProvider } from '@builderforce/agent-tools';

import { stripClientPolicyGates } from '../runDispatchPayload';
import {
  dispatchWritePaths,
  isWriteScopedTicket,
  resolveRunWritePaths,
  taskIsWriteScoped,
  runScopeInputs,
  SCOPED_RUN_CAPABILITIES,
  scopeRunProvider,
  stampRunWritePaths,
  taskRunWritePaths,
} from './runWritePaths';

const PROPOSALS = '.builderforce/conversion/proposed/';

const fakeWrite = () => ({
  writeFile: vi.fn(async () => ({ ok: true })),
  editFile: vi.fn(async () => ({ ok: true })),
  deleteFile: vi.fn(async () => ({ ok: true, deleted: true })),
});

/** The payload's own allowlist, read through the public seam (a ticket with no scope). */
const readRunWritePaths = (payload: string | null) => taskRunWritePaths(payload, null);
/** A scoped provider's `repoWrite`, through the public seam. */
const scopeRepoWrite = (inner: ReturnType<typeof fakeWrite>, prefixes: string[]) =>
  scopeRunProvider({ capabilities: new Set<Capability>(['repo.write']), repoWrite: inner } as unknown as CapabilityProvider, prefixes).repoWrite!;
const isAllowedWritePath = async (path: string, prefixes: string[]) => {
  const inner = fakeWrite();
  await scopeRepoWrite(inner, prefixes).writeFile(path, '{}');
  return inner.writeFile.mock.calls.length === 1;
};

/** A db whose one `select … leftJoin … limit` returns the execution row: its payload and its ticket's `write_paths`. */
const dbWith = (payload: string | null, taskWritePaths: unknown = null) => ({
  select: () => ({ from: () => ({ leftJoin: () => ({ where: () => ({ limit: async () => (payload === null ? [] : [{ payload, taskWritePaths }]) }) }) }) }),
}) as never;

describe('run write-path allowlist', () => {
  it('stamps the allowlist without losing what the payload already carried', () => {
    const payload = stampRunWritePaths(JSON.stringify({ runAuthority: { kind: 'human', by: 'u1' } }), [PROPOSALS]);
    expect(JSON.parse(payload)).toEqual({ runAuthority: { kind: 'human', by: 'u1' }, writePaths: [PROPOSALS] });
    expect(readRunWritePaths(payload)).toEqual([PROPOSALS]);
  });

  it('refuses to stamp a non-JSON payload rather than run unscoped', () => {
    expect(() => stampRunWritePaths('free text', [PROPOSALS])).toThrow();
  });

  it('reads no allowlist from an ordinary payload', () => {
    expect(readRunWritePaths(JSON.stringify({ runAuthority: {} }))).toBeNull();
    expect(readRunWritePaths('free text')).toBeNull();
    expect(readRunWritePaths(null)).toBeNull();
  });

  it('allows paths inside a prefix and nothing that climbs out of it', async () => {
    expect(await isAllowedWritePath(`${PROPOSALS}srv-get-x.json`, [PROPOSALS])).toBe(true);
    expect(await isAllowedWritePath(`./${PROPOSALS}srv-get-x.json`, [PROPOSALS])).toBe(true);
    expect(await isAllowedWritePath('handlers/srv-get-x.json', [PROPOSALS])).toBe(false);
    expect(await isAllowedWritePath(`${PROPOSALS}../../../handlers/x.json`, [PROPOSALS])).toBe(false);
    expect(await isAllowedWritePath('anything.json', [])).toBe(false);
  });

  it('regression: a prefix that normalises to nothing allows nothing (round 5, M1)', async () => {
    for (const empty of ['./', '/', '', '.', '\\']) {
      expect(await isAllowedWritePath('handlers/srv-get-x.json', [empty])).toBe(false);
      expect(readRunWritePaths(JSON.stringify({ writePaths: [empty] }))).toEqual([]);
    }
    expect(readRunWritePaths(JSON.stringify({ writePaths: ['../', 'a/../../b/', `./${PROPOSALS}`] }))).toEqual([PROPOSALS]);
  });

  it('regression: a scoped run cannot write, edit or delete a live handler', async () => {
    const inner = fakeWrite();
    const scoped = scopeRepoWrite(inner as never, [PROPOSALS]);
    const wrote = await scoped.writeFile('handlers/srv-get-x.json', '{}');
    const edited = await scoped.editFile('handlers/srv-get-x.json', 'a', 'b');
    const deleted = await scoped.deleteFile('handlers/srv-get-x.json');
    for (const r of [wrote, edited, deleted]) {
      expect(r.ok).toBe(false);
      expect((r as { error?: string }).error).toContain(PROPOSALS);
    }
    expect(inner.writeFile).not.toHaveBeenCalled();
    expect(inner.editFile).not.toHaveBeenCalled();
    expect(inner.deleteFile).not.toHaveBeenCalled();

    await scoped.writeFile(`${PROPOSALS}srv-get-x.json`, '{}');
    expect(inner.writeFile).toHaveBeenCalledWith(`${PROPOSALS}srv-get-x.json`, '{}', undefined);
  });
});

describe('ticket-bound scope (round 4, M2)', () => {
  it('regression: an execution of a conversion ticket is scoped even when its payload carries nothing', async () => {
    // A lane-entry trigger, a resident backfill, a manual Run, triage, an approval replay
    // and self-heal all dispatch with their own payload — none of them carries `writePaths`.
    await expect(resolveRunWritePaths(loadRunAdmission(dbWith(JSON.stringify({ runAuthority: { kind: 'autonomous' } }), [PROPOSALS]), 3, 9))).resolves.toEqual([PROPOSALS]);
    await expect(resolveRunWritePaths(loadRunAdmission(dbWith('free text', [PROPOSALS]), 3, 9))).resolves.toEqual([PROPOSALS]);
  });

  it('regression: an old ticket stays scoped however many runs came after it (no 50-entry history)', async () => {
    for (let run = 0; run < 60; run += 1) {
      await expect(resolveRunWritePaths(loadRunAdmission(dbWith(JSON.stringify({ runAuthority: { kind: 'autonomous' } }), [PROPOSALS]), 3, 1000 + run))).resolves.toEqual([PROPOSALS]);
    }
  });

  it('leaves an ordinary ticket’s execution unscoped', async () => {
    await expect(resolveRunWritePaths(loadRunAdmission(dbWith(JSON.stringify({}), null), 3, 9))).resolves.toBeNull();
  });

  it('regression: an execution row that cannot be found refuses the run start rather than running unscoped', async () => {
    await expect(resolveRunWritePaths(loadRunAdmission(dbWith(null), 3, 9))).rejects.toThrow(/execution 9/);
  });

  it('regression: a payload can only NARROW a ticket’s scope, never widen or replace it (round 5, M1)', () => {
    // A payload that would widen the conversion ticket's scope stays inside PROPOSALS_DIR.
    for (const wider of [['./'], ['handlers/'], ['/'], ['docs/']]) {
      const allowed = taskRunWritePaths(stampRunWritePaths('{}', wider), [PROPOSALS])!;
      expect(allowed.every((p) => p.startsWith(PROPOSALS))).toBe(true);
    }
    expect(taskRunWritePaths(stampRunWritePaths('{}', ['handlers/']), [PROPOSALS])).toEqual([]);
    // A payload prefix inside the ticket's narrows it; one around it leaves the ticket's.
    expect(taskRunWritePaths(stampRunWritePaths('{}', [`${PROPOSALS}a/`]), [PROPOSALS])).toEqual([`${PROPOSALS}a/`]);
    expect(taskRunWritePaths(stampRunWritePaths('{}', ['.builderforce/']), [PROPOSALS])).toEqual([PROPOSALS]);
    // Without a ticket scope the payload's stands; an empty list allows nothing.
    expect(taskRunWritePaths(stampRunWritePaths('{}', ['docs/']), null)).toEqual(['docs/']);
    expect(taskRunWritePaths(null, [])).toEqual([]);
    expect(taskRunWritePaths(null, 'not a list')).toBeNull();
  });

  it('regression: a client payload’s writePaths is stripped at the route (round 5, M1)', () => {
    const stripped = stripClientPolicyGates(JSON.stringify({ chatId: 7, writePaths: ['./'], policyGates: [] }));
    expect(JSON.parse(stripped!)).toEqual({ chatId: 7 });
    expect(stripClientPolicyGates(JSON.stringify({ chatId: 7 }))).toBe(JSON.stringify({ chatId: 7 }));
  });

  it('regression: a dispatcher whose payload carries a wider scope still gets the ticket’s', async () => {
    const db = { select: vi.fn() } as never;
    await expect(dispatchWritePaths(db, 3, { id: 41, writePaths: [PROPOSALS] }, stampRunWritePaths('{}', ['./']))).resolves.toEqual([]);
    await expect(dispatchWritePaths(db, 3, { id: 41, writePaths: [PROPOSALS] }, stampRunWritePaths('{}', [PROPOSALS]))).resolves.toEqual([PROPOSALS]);
  });

  it('dispatchWritePaths uses a loaded row, and reads the ticket only when the row lacks the column', async () => {
    const select = vi.fn(() => ({ from: () => ({ where: async () => [{ writePaths: [PROPOSALS] }] }) }));
    const db = { select } as never;
    await expect(dispatchWritePaths(db, 3, { id: 41, writePaths: null }, undefined)).resolves.toBeNull();
    expect(select).not.toHaveBeenCalled();
    await expect(dispatchWritePaths(db, 3, { id: 41 }, undefined)).resolves.toEqual([PROPOSALS]);
    expect(select).toHaveBeenCalledTimes(1);
  });
});

describe('cloud run host inputs (round 4, M6)', () => {
  it('regression: a write-scoped execution gets no sandbox, only the allowlisted capabilities and no spawner', () => {
    const sandbox = { id: 'container' };
    const runCaps = new Set<Capability>(['repo.read', 'repo.write', 'shell', 'orchestrate', 'prd.write']);
    const scoped = runScopeInputs([PROPOSALS], sandbox);
    expect(scoped).toMatchObject({ scoped: true, sandbox: undefined, mayDelegate: false });
    expect([...scoped.capabilities(runCaps)].sort()).toEqual(['repo.read', 'repo.write']);
  });

  it('an ordinary execution keeps its sandbox, capabilities and spawner', () => {
    const sandbox = { id: 'container' };
    const runCaps = new Set<Capability>(['repo.read', 'shell']);
    const plain = runScopeInputs(null, sandbox);
    expect(plain).toMatchObject({ scoped: false, sandbox, mayDelegate: true });
    expect(plain.capabilities(runCaps)).toBe(runCaps);
  });
});

describe('isWriteScopedTicket / taskIsWriteScoped (round 7, M7)', () => {
  it('a ticket with a stored allowlist is write-scoped; null or a non-list is not', () => {
    expect(isWriteScopedTicket([PROPOSALS])).toBe(true);
    expect(isWriteScopedTicket(null)).toBe(false);
    expect(isWriteScopedTicket(undefined)).toBe(false);
    expect(isWriteScopedTicket('nope')).toBe(false);
  });

  it('regression: an EMPTY stored list scopes the ticket to nothing — it is still write-scoped, never unscoped', () => {
    expect(isWriteScopedTicket([])).toBe(true);
    expect(isWriteScopedTicket(['../', './'])).toBe(true);
  });

  it('regression: reads the ticket row by id within the tenant', async () => {
    const where = vi.fn(async () => [{ writePaths: [PROPOSALS] }]);
    const db = { select: () => ({ from: () => ({ where }) }) } as never;
    await expect(taskIsWriteScoped(db, 3, 41)).resolves.toBe(true);
    expect(where).toHaveBeenCalledTimes(1);
  });

  it('a missing ticket row is not write-scoped', async () => {
    const db = { select: () => ({ from: () => ({ where: async () => [] }) }) } as never;
    await expect(taskIsWriteScoped(db, 3, 41)).resolves.toBe(false);
  });
});

describe('scoped provider is an ALLOWLIST (round 4, M7)', () => {
  const provider = () => ({
    repoRead: { read: vi.fn() },
    symbols: { find: vi.fn() },
    repoWrite: fakeWrite(),
    shell: { run: vi.fn(), git: { sync: vi.fn() } },
    prd: { write: vi.fn() },
    memory: { remember: vi.fn() },
    workspaceMemory: { remember: vi.fn() },
    skillAuthor: { create: vi.fn() },
    human: { ask: vi.fn() },
    web: { fetch: vi.fn() },
    coordination: { post: vi.fn() },
    orchestration: { spawn: vi.fn() },
    capabilities: new Set<Capability>([
      'repo.read', 'repo.search', 'repo.symbols', 'repo.write', 'repo.edit', 'repo.delete', 'shell', 'shell.jobs', 'process',
      'git.write', 'prd.write', 'memory', 'workspace.memory', 'skill.author', 'human', 'web', 'coordinate', 'orchestrate',
    ]),
  });

  it('regression: the scoped tool set is exactly the allowlist — file reads and the scoped repoWrite', () => {
    const scoped = scopeRunProvider(provider() as never, [PROPOSALS]) as unknown as Record<string, unknown> & { capabilities: ReadonlySet<Capability> };
    expect(Object.keys(scoped).sort()).toEqual(['capabilities', 'repoRead', 'repoWrite', 'symbols']);
    expect([...scoped.capabilities].sort()).toEqual(['repo.delete', 'repo.edit', 'repo.read', 'repo.search', 'repo.symbols', 'repo.write']);
    for (const c of scoped.capabilities) expect(SCOPED_RUN_CAPABILITIES.has(c)).toBe(true);
  });

  it('a capability the platform adds later is out of a scoped run until it is listed', () => {
    const p = { ...provider(), capabilities: new Set<Capability>(['repo.read', 'visualizer.view', 'knowledge.dossier']) };
    expect([...scopeRunProvider(p as unknown as CapabilityProvider, [PROPOSALS]).capabilities]).toEqual(['repo.read']);
  });

  it('an unscoped run keeps its provider untouched', () => {
    const plain = provider();
    expect(scopeRunProvider(plain as never, null)).toBe(plain);
  });
});
