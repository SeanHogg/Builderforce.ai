import { describe, expect, it } from 'vitest';
import { handlerNameFor, handlerRouteFor, sampleRequestFor } from './naming';

describe('conversion naming', () => {
  it('strips the /api prefix a hosted site routes on, and refuses paths outside it', () => {
    expect(handlerRouteFor('/api/Todos/:id')).toBe('/todos/:id');
    expect(handlerRouteFor('/api')).toBe('/');
    expect(handlerRouteFor('/apiary')).toBeNull();
    expect(handlerRouteFor('/health')).toBeNull();
  });

  it('names a handler srv-<method>-<slug>-<hash>, stable and always a valid handler name', () => {
    expect(handlerNameFor('GET', '/todos/:id')).toMatch(/^srv-get-todos-id-[0-9a-f]{8}$/);
    expect(handlerNameFor('ANY', '/')).toMatch(/^srv-any-root-[0-9a-f]{8}$/);
    expect(handlerNameFor('GET', '/todos/:id')).toBe(handlerNameFor('GET', '/todos/:id'));
    const long = handlerNameFor('POST', `/${'segment/'.repeat(12)}end`);
    expect(long).toMatch(/^[a-z0-9][a-z0-9_-]{0,63}$/);
    expect(long).toBe(handlerNameFor('POST', `/${'segment/'.repeat(12)}end`));
    expect(long).not.toBe(handlerNameFor('PUT', `/${'segment/'.repeat(12)}end`));
  });

  it('regression: routes whose slugs collide still get different handler names (M2)', () => {
    expect(handlerNameFor('GET', '/a-b')).not.toBe(handlerNameFor('GET', '/a/b'));
    expect(handlerNameFor('GET', '/todos/:id')).not.toBe(handlerNameFor('GET', '/todos/id'));
  });

  it('fills route params in the sample request and gives a body only where one is sent', () => {
    expect(sampleRequestFor('GET', '/todos/:id')).toEqual({ method: 'GET', path: '/todos/sample-id', query: {}, body: {} });
    expect(sampleRequestFor('POST', '/todos')).toEqual({ method: 'POST', path: '/todos', query: {}, body: { sample: 'value' } });
  });
});
