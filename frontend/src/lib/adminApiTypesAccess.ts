/** Identity / access / governance types for the admin API (security, personas, impersonation, permissions, modules). */

import type { PsychometricProfile } from './psychometric';

export interface AdminSecurityUser {
  id: string;
  email: string;
  username: string | null;
  displayName: string | null;
  mfaEnabled: boolean;
  mfaEnabledAt: string | null;
  activeSessions: number;
  activeTokens: number;
}

export interface AdminSecurityDetails {
  user: { id: string; email: string; username: string | null; displayName: string | null };
  mfa: {
    enabled: boolean;
    setupPending: boolean;
    enabledAt: string | null;
    recoveryGeneratedAt: string | null;
  };
  sessions: Array<{
    id: string;
    sessionName?: string | null;
    userAgent?: string | null;
    ipAddress?: string | null;
    isActive: boolean;
    revokedAt?: string | null;
    createdAt: string;
    lastSeenAt: string;
    activeTokens: number;
  }>;
  tokens: Array<{
    jti: string;
    tokenType: 'web' | 'tenant' | 'api' | 'host';
    tenantId?: number | null;
    sessionId?: string | null;
    issuedAt: string;
    expiresAt: string;
    revokedAt?: string | null;
    userAgent?: string | null;
    ipAddress?: string | null;
    lastSeenAt: string;
    isActive: boolean;
  }>;
}

export interface AdminPlatformPersona {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  voice: string | null;
  perspective: string | null;
  decisionStyle: string | null;
  outputPrefix: string | null;
  capabilities: string[];
  tags: string[];
  source: string;
  author: string | null;
  active: boolean;
  /** JSON PsychometricProfile (Pro trait vector) compiled into behaviour at run time; null = none. */
  psychometric: PsychometricProfile | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AdminProjectGovernance {
  id: number;
  name: string;
  tenantId: number;
  tenantName: string | null;
  governance: string | null;
  updatedAt: string | null;
}

export interface ImpersonationSession {
  id: string;
  adminUserId: string;
  targetUserId: string;
  targetEmail: string;
  targetDisplayName: string | null;
  tenantId: number;
  tenantName: string;
  roleOverride: string;
  reason: string;
  tokenJti: string | null;
  startedAt: string;
  endedAt: string | null;
  expiresAt: string;
  endReason: string | null;
  pagesVisited: string[];
  writeBlockCount: number;
  debuggerEnabled: boolean;
}

export interface ImpersonationStartResult {
  session: ImpersonationSession;
  emulationToken: string;
}

export interface AuditLogEntry {
  id: string;
  event: string;
  actorId: string | null;
  actorEmail: string | null;
  targetUserId: string | null;
  targetEmail: string | null;
  tenantId: number | null;
  tenantName: string | null;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: string;
}

export interface PermissionMatrix {
  roles: string[];
  permissions: string[];
  matrix: Record<string, string[]>;
  /**
   * Permissions backed by a real request-time gate (`requirePermission`).
   * Anything not listed is still gated by the ROLE ladder alone, so editing its
   * row changes what this screen shows and nothing else — the table labels the
   * difference rather than implying uniform control.
   *
   * Optional so an older API that predates the field degrades to "unknown"
   * instead of rendering every row as advisory.
   */
  enforced?: string[];
  overrides: Array<{
    tenantId: number | null;
    role: string;
    permission: string;
    granted: boolean;
  }>;
}

export interface PlatformModule {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  defaultEnabled: boolean;
  permissions: string[];
  createdAt: string;
}

export interface UserWorkspace {
  tenantId: number;
  name: string;
  slug: string;
  role: string;
  joinedAt: string | null;
}

export interface TenantMember {
  id: string;
  email: string;
  username: string | null;
  displayName: string | null;
  role: string;
  isActive: boolean;
  joinedAt: string;
}

export interface EffectivePermissions {
  userId: string;
  tenantId: number;
  role: string;
  permissions: string[];
  rolePermissions: string[];
  modulePermissions: string[];
  userGrants: string[];
  userRevocations: string[];
}
