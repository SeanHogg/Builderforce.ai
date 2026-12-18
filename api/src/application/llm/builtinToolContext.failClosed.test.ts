/**
 * A replay with no known caller role must mint the LEAST privileged role, never DEVELOPER:
 * the replayed route's own role gate then refuses what a role-less caller may not do.
 */
import { describe, it, expect } from 'vitest';
import { TenantRole } from '../../domain/shared/types';
import { decodeJwtPayload } from '../../infrastructure/auth/JwtService';
import { replayRoute } from './builtinToolContext';
import type { RouteReplay } from './routeReplay';

const SECRET = 'secret';

async function mintedRole(role: TenantRole | null | undefined, extra: { userId?: string | null } = {}): Promise<string> {
  const seen: string[] = [];
  const replay: RouteReplay = async (req) => {
    seen.push((req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, ''));
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  await replayRoute({
    db: {} as never, tenantId: 42, projects: {} as never, tasks: {} as never,
    env: { JWT_SECRET: SECRET } as never, role: role ?? undefined, replay, ...extra,
  }, 'GET', '/api/x');
  return decodeJwtPayload<{ role: string }>(seen[0]!).role;
}

describe('replayRoute minted role', () => {
  it('regression: a machine replay with no role mints VIEWER, not DEVELOPER', async () => {
    expect(await mintedRole(undefined)).toBe(TenantRole.VIEWER);
  });

  it('regression: a user replay with no role mints VIEWER, not DEVELOPER', async () => {
    expect(await mintedRole(null, { userId: 'user-1' })).toBe(TenantRole.VIEWER);
  });

  it('keeps a known role', async () => {
    expect(await mintedRole(TenantRole.MANAGER)).toBe(TenantRole.MANAGER);
    expect(await mintedRole(TenantRole.MANAGER, { userId: 'user-1' })).toBe(TenantRole.MANAGER);
  });
});
