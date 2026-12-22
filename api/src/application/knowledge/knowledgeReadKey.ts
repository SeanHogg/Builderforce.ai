export function knowledgeReadKey(prefix: 'kg-outline:v2' | 'kf:v1', parts: { tenantId: number; projectId: number; rootId: string; scopeDigest: string; version: string }): string {
  return `${prefix}:${parts.tenantId}:${parts.projectId}:${parts.rootId}:${parts.scopeDigest}:${parts.version}`;
}
