import { describe, expect, it } from 'vitest';
import { isOpenRequest, platformRequestNeedsAccount } from './index.js';

describe('what a person without an account is answered', () => {
  it.each([
    ['GET', '/api/roster/team'],
    ['GET', '/api/projects'],
    ['POST', '/api/projects/11/tickets'],
    ['GET', '/api/creation-sessions/5/ws'],
    // The session itself is an account's; nobody asked for the broadcasts or the page tracking.
    ['GET', '/api/auth/me'],
    ['GET', '/api/guest/messages'],
    ['POST', '/api/marketing/track'],
  ])('regression: %s %s needs an account', (method, pathname) => {
    expect(platformRequestNeedsAccount({ pathname, method })).toBe(true);
  });

  it.each([
    ['POST', '/api/auth/login'],
    ['POST', '/api/vscode/tenants/7/token'],
    ['GET', '/api/auth/legal/current'],
    ['POST', '/api/guest/session'],
    ['GET', '/api/guest/rooms/abc/messages'],
    ['GET', '/api/canvas-join/abc'],
    ['GET', '/marketplace/skills'],
    ['GET', '/llm/v1/catalog'],
    ['GET', '/health'],
  ])('regression: %s %s does not', (method, pathname) => {
    expect(platformRequestNeedsAccount({ pathname, method })).toBe(false);
  });

  it('matches whole segments, never a substring', () => {
    expect(isOpenRequest('/api/publications')).toBe(false);
    expect(isOpenRequest('/api/health')).toBe(false);
  });
});
