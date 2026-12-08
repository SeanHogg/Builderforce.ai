/** Security (MFA / sessions), personas, impersonation, permissions, modules, user management, audit log. Spread onto `adminApi`. */

import { adminRequest, apiRequestText } from './apiClient';
import { getStoredWebToken } from './auth';
import { adminQuery, adminSend } from './adminHttp';
import type { PsychometricProfile } from './psychometric';
import type {
  AdminPlatformPersona, AdminProjectGovernance, AdminSecurityDetails, AdminSecurityUser, AuditLogEntry,
  EffectivePermissions, ImpersonationSession, ImpersonationStartResult, PermissionMatrix, PlatformModule,
  UserWorkspace,
} from './adminApiTypesAccess';

interface MfaProof { code?: string; recoveryCode?: string }

interface PersonaInput {
  name: string;
  slug?: string;
  description?: string | null;
  voice?: string | null;
  perspective?: string | null;
  decisionStyle?: string | null;
  outputPrefix?: string | null;
  capabilities?: string[];
  tags?: string[];
  source?: string;
  author?: string | null;
  active?: boolean;
  psychometric?: PsychometricProfile | null;
}

interface AuditLogFilters { event?: string; actorId?: string; targetUserId?: string; tenantId?: number }

const userPath = (userId: string, tail = '') => `/api/admin/users/${encodeURIComponent(userId)}${tail}`;
/** A security route for one user, scoped to a tenant. */
const securityPath = (tenantId: number, userId: string, tail = '') =>
  `/api/admin/security/users/${encodeURIComponent(userId)}${tail}${adminQuery({ tenantId })}`;
const impersonationPath = (sessionId: string, tail = '') => `/api/admin/impersonation/${encodeURIComponent(sessionId)}${tail}`;

/** Fail fast, before the request, when there is no web session to authorise an export with. */
function requireWebToken(): void {
  if (!getStoredWebToken()) throw new Error('Not authenticated.');
}

