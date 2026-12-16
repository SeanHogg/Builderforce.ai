import { describe, expect, it, vi } from 'vitest';
import { claimsEarlyWriter, createWriterClaims } from './writerClaims';

const handle = () => ({ done: vi.fn() });

describe('createWriterClaims', () => {
  it('a call takes the claim made when it was requested, once', () => {
    const claims = createWriterClaims<ReturnType<typeof handle>>();
    const h = handle();
    claims.request({ role: 'code', task: 'a' }, h);
    expect(claims.take({ role: 'code', task: 'a' })).toBe(h);
    expect(claims.take({ role: 'code', task: 'a' })).toBeUndefined();
  });

  it('two identical calls claim twice and take in order', () => {
    const claims = createWriterClaims<ReturnType<typeof handle>>();
    const [first, second] = [handle(), handle()];
    claims.request({ task: 'a' }, first);
    claims.request({ task: 'a' }, second);
    expect(claims.take({ task: 'a' })).toBe(first);
    expect(claims.take({ task: 'a' })).toBe(second);
  });

  it('regression: abandon settles the claim of a declined call, and only that one', () => {
    const claims = createWriterClaims<ReturnType<typeof handle>>();
    const [declined, kept] = [handle(), handle()];
    claims.request({ task: 'a' }, declined);
    claims.request({ task: 'b' }, kept);
    claims.abandon({ task: 'a' });
    expect(declined.done).toHaveBeenCalledTimes(1);
    expect(kept.done).not.toHaveBeenCalled();
    expect(claims.take({ task: 'a' })).toBeUndefined();
  });

  it('regression: settle by id releases only the settled calls\' claims, once, and leaves the rest waiting', () => {
    const claims = createWriterClaims<ReturnType<typeof handle>>();
    const [a, b] = [handle(), handle()];
    claims.request({ task: 'a' }, a, 'id-a');
    claims.request({ task: 'b' }, b, 'id-b');
    claims.settle(['id-a']);
    claims.settle(['id-a']);
    expect(a.done).toHaveBeenCalledTimes(1);
    expect(b.done).not.toHaveBeenCalled();
    expect(claims.take({ task: 'b' }, 'id-b')).toBe(b);
  });
});

describe('createWriterClaims: report and id-less claims', () => {
  it('regression: arguments that cannot be keyed are REPORTED (not silently skipped) and the claim still matches by its text form', () => {
    const report = vi.fn();
    const claims = createWriterClaims<ReturnType<typeof handle>>(report);
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const h = handle();
    claims.request(circular, h);
    expect(report).toHaveBeenCalledTimes(1);
    expect(claims.take(circular)).toBe(h);
  });

  it('regression: a claim requested with no call id is settled when the step settles, not left waiting forever', () => {
    const claims = createWriterClaims<ReturnType<typeof handle>>();
    const [idless, withId] = [handle(), handle()];
    claims.request({ task: 'a' }, idless);
    claims.request({ task: 'b' }, withId, 'later');
    claims.settle(['other']);
    expect(idless.done).toHaveBeenCalledTimes(1);
    expect(withId.done).not.toHaveBeenCalled();
    expect(claims.take({ task: 'a' })).toBeUndefined();
  });
});

describe('claimsEarlyWriter', () => {
  it('claims an editing role with no named agent only', () => {
    expect(claimsEarlyWriter({ role: 'code', task: 'x' })).toBe(true);
    expect(claimsEarlyWriter({ role: 'code', as_agent: 'dev' })).toBe(false);
    expect(claimsEarlyWriter({ role: 'review' })).toBe(false);
    expect(claimsEarlyWriter({})).toBe(false);
    expect(claimsEarlyWriter(undefined)).toBe(false);
  });
});
