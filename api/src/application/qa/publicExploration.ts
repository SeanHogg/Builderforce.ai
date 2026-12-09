/**
 * The exploration row as the API shows it. `agentSessionId` is the id of the live QA-agent
 * web session a self-test run holds (AUTH-G025) — the handle a revoke needs, and nothing a
 * client may see — so every exploration response goes through this one projection.
 */

/** The columns of a finding the API shows: an explicit allow-list, so no other field (a session handle included) can leak. */
const PUBLIC_FINDING_KEYS = [
  'id', 'explorationId', 'tenantId', 'segmentId', 'projectId', 'type', 'severity', 'route', 'selector', 'message',
  'detail', 'heat', 'screenshotKey', 'status', 'taskId', 'autoRouted', 'fingerprint', 'createdAt',
] as const;

export function toPublicFinding(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of PUBLIC_FINDING_KEYS) if (key in row) out[key] = row[key];
  return out;
}

export function toPublicExploration<T extends { agentSessionId?: unknown }>(row: T): Omit<T, 'agentSessionId'> {
  const { agentSessionId: _agentSessionId, ...publicRow } = row;
  return publicRow;
}
