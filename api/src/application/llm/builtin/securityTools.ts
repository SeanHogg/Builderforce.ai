import { securityTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * security built-in tools — the `security` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { SecurityAuditService, type FindingSeverity, type TrustCriterion } from '../../security/SecurityAuditService';
import { SecurityTicketAccessService } from '../../security/SecurityTicketAccessService';
import { str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';

export const SECURITY_TOOLS: BuiltinTool[] = [
  // ---- Security agent (SOC 2 audit) ----
  {
    ...definitions['security.record_finding'],
    run: (ctx, a) => new SecurityAuditService(ctx.db).recordFinding(ctx.tenantId, {
      auditId: a.auditId != null ? idArg(a.auditId, 'auditId') : null,
      title: str(a.title),
      detail: a.detail != null ? str(a.detail) : null,
      severity: a.severity != null ? (str(a.severity) as FindingSeverity) : undefined,
      tsc: a.tsc != null ? (str(a.tsc) as TrustCriterion) : undefined,
      location: a.location != null ? str(a.location) : null,
      recommendation: a.recommendation != null ? str(a.recommendation) : null,
    }),
  },
  {
    ...definitions['security.get_access'],
    run: (ctx) => new SecurityTicketAccessService(ctx.db, ctx.env).getConfig(ctx.tenantId),
  },
  {
    ...definitions['security.configure_access'],
    run: async (ctx, a) => {
      const aud = (a.audiences ?? undefined) as { humans?: unknown; hired?: unknown; talent?: unknown } | undefined;
      return new SecurityTicketAccessService(ctx.db, ctx.env).setConfig(ctx.tenantId, {
        audiences: aud ? { humans: !!aud.humans, hired: !!aud.hired, talent: !!aud.talent } : undefined,
        allowUserIds: Array.isArray(a.allowUserIds) ? (a.allowUserIds as unknown[]).map((x) => str(x)) : undefined,
        allowAgentRefs: Array.isArray(a.allowAgentRefs) ? (a.allowAgentRefs as unknown[]).map((x) => str(x)) : undefined,
      }, ctx.userId ?? null);
    },
  },
];