export const adminAccessApi = {
  // Security
  async securityUsers(tenantId: number): Promise<AdminSecurityUser[]> {
    const res = await adminRequest<{ users: AdminSecurityUser[] }>(`/api/admin/security/users${adminQuery({ tenantId })}`);
    return res.users;
  },
  async securityDetails(tenantId: number, userId: string): Promise<AdminSecurityDetails> {
    return adminRequest<AdminSecurityDetails>(securityPath(tenantId, userId));
  },
  async securityMfaSetup(tenantId: number, userId: string): Promise<{ otpauthUrl: string; manualEntryKey: string; expiresIn: number }> {
    return adminSend('POST', securityPath(tenantId, userId, '/mfa/setup'), {});
  },
  async securityMfaEnable(tenantId: number, userId: string, code: string): Promise<{ enabled: boolean; recoveryCodes: string[] }> {
    return adminSend('POST', securityPath(tenantId, userId, '/mfa/enable'), { code });
  },
  async securityMfaDisable(tenantId: number, userId: string, data: MfaProof): Promise<{ enabled: boolean }> {
    return adminSend('POST', securityPath(tenantId, userId, '/mfa/disable'), data);
  },
  async securityRegenerateRecoveryCodes(tenantId: number, userId: string, data: MfaProof): Promise<{ recoveryCodes: string[] }> {
    return adminSend('POST', securityPath(tenantId, userId, '/mfa/recovery-codes/regenerate'), data);
  },
  async securityRevokeSession(tenantId: number, userId: string, sessionId: string): Promise<void> {
    return adminSend('POST', securityPath(tenantId, userId, `/sessions/${encodeURIComponent(sessionId)}/revoke`), {});
  },
  async securityRevokeAllSessions(tenantId: number, userId: string): Promise<void> {
    return adminSend('POST', securityPath(tenantId, userId, '/sessions/revoke-all'), {});
  },
  async securityRevokeToken(tenantId: number, userId: string, jti: string): Promise<void> {
    return adminSend('POST', securityPath(tenantId, userId, `/tokens/${encodeURIComponent(jti)}/revoke`), {});
  },

  // Platform personas (admin CRUD)
  async personas(): Promise<AdminPlatformPersona[]> {
    const res = await adminRequest<{ personas: AdminPlatformPersona[] }>('/api/admin/personas');
    return res.personas;
  },
  async createPersona(data: PersonaInput): Promise<{ persona: AdminPlatformPersona }> {
    return adminSend('POST', '/api/admin/personas', data);
  },
  async updatePersona(id: number, data: Partial<PersonaInput>): Promise<{ persona: AdminPlatformPersona }> {
    return adminSend('PATCH', `/api/admin/personas/${id}`, data);
  },
  async deletePersona(id: number): Promise<void> {
    await adminSend('DELETE', `/api/admin/personas/${id}`);
  },

  // Admin projects (Governance tab — list all, update governance)
  async adminProjects(): Promise<AdminProjectGovernance[]> {
    const res = await adminRequest<{ projects: AdminProjectGovernance[] }>('/api/admin/projects');
    return res.projects;
  },
  async updateProjectGovernance(projectId: number, governance: string | null): Promise<{ project: { id: number; name: string; governance: string | null } }> {
    return adminSend('PATCH', `/api/admin/projects/${projectId}/governance`, { governance });
  },

  async userWorkspaces(userId: string): Promise<UserWorkspace[]> {
    const res = await adminRequest<{ workspaces: UserWorkspace[] }>(userPath(userId, '/workspaces'));
    return res.workspaces;
  },

  // Impersonation
  async impersonationStart(userId: string, tenantId: number, reason: string, debuggerEnabled = false): Promise<ImpersonationStartResult> {
    // The server's field is `enableDebugger`; sending `debuggerEnabled` silently
    // started every session with the debugger off.
    return adminSend('POST', '/api/admin/impersonation/start', { userId, tenantId, reason, enableDebugger: debuggerEnabled });
  },
  async impersonationEnd(sessionId: string): Promise<void> {
    return adminSend('POST', impersonationPath(sessionId, '/end'), {});
  },
  async impersonationSwitchRole(sessionId: string, newRole: string): Promise<{ emulationToken: string; session: ImpersonationSession }> {
    return adminSend('POST', impersonationPath(sessionId, '/switch-role'), { newRole });
  },
  async impersonationList(params?: { limit?: number; offset?: number }): Promise<{ sessions: ImpersonationSession[]; total: number }> {
    return adminRequest(`/api/admin/impersonation${adminQuery(params)}`);
  },

  // Permissions
  async permissionsMatrix(): Promise<PermissionMatrix> {
    return adminRequest<PermissionMatrix>('/api/admin/permissions/matrix');
  },
  async updateRolePermissions(role: string, overrides: Array<{ permission: string; granted: boolean }>, tenantId?: number): Promise<void> {
    await adminSend('PUT', `/api/admin/permissions/roles/${encodeURIComponent(role)}`, { overrides, tenantId });
  },
  async permissionsMatrixExport(): Promise<string> {
    requireWebToken();
    return apiRequestText('/api/exports/sources/admin.permission-matrix', { auth: 'web' });
  },

  // Modules
  async modules(): Promise<PlatformModule[]> {
    const res = await adminRequest<{ modules: PlatformModule[] }>('/api/admin/modules');
    return res.modules;
  },
  async createModule(data: {
    name: string;
    slug?: string;
    description?: string | null;
    defaultEnabled?: boolean;
    permissions?: string[];
  }): Promise<{ module: PlatformModule }> {
    return adminSend('POST', '/api/admin/modules', data);
  },
  async deleteModule(id: number): Promise<void> {
    await adminSend('DELETE', `/api/admin/modules/${id}`);
  },

  // User management
  async forceLogout(userId: string): Promise<void> {
    await adminSend('POST', userPath(userId, '/force-logout'), {});
  },
  async resetPassword(userId: string): Promise<void> {
    await adminSend('POST', userPath(userId, '/reset-password'), {});
  },
  async setUserStatus(userId: string, suspended: boolean): Promise<void> {
    await adminSend('PUT', userPath(userId, '/status'), { suspended });
  },
  /** Plan usage limits & upgrade prompts: `null` = default (exempt iff superadmin), `true` = exempt, `false` = enforced. */
  async setUserUsageLimits(userId: string, exempt: boolean | null): Promise<void> {
    await adminSend('PUT', userPath(userId, '/usage-limits'), { exempt });
  },
  async effectivePermissions(userId: string, tenantId: number): Promise<EffectivePermissions> {
    const res = await adminRequest<Partial<EffectivePermissions> & { effectivePermissions?: unknown }>(
      userPath(userId, `/effective-permissions${adminQuery({ tenantId })}`),
    );
    const strings = (value: unknown): string[] =>
      Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

    return {
      userId: typeof res.userId === 'string' ? res.userId : userId,
      tenantId: typeof res.tenantId === 'number' ? res.tenantId : tenantId,
      role: typeof res.role === 'string' ? res.role : '',
      // The API historically named this field `effectivePermissions`. Accept it
      // so a new frontend remains compatible while API workers roll forward.
      permissions: strings(res.permissions ?? res.effectivePermissions),
      rolePermissions: strings(res.rolePermissions),
      modulePermissions: strings(res.modulePermissions),
      userGrants: strings(res.userGrants),
      userRevocations: strings(res.userRevocations),
    };
  },
  async userAdminAccess(userId: string): Promise<{ sessions: ImpersonationSession[] }> {
    return adminRequest(userPath(userId, '/admin-access'));
  },

  // Audit log
  async auditLog(params?: AuditLogFilters & { limit?: number; offset?: number }): Promise<{ entries: AuditLogEntry[]; total: number }> {
    return adminRequest(`/api/admin/audit-log${adminQuery(params)}`);
  },
  async auditLogExport(params?: AuditLogFilters): Promise<string> {
    requireWebToken();
    return apiRequestText(`/api/exports/sources/admin.audit-log${adminQuery(params)}`, { auth: 'web' });
  },
};
