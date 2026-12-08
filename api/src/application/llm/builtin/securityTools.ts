/**
 * security built-in tools — the `security` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { SecurityAuditService, type FindingSeverity, type TrustCriterion } from '../../security/SecurityAuditService';
import { SecurityTicketAccessService } from '../../security/SecurityTicketAccessService';
import { B, N, obj, S, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';

export const SECURITY_TOOLS: BuiltinTool[] = [
  // ---- Security agent (SOC 2 audit) ----
  {
    tool: 'security.record_finding', mutates: true,
    description: 'File ONE SOC 2 audit finding (Security agent). Each call mints an access-restricted SECURITY ticket in the audited project carrying the severity, the Trust Service Criterion the finding maps to, a location, and a concrete recommendation. severity: critical|high|medium|low|info. tsc: security (Common Criteria) | availability | processing_integrity | confidentiality | privacy. Pass auditId to attach to the current run (else it attaches to the tenant\'s latest running audit).',
    parameters: obj({
      title: S,
      detail: S,
      severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low', 'info'] },
      tsc: { type: 'string', enum: ['security', 'availability', 'processing_integrity', 'confidentiality', 'privacy'] },
      location: S,
      recommendation: S,
      auditId: N,
    }, ['title']),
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
    tool: 'security.get_access', mutates: false,
    description: 'Read who can see this workspace\'s access-restricted SECURITY tickets: the audience toggles (humans/hired/talent) and the explicit user/agent allowlists.',
    parameters: obj({}),
    run: (ctx) => new SecurityTicketAccessService(ctx.db, ctx.env).getConfig(ctx.tenantId),
  },
  {
    tool: 'security.configure_access', mutates: true,
    description: 'Configure who can see the access-restricted SECURITY tickets (setup). audiences toggles whole populations on/off (humans = team members, hired = agents, talent = freelancers); allowUserIds / allowAgentRefs grant specific users/agents. Default is deny-all (only Owner/Manager see them). Admin action — not available to unattended cloud agents.',
    parameters: obj({
      audiences: obj({ humans: B, hired: B, talent: B }),
      allowUserIds: { type: 'array', items: S },
      allowAgentRefs: { type: 'array', items: S },
    }),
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
