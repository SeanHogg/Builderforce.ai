/**
 * HOST-G015 M6: a converted `res.status(201).json(…)` keeps its status, but only a
 * real HTTP response status (200–599) survives parsing. Anything else is dropped,
 * so the handler answers with the default 200 instead of an invalid status line.
 */
import { describe, expect, it } from 'vitest';
import { parseHandlerSpec } from './handlerSpec';

const statusOf = (status: unknown): number | undefined => {
  const result = parseHandlerSpec({ route: '/todos', method: 'POST', verify: 'none', steps: [], respond: { kind: 'json', body: {}, status } }, 'srv-post-todos-1');
  if (!result.ok || result.spec.respond.kind !== 'json') throw new Error('expected a json response');
  return result.spec.respond.status;
};

describe('handler spec json respond.status', () => {
  it.each([200, 201, 204, 404, 599])('regression: keeps status %i', (status) => {
    expect(statusOf(status)).toBe(status);
  });

  it.each([0, 100, 199, 600, 999, -1, Number.NaN, Number.POSITIVE_INFINITY])('regression: drops out-of-range status %s', (status) => {
    expect(statusOf(status)).toBeUndefined();
  });

  it('regression: drops a non-numeric status', () => {
    expect(statusOf('201')).toBeUndefined();
  });

  it('truncates a fractional status inside the range', () => {
    expect(statusOf(201.7)).toBe(201);
  });
});
