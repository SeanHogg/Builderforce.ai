/** Sending a contribution to a project's coordinator, and its answer when that is not JSON. */
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import { dispatchProjectEvermindHeadLearn } from './evermindMlHeadDispatch';
import { flushProjectEvermind } from './projectEvermind/coordinator';

function coordinator(answer: () => Response) {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => answer());
  return { fetch, env: { PROJECT_EVERMIND: { idFromName: (name: string) => name, get: () => ({ fetch }) } } as unknown as Env };
}

describe('dispatchProjectEvermindHeadLearn', () => {
  it('posts the body with the project it is for, and answers verbatim', async () => {
    const { env, fetch } = coordinator(() => Response.json({ headVersion: 4 }, { status: 409 }));
    expect(await dispatchProjectEvermindHeadLearn(env, 7, 9, { target: 'ner', tenantId: 1 })).toEqual({ ok: false, status: 409, body: { headVersion: 4 } });
    expect(fetch.mock.calls[0]![0]).toBe('https://coordinator/learn-head');
    expect(JSON.parse(String(fetch.mock.calls[0]![1]!.body))).toEqual({ target: 'ner', tenantId: 7, projectId: 9 });
  });

  it('names an answer that is not JSON; the other doors answer with an empty body', async () => {
    const { env } = coordinator(() => new Response('<html>', { status: 502 }));
    expect(await dispatchProjectEvermindHeadLearn(env, 7, 9, {})).toMatchObject({ ok: false, status: 502, body: { ok: false, error: expect.stringContaining('coordinator answered unreadable JSON') } });
    expect(await flushProjectEvermind(env, 7, 9)).toEqual({ ok: false, status: 502, body: {} });
  });
});
