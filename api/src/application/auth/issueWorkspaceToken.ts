import type { Db } from '../../infrastructure/database/connection';
import { mintTenantSessionToken } from '../../infrastructure/auth/tenantSessionToken';
import { assertLiveEditorKey } from '../llm/editorKeyGate';
import type { TenantService } from '../tenant/TenantService';

type WorkspaceTokenRequest = Pick<Parameters<typeof mintTenantSessionToken>[2],
  'userId' | 'tenantId' | 'userAgent' | 'ipAddress' | 'clientSurface' | 'keyId'> & {
    fromTenantId: number | undefined;
  };

export async function issueWorkspaceToken(
  db: Db,
  tenantService: TenantService,
  jwtSecret: string,
  request: WorkspaceTokenRequest,
) {
  const { userId, tenantId, fromTenantId, ...claims } = request;
  if (!Number.isFinite(tenantId) || tenantId <= 0) {
    return { status: 400, body: { error: 'invalid tenant id' } } as const;
  }
  if (claims.clientSurface) {
    // Older editor tokens have no key id. Force a fresh key exchange before
    // renewing them, including when the workspace does not change.
    const gate = await assertLiveEditorKey(db, {
      userId,
      keyId: claims.keyId,
      missingKey: 'session_stale',
      requireRescope: tenantId !== fromTenantId,
    });
    if (!gate.ok) {
      const body = gate.status === 401 ? { error: gate.message } : { error: gate.message, code: gate.code };
      return { status: gate.status, body };
    }
  }
  const member = (await tenantService.listTenantsForUser(userId)).find((tenant) => tenant.id === tenantId);
  if (!member) return { status: 403, body: { error: 'Not a member of this workspace' } } as const;
  const session = await mintTenantSessionToken(db, jwtSecret, {
    userId,
    tenantId,
    ...claims,
    clientSurface: claims.clientSurface ?? 'vscode',
  });
  return { status: 200, body: { ...session, tenantId } } as const;
}
