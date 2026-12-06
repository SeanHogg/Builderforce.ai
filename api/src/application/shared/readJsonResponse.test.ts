import { beforeEach, describe, expect, it, vi } from 'vitest';

const report = vi.hoisted(() => vi.fn());
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: report }));

import { readJsonResponse } from './readJsonResponse';

beforeEach(() => report.mockReset());

describe('readJsonResponse', () => {
  it('returns the parsed body of a JSON response', async () => {
    const body = await readJsonResponse<{ id: number }>(new Response(JSON.stringify({ id: 7 }), { status: 200 }));
    expect(body).toEqual({ id: 7 });
    expect(report).not.toHaveBeenCalled();
  });

  it('returns a literal JSON null as null without reporting', async () => {
    expect(await readJsonResponse(new Response('null', { status: 200 }))).toBeNull();
    expect(report).not.toHaveBeenCalled();
  });

  it('returns null WITHOUT a report for a provider error page that is not JSON', async () => {
    expect(await readJsonResponse(new Response('<html>bad gateway</html>', { status: 502 }))).toBeNull();
    expect(report).not.toHaveBeenCalled();
  });

  it('returns null without a report for an empty 204', async () => {
    expect(await readJsonResponse(new Response(null, { status: 204 }))).toBeNull();
    expect(report).not.toHaveBeenCalled();
  });

  it('regression: an OK response whose body is not JSON is reported as a warning, never swallowed', async () => {
    const result = await readJsonResponse(new Response('not json', { status: 200 }), { source: 'application/x/y.ts', operation: 'readThing' });
    expect(result).toBeNull();
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(expect.any(Error), {
      source: 'application/x/y.ts',
      operation: 'readThing',
      level: 'warning',
      context: { status: 200 },
    });
  });

  it('defaults the report source to this module when the caller names none', async () => {
    await readJsonResponse(new Response('{', { status: 200 }));
    expect(report).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ source: 'application/shared/readJsonResponse.ts', operation: 'readJsonResponse' }));
  });

  it('reads any body that has json(), with no status (an R2 object body): a parse failure is reported', async () => {
    const r2Body = { json: async () => { throw new SyntaxError('bad'); } };
    expect(await readJsonResponse(r2Body)).toBeNull();
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('a body that is already consumed reports instead of throwing', async () => {
    const res = new Response('{"a":1}', { status: 200 });
    await res.text();
    expect(await readJsonResponse(res)).toBeNull();
    expect(report).toHaveBeenCalledTimes(1);
  });
});
