import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const securityTools = named({
  'security.record_finding': {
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
    mutates: true,
  },
  'security.get_access': {
    description: 'Read who can see this workspace\'s access-restricted SECURITY tickets: the audience toggles (humans/hired/talent) and the explicit user/agent allowlists.',
    parameters: obj({}),
    mutates: false,
  },
  'security.configure_access': {
    description: 'Configure who can see the access-restricted SECURITY tickets (setup). audiences toggles whole populations on/off (humans = team members, hired = agents, talent = freelancers); allowUserIds / allowAgentRefs grant specific users/agents. Default is deny-all (only Owner/Manager see them). Admin action — not available to unattended cloud agents.',
    parameters: obj({
      audiences: obj({ humans: B, hired: B, talent: B }),
      allowUserIds: { type: 'array', items: S },
      allowAgentRefs: { type: 'array', items: S },
    }),
    mutates: true,
  },
});
