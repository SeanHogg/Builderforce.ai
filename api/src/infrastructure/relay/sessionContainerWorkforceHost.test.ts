import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../database/connection';
import { sessionContainerWorkforceHost, WORKFORCE_CALL_PATH } from './sessionContainerWorkforceHost';

/** A db whose app-link read resolves `rows`. */
function dbOf(rows: Array<{ sessionId: string }>): Db {
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'from', 'innerJoin', 'where']) chain[method] = () => chain;
  chain.limit = async () => rows;
  return chain as unknown as Db;
}

function envWith(fetchStub: (url: string, init?: RequestInit) => Promise<Response>) {
  const names: string[] = [];
  const ns = { idFromName: (name: string) => { names.push(name); return name; }, get: () => ({ fetch: fetchStub }) };
  return { env: { SESSION_CONTAINER: ns } as unknown as Env, names };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe('sessionContainerWorkforceHost', () => {
  it('regression: cloud workforce_status reaches the container run (the project\'s session DO, POST /workforce/call)', async () => {
    const fetchStub = vi.fn(async () => json(200, { ok: true, result: { running: true } }));
    const { env, names } = envWith(fetchStub);
    const answer = await sessionContainerWorkforceHost(env, dbOf([{ sessionId: 's-1' }]), 3).call(9, 'runtime.workforce_status', {});
    expect(answer).toEqual({ ok: true, result: { running: true } });
    expect(names).toEqual(['session-schedule:s-1']);
    const [url, init] = fetchStub.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://session-container${WORKFORCE_CALL_PATH}`);
    expect(JSON.parse(String(init.body))).toEqual({ tool: 'runtime.workforce_status', args: {} });
  });

  it('is not attached (null) when the project has no app session, with no container touched', async () => {
    const fetchStub = vi.fn();
    const { env } = envWith(fetchStub);
    expect(await sessionContainerWorkforceHost(env, dbOf([]), 3).call(9, 'runtime.workforce_status', {})).toBeNull();
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('is not attached (null) on the DO\'s 409 (no live run), and without the binding', async () => {
    const { env } = envWith(async () => json(409, { attached: false }));
    expect(await sessionContainerWorkforceHost(env, dbOf([{ sessionId: 's-1' }]), 3).call(9, 'runtime.workforce_status', {})).toBeNull();
    expect(await sessionContainerWorkforceHost({} as Env, dbOf([{ sessionId: 's-1' }]), 3).call(9, 'runtime.workforce_status', {})).toBeNull();
  });

  it('throws with why on any other failure — never reads it as "not attached"', async () => {
    const { env } = envWith(async () => json(502, { detail: 'the workforce did not answer (page closed)' }));
    await expect(sessionContainerWorkforceHost(env, dbOf([{ sessionId: 's-1' }]), 3).call(9, 'runtime.workforce_status', {})).rejects.toThrow(/page closed/);
    const { env: bad } = envWith(async () => new Response('<html>', { status: 200 }));
    await expect(sessionContainerWorkforceHost(bad, dbOf([{ sessionId: 's-1' }]), 3).call(9, 'runtime.workforce_status', {})).rejects.toThrow(/not JSON/);
  });
});
