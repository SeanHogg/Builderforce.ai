/**
 * resolveEvermindCodingPin — the ONE Evermind coding-pin decision the cloud run and the on-prem dispatch both read
 * (pipeline-bench D4): a head pins only when it clears the coding gate AND can call tools.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ qualified: true, tools: true, lookups: 0 }));
vi.mock('./evermindCodingEvalStore', () => ({
  resolveEvermindCodingRoute: async (_env: unknown, _db: unknown, _tenantId: number, model: string) => {
    h.lookups += 1;
    return { model, qualified: h.qualified, ...(h.qualified ? {} : { gate: { qualified: false, reason: 'below baseline' } }) };
  },
}));
vi.mock('./vendors', () => ({ modelSupportsTools: () => h.tools }));

import { evermindCodingPinOf, resolveEvermindCodingPin } from './evermindCodingPin';

const HEAD = 'evermind/head-7';
const pinOf = (model: string | null | undefined) => resolveEvermindCodingPin({} as never, {} as never, 1, model);

beforeEach(() => { h.qualified = true; h.tools = true; h.lookups = 0; vi.spyOn(console, 'warn').mockImplementation(() => undefined); });

describe('resolveEvermindCodingPin', () => {
  it('a model that is not an Evermind route decides nothing and costs no lookup', async () => {
    expect(await pinOf('vendor/model')).toEqual({});
    expect(await pinOf(undefined)).toEqual({});
    expect(await pinOf(null)).toEqual({});
    expect(h.lookups).toBe(0);
  });

  it('pins a head that clears the coding gate and can call tools', async () => {
    expect(await pinOf(HEAD)).toEqual({ evermindCoding: { model: HEAD, qualified: true }, pinned: HEAD });
  });

  it('does not pin an unqualified head, nor a qualified one with no tool-calling; the gate answer still rides', async () => {
    h.qualified = false;
    expect(await pinOf(HEAD)).toEqual({ evermindCoding: expect.objectContaining({ model: HEAD, qualified: false }) });
    h.qualified = true; h.tools = false;
    expect(await pinOf(HEAD)).toEqual({ evermindCoding: { model: HEAD, qualified: true } });
  });
});

describe('evermindCodingPinOf', () => {
  it('regression: decides from a gate answer already in hand, with no lookup (N3)', () => {
    expect(evermindCodingPinOf(HEAD, { model: HEAD, qualified: true })).toEqual({ evermindCoding: { model: HEAD, qualified: true }, pinned: HEAD });
    h.tools = false;
    expect(evermindCodingPinOf(HEAD, { model: HEAD, qualified: true })).toEqual({ evermindCoding: { model: HEAD, qualified: true } });
    expect(evermindCodingPinOf(HEAD, undefined)).toEqual({});
    expect(h.lookups).toBe(0);
  });
});
